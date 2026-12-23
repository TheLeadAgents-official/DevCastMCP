import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";
import { toLinkedInLittleText } from "../text.js";

function appendUrlIfPresent(req: PlatformPublishRequest): string {
  if (!req.url || req.text.includes(req.url)) return req.text;
  return `${req.text}\n\n${req.url}`;
}

export const linkedinProvider: SocialProvider = {
  id: "linkedin",
  name: "LinkedIn (Personal Profile)",
  freeApi: true,
  maxChars: 3000,
  supportsTitle: false,
  requiredEnv: ["LINKEDIN_ACCESS_TOKEN", "LINKEDIN_AUTHOR_URN"],
  notes: "Free self-serve Share on LinkedIn product (w_member_social). Personal profile posting only.",

  isConfigured(env) {
    return Boolean(env.LINKEDIN_ACCESS_TOKEN?.trim() && env.LINKEDIN_AUTHOR_URN?.trim());
  },

  formatText(req) {
    return appendUrlIfPresent(req);
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const token = env.LINKEDIN_ACCESS_TOKEN?.trim();
    const author = env.LINKEDIN_AUTHOR_URN?.trim();
    const version = env.LINKEDIN_API_VERSION?.trim() || "202607";

    if (!token || !author) {
      return {
        platform: "linkedin",
        ok: false,
        dryRun: false,
        error: "LINKEDIN_ACCESS_TOKEN and LINKEDIN_AUTHOR_URN are required.",
      };
    }

    const res = await fetchImpl("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Linkedin-Version": version,
        "X-Restli-Protocol-Version": "2.0.0",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        author,
        commentary: toLinkedInLittleText(this.formatText(req)),
        visibility: "PUBLIC",
        distribution: {
          feedDistribution: "MAIN_FEED",
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        platform: "linkedin",
        ok: false,
        dryRun: false,
        error: await describeHttpError("LinkedIn API", res),
      };
    }

    const postId = res.headers.get("x-restli-id") || undefined;
    return {
      platform: "linkedin",
      ok: true,
      dryRun: false,
      id: postId,
      url: postId ? `https://www.linkedin.com/feed/update/${postId}` : undefined,
    };
  },
};
