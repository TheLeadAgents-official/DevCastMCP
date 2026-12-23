import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listPlatforms, previewPost, publishPost } from "./providers/index.js";
import { platformIdSchema } from "./types.js";
import { VERSION } from "./version.js";

const postInputFields = {
  platforms: z
    .array(platformIdSchema)
    .min(1)
    .describe(
      "Target platform IDs to render or publish to (e.g. ['devto', 'bluesky', 'linkedin']). Repeated IDs are posted to once. Call list_platforms first to inspect configured platforms and character limits."
    ),
  text: z
    .string()
    .trim()
    .min(1)
    .max(100_000)
    .describe(
      "Main post body or Markdown article content. Character limits vary by platform (e.g. 280 for X, 300 for Bluesky, 500 for Mastodon/Threads, 3000 for LinkedIn, up to 100k for Dev.to/WordPress/Ghost)."
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe(
      "Optional headline/title for platforms that support titles (Dev.to, Discord, Telegram, Slack, GitHub Discussions, WordPress, Ghost). Ignored on short-form feeds."
    ),
  url: z
    .string()
    .url()
    .optional()
    .describe(
      "Optional link URL appended to short-form or chat posts (Bluesky, Mastodon, LinkedIn, Threads, Discord, Telegram, Slack, GitHub Discussions, X) if not already present in text."
    ),
  canonicalUrl: z
    .string()
    .url()
    .optional()
    .describe(
      "Optional original canonical URL for SEO cross-posting on long-form publishing platforms (Dev.to, Ghost)."
    ),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(4)
    .optional()
    .describe(
      "Optional list of up to 4 short lowercase tags (e.g. ['postgres', 'typescript', 'opensource']) for article platforms (Dev.to, Ghost)."
    ),
  published: z
    .boolean()
    .optional()
    .describe(
      "For article platforms that support drafts (Dev.to, WordPress, Ghost): set true to publish immediately, or omit/false to save safely as a draft."
    ),
};

export function createDevCastServer(env: NodeJS.ProcessEnv = process.env): McpServer {
  const server = new McpServer({
    name: "devcast-mcp",
    version: VERSION,
  });

  server.registerTool(
    "list_platforms",
    {
      title: "List Supported Platforms",
      description:
        "Inspect all 12 official developer & social platforms supported by DevCastMCP, including free/paid API status, character limits, required environment variable names, and boolean configuration status. Never exposes credential values or makes network calls.",
      inputSchema: {},
      annotations: {
        title: "List Supported Platforms",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const platforms = listPlatforms(env);
      return {
        content: [{ type: "text", text: JSON.stringify({ platforms }, null, 2) }],
      };
    }
  );

  server.registerTool(
    "preview_post",
    {
      title: "Preview and Validate Post",
      description:
        "Render and validate a post or Markdown article for one or more target platforms without making any network requests. Returns per-platform character counts, rendered text, configuration readiness, and warnings for character overflows or missing env vars.",
      inputSchema: postInputFields,
      annotations: {
        title: "Preview and Validate Post",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const previews = previewPost(args, env);
      return {
        content: [{ type: "text", text: JSON.stringify({ previews }, null, 2) }],
      };
    }
  );

  server.registerTool(
    "publish_post",
    {
      title: "Publish Post to Platforms",
      description:
        "Publish a post or article to one or more platforms via their official BYOK APIs. Safe by default: dryRun defaults to true so no network requests are sent until the caller explicitly passes dryRun: false. A dry run returns ok: false for any platform that is over its limit or missing env vars. Always run preview_post or a dryRun first before publishing live.",
      inputSchema: {
        ...postInputFields,
        dryRun: z
          .boolean()
          .default(true)
          .describe(
            "Safety guard: defaults to true (validates limits and required env vars without sending network requests). Explicitly pass false only after confirming the preview to publish live."
          ),
      },
      annotations: {
        title: "Publish Post to Platforms",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async (args) => {
      const results = await publishPost(args, env);
      return {
        content: [{ type: "text", text: JSON.stringify({ results }, null, 2) }],
      };
    }
  );

  return server;
}
