import { z } from "zod";
import type {
  PlatformPublishRequest,
  PlatformPublishResult,
  SocialProvider,
} from "../types.js";
import { describeHttpError } from "../errors.js";
import { markdownToHtml } from "../text.js";

const wpResponseSchema = z.object({
  id: z.number(),
  link: z.string().optional(),
});

export const wordpressProvider: SocialProvider = {
  id: "wordpress",
  name: "WordPress (REST API)",
  freeApi: true,
  maxChars: 100_000,
  supportsTitle: true,
  requiredEnv: ["WORDPRESS_SITE_URL", "WORDPRESS_USERNAME", "WORDPRESS_APP_PASSWORD"],
  notes: "Free built-in WordPress REST API using Application Passwords. Markdown is converted to HTML (draft by default unless published=true).",

  isConfigured(env) {
    return Boolean(
      env.WORDPRESS_SITE_URL?.trim() &&
        env.WORDPRESS_USERNAME?.trim() &&
        env.WORDPRESS_APP_PASSWORD?.trim()
    );
  },

  formatText(req) {
    return req.text;
  },

  async publish(req, env, fetchImpl = fetch): Promise<PlatformPublishResult> {
    const siteUrl = env.WORDPRESS_SITE_URL?.trim().replace(/\/+$/, "");
    const username = env.WORDPRESS_USERNAME?.trim();
    const appPassword = env.WORDPRESS_APP_PASSWORD?.trim();

    if (!siteUrl || !username || !appPassword) {
      return {
        platform: "wordpress",
        ok: false,
        dryRun: false,
        error: "WORDPRESS_SITE_URL, WORDPRESS_USERNAME, and WORDPRESS_APP_PASSWORD are required.",
      };
    }

    const title = req.title?.trim() || req.text.split("\n")[0]?.slice(0, 120) || "Untitled Post";
    const basicAuth = Buffer.from(`${username}:${appPassword}`).toString("base64");

    const res = await fetchImpl(`${siteUrl}/wp-json/wp/v2/posts`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        content: markdownToHtml(req.text),
        status: req.published ? "publish" : "draft",
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      return {
        platform: "wordpress",
        ok: false,
        dryRun: false,
        error: await describeHttpError("WordPress API", res),
      };
    }

    const parsed = wpResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      return {
        platform: "wordpress",
        ok: false,
        dryRun: false,
        error: "Unexpected WordPress API response",
      };
    }

    return {
      platform: "wordpress",
      ok: true,
      dryRun: false,
      id: String(parsed.data.id),
      url: parsed.data.link,
    };
  },
};
