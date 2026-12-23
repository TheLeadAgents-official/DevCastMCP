import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";
import { countX } from "../text.js";

const xResponseSchema = z.object({
  data: z.object({
    id: z.string().min(1),
  }),
});

function appendUrlIfPresent(req: PlatformPublishRequest): string {
  if (!req.url || req.text.includes(req.url)) return req.text;
  return `${req.text}\n\n${req.url}`;
}

export const xProvider: SocialProvider = {
  id: "x",
  name: "X (Twitter)",
  freeApi: false,
  maxChars: 280,
  supportsTitle: false,
  requiredEnv: ["X_ACCESS_TOKEN"],
  notes: "Optional BYOK. X API POST /2/tweets requires prepaid pay-per-use X developer credits.",

  isConfigured(env) {
    return Boolean(env.X_ACCESS_TOKEN?.trim());
  },

  formatText(req) {
    return appendUrlIfPresent(req);
  },

  countText: countX,

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const token = env.X_ACCESS_TOKEN?.trim();
    if (!token) {
      return {
        platform: "x",
        ok: false,
        dryRun: false,
        error: "X_ACCESS_TOKEN is not set.",
      };
    }

    const res = await fetchImpl("https://api.x.com/2/tweets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: this.formatText(req),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return {
        platform: "x",
        ok: false,
        dryRun: false,
        error: await describeHttpError("X API", res),
      };
    }

    const parsed = xResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return {
        platform: "x",
        ok: false,
        dryRun: false,
        error: "Unexpected X API response",
      };
    }

    return {
      platform: "x",
      ok: true,
      dryRun: false,
      id: parsed.data.data.id,
      url: `https://x.com/i/web/status/${parsed.data.data.id}`,
    };
  },
};
