import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listPlatforms, previewPost, publishPost } from "./providers/index.js";
import { platformIdSchema } from "./types.js";

export function createDevCastServer(env: NodeJS.ProcessEnv = process.env): McpServer {
  const server = new McpServer({
    name: "devcast-mcp",
    version: "0.1.0",
  });

  server.tool(
    "list_platforms",
    "List supported developer & social platforms, whether their official API is free, character limits, and which ones are configured via environment variables.",
    {},
    async () => {
      const platforms = listPlatforms(env);
      return {
        content: [{ type: "text", text: JSON.stringify({ platforms }, null, 2) }],
      };
    }
  );

  server.tool(
    "preview_post",
    "Validate and preview how a post or article renders for each target platform (checks character limits and missing env vars without making network requests).",
    {
      platforms: z.array(platformIdSchema).min(1),
      text: z.string().trim().min(1).max(100_000),
      title: z.string().trim().min(1).max(200).optional(),
      url: z.string().url().optional(),
      canonicalUrl: z.string().url().optional(),
      tags: z.array(z.string().trim().min(1).max(30)).max(4).optional(),
      published: z.boolean().optional(),
    },
    async (args) => {
      const previews = previewPost(args, env);
      return {
        content: [{ type: "text", text: JSON.stringify({ previews }, null, 2) }],
      };
    }
  );

  server.tool(
    "publish_post",
    "Publish a post or article to one or more platforms via their official BYOK APIs. Defaults to dryRun=true so nothing posts until explicitly confirmed with dryRun=false.",
    {
      platforms: z.array(platformIdSchema).min(1),
      text: z.string().trim().min(1).max(100_000),
      title: z.string().trim().min(1).max(200).optional(),
      url: z.string().url().optional(),
      canonicalUrl: z.string().url().optional(),
      tags: z.array(z.string().trim().min(1).max(30)).max(4).optional(),
      published: z.boolean().optional(),
      dryRun: z.boolean().default(true),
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
