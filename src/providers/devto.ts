import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";

const devtoResponseSchema = z.object({
  id: z.number(),
  url: z.string().optional(),
});

export const devtoProvider: SocialProvider = {
  id: "devto",
  name: "Dev.to (Forem)",
  freeApi: true,
  maxChars: 100_000,
  supportsTitle: true,
  requiredEnv: ["DEVTO_API_KEY"],
  notes: "Free API key from Dev.to Settings -> Extensions. Supports Markdown & canonical_url.",

  isConfigured(env) {
    return Boolean(env.DEVTO_API_KEY?.trim());
  },

  formatText(req) {
    return req.text;
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const apiKey = env.DEVTO_API_KEY?.trim();
    if (!apiKey) {
      return { platform: "devto", ok: false, dryRun: false, error: "DEVTO_API_KEY is not set." };
    }

    const title = req.title?.trim() || req.text.split("\n")[0]?.slice(0, 120) || "Untitled Post";
    const body = {
      article: {
        title,
        body_markdown: req.text,
        published: req.published ?? false,
        tags: req.tags?.slice(0, 4) ?? [],
        ...(req.canonicalUrl ? { canonical_url: req.canonicalUrl } : {}),
      },
    };

    const res = await fetchImpl("https://dev.to/api/articles", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        platform: "devto",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Dev.to API", res),
      };
    }

    const parsed = devtoResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return {
        platform: "devto",
        ok: false,
        dryRun: false,
        error: "Unexpected response from Dev.to API",
      };
    }

    return {
      platform: "devto",
      ok: true,
      dryRun: false,
      id: String(parsed.data.id),
      url: parsed.data.url,
    };
  },
};
