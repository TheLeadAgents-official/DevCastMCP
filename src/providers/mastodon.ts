import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";
import { countMastodon } from "../text.js";

const mastodonResponseSchema = z.object({
  id: z.string(),
  url: z.string().optional(),
});

function appendUrlIfPresent(req: PlatformPublishRequest): string {
  if (!req.url || req.text.includes(req.url)) return req.text;
  return `${req.text}\n\n${req.url}`;
}

export const mastodonProvider: SocialProvider = {
  id: "mastodon",
  name: "Mastodon",
  freeApi: true,
  maxChars: 500,
  supportsTitle: false,
  requiredEnv: ["MASTODON_INSTANCE_URL", "MASTODON_ACCESS_TOKEN"],
  notes: "Free native REST API on any Mastodon instance (e.g. mastodon.social, fosstodon.org).",

  isConfigured(env) {
    return Boolean(env.MASTODON_INSTANCE_URL?.trim() && env.MASTODON_ACCESS_TOKEN?.trim());
  },

  formatText(req) {
    return appendUrlIfPresent(req);
  },

  countText: countMastodon,

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const instanceUrl = env.MASTODON_INSTANCE_URL?.trim().replace(/\/+$/, "");
    const token = env.MASTODON_ACCESS_TOKEN?.trim();
    if (!instanceUrl || !token) {
      return {
        platform: "mastodon",
        ok: false,
        dryRun: false,
        error: "MASTODON_INSTANCE_URL and MASTODON_ACCESS_TOKEN are required.",
      };
    }

    const res = await fetchImpl(`${instanceUrl}/api/v1/statuses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        status: this.formatText(req),
        visibility: "public",
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return {
        platform: "mastodon",
        ok: false,
        dryRun: false,
        error: await describeHttpError("Mastodon API", res),
      };
    }

    const parsed = mastodonResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return {
        platform: "mastodon",
        ok: false,
        dryRun: false,
        error: "Unexpected Mastodon API response",
      };
    }

    return {
      platform: "mastodon",
      ok: true,
      dryRun: false,
      id: parsed.data.id,
      url: parsed.data.url,
    };
  },
};
