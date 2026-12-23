import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";
import { VERSION } from "../version.js";

const githubDiscussionSchema = z.object({
  data: z
    .object({
      createDiscussion: z
        .object({
          discussion: z.object({
            id: z.string(),
            url: z.string(),
          }),
        })
        .nullable()
        .optional(),
    })
    .optional(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

const CREATE_DISCUSSION_MUTATION = `
mutation CreateDevCastDiscussion($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
  createDiscussion(input: { repositoryId: $repositoryId, categoryId: $categoryId, title: $title, body: $body }) {
    discussion {
      id
      url
    }
  }
}
`;

export const githubDiscussionsProvider: SocialProvider = {
  id: "github-discussions",
  name: "GitHub Discussions",
  freeApi: true,
  maxChars: 65_536,
  supportsTitle: true,
  requiredEnv: [
    "GITHUB_TOKEN",
    "GITHUB_DISCUSSION_REPO_ID",
    "GITHUB_DISCUSSION_CATEGORY_ID",
  ],
  notes: "Free GitHub GraphQL API (PAT with discussions:write) for repo announcements & changelogs.",

  isConfigured(env) {
    return Boolean(
      env.GITHUB_TOKEN?.trim() &&
        env.GITHUB_DISCUSSION_REPO_ID?.trim() &&
        env.GITHUB_DISCUSSION_CATEGORY_ID?.trim()
    );
  },

  formatText(req) {
    if (!req.url || req.text.includes(req.url)) return req.text;
    return `${req.text}\n\n${req.url}`;
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const token = env.GITHUB_TOKEN?.trim();
    const repositoryId = env.GITHUB_DISCUSSION_REPO_ID?.trim();
    const categoryId = env.GITHUB_DISCUSSION_CATEGORY_ID?.trim();

    if (!token || !repositoryId || !categoryId) {
      return {
        platform: "github-discussions",
        ok: false,
        dryRun: false,
        error:
          "GITHUB_TOKEN, GITHUB_DISCUSSION_REPO_ID, and GITHUB_DISCUSSION_CATEGORY_ID are required.",
      };
    }

    const title = req.title?.trim() || req.text.split("\n")[0]?.slice(0, 120) || "Announcement";
    const res = await fetchImpl("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": `devcast-mcp/${VERSION}`,
      },
      body: JSON.stringify({
        query: CREATE_DISCUSSION_MUTATION,
        variables: {
          repositoryId,
          categoryId,
          title,
          body: this.formatText(req),
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        platform: "github-discussions",
        ok: false,
        dryRun: false,
        error: await describeHttpError("GitHub GraphQL", res),
      };
    }

    const parsed = githubDiscussionSchema.safeParse(await res.json());
    const discussion = parsed.success ? parsed.data.data?.createDiscussion?.discussion : undefined;
    if (!discussion) {
      const gqlErr = parsed.success ? parsed.data.errors?.[0]?.message : undefined;
      return {
        platform: "github-discussions",
        ok: false,
        dryRun: false,
        error: gqlErr || "Unexpected GitHub Discussions response",
      };
    }

    return {
      platform: "github-discussions",
      ok: true,
      dryRun: false,
      id: discussion.id,
      url: discussion.url,
    };
  },
};
