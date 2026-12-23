import { describe, it, expect, vi } from "vitest";
import { listPlatforms, previewPost, publishPost } from "../providers/index.js";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("DevCastMCP provider registry & tools", () => {
  it("lists all 12 platforms (11 free + optional paid X) and marks configured env state", () => {
    const platforms = listPlatforms({
      DEVTO_API_KEY: "devto-secret",
      DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/abc",
      TELEGRAM_BOT_TOKEN: "123:tok",
      TELEGRAM_CHAT_ID: "@devchannel",
    });

    expect(platforms).toHaveLength(12);
    expect(platforms.filter((p) => p.freeApi)).toHaveLength(11);
    expect(platforms.find((p) => p.id === "devto")?.configured).toBe(true);
    expect(platforms.find((p) => p.id === "discord")?.configured).toBe(true);
    expect(platforms.find((p) => p.id === "telegram")?.configured).toBe(true);
    expect(platforms.find((p) => p.id === "ghost")?.configured).toBe(false);
    expect(platforms.find((p) => p.id === "x")?.freeApi).toBe(false);
  });

  it("previewPost flags missing env vars and character overflows without network calls", () => {
    const longText = "a".repeat(320);
    const previews = previewPost(
      { platforms: ["bluesky", "linkedin", "discord"], text: longText },
      {}
    );

    const bsky = previews.find((p) => p.platform === "bluesky");
    const li = previews.find((p) => p.platform === "linkedin");
    const discord = previews.find((p) => p.platform === "discord");
    expect(bsky?.valid).toBe(false);
    expect(bsky?.warnings.some((w) => w.includes("300"))).toBe(true);
    expect(li?.valid).toBe(true);
    expect(discord?.valid).toBe(true);
    expect(discord?.configured).toBe(false);
  });

  it("publishPost defaults to dryRun without invoking fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const results = await publishPost(
      {
        platforms: ["devto", "discord", "telegram", "slack", "github-discussions", "wordpress", "ghost"],
        text: "Hello developers from DevCastMCP!",
        dryRun: true,
      },
      {
        DEVTO_API_KEY: "k",
        DISCORD_WEBHOOK_URL: "k",
        TELEGRAM_BOT_TOKEN: "k",
        TELEGRAM_CHAT_ID: "k",
        SLACK_WEBHOOK_URL: "k",
        GITHUB_TOKEN: "k",
        GITHUB_DISCUSSION_REPO_ID: "k",
        GITHUB_DISCUSSION_CATEGORY_ID: "k",
        WORDPRESS_SITE_URL: "k",
        WORDPRESS_USERNAME: "k",
        WORDPRESS_APP_PASSWORD: "k",
        GHOST_API_URL: "k",
        GHOST_ADMIN_API_KEY: "k",
      },
      fetchMock
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(results).toHaveLength(7);
    expect(results.every((r) => r.ok && r.dryRun)).toBe(true);
  });

  it("rejects malformed Ghost Admin API keys without calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const results = await publishPost(
      {
        platforms: ["ghost"],
        title: "Test Post",
        text: "Hello Ghost",
        dryRun: false,
      },
      {
        GHOST_API_URL: "https://blog.example.com",
        GHOST_ADMIN_API_KEY: "not-a-valid-key",
      },
      fetchMock
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(results[0]?.ok).toBe(false);
    expect(results[0]?.error).toContain("{id}:{hex_secret}");
  });

  it("publishes across all 12 official endpoints", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url === "https://dev.to/api/articles") {
        return jsonResponse({ id: 42, url: "https://dev.to/tla/hello" }, 201);
      }
      if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
        return jsonResponse({ accessJwt: "jwt-1", did: "did:plc:123" });
      }
      if (url.endsWith("/xrpc/com.atproto.repo.createRecord")) {
        return jsonResponse({ uri: "at://did:plc:123/app.bsky.feed.post/abc123" });
      }
      if (url === "https://fosstodon.org/api/v1/statuses") {
        return jsonResponse({ id: "99", url: "https://fosstodon.org/@tla/99" });
      }
      if (url === "https://api.linkedin.com/rest/posts") {
        return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:555" } });
      }
      if (url === "https://graph.threads.net/v1.0/12345/threads") {
        return jsonResponse({ id: "container-1" });
      }
      if (url === "https://graph.threads.net/v1.0/12345/threads_publish") {
        return jsonResponse({ id: "thread-777" });
      }
      if (url.startsWith("https://discord.com/api/webhooks/1/tok")) {
        return jsonResponse({ id: "discord-msg-1" });
      }
      if (url === "https://api.telegram.org/bot123:tg/sendMessage") {
        return jsonResponse({ ok: true, result: { message_id: 808 } });
      }
      if (url === "https://hooks.slack.com/services/T0/B0/XYZ") {
        return new Response("ok", { status: 200 });
      }
      if (url === "https://api.github.com/graphql") {
        return jsonResponse({
          data: {
            createDiscussion: {
              discussion: {
                id: "D_kwDO123",
                url: "https://github.com/TheLeadAgents-official/schma.dev/discussions/1",
              },
            },
          },
        });
      }
      if (url === "https://blog.example.com/wp-json/wp/v2/posts") {
        return jsonResponse({ id: 901, link: "https://blog.example.com/?p=901" }, 201);
      }
      if (url === "https://ghost.example.com/ghost/api/admin/posts/") {
        return jsonResponse({
          posts: [{ id: "ghost-1", url: "https://ghost.example.com/launching-schma/" }],
        }, 201);
      }
      if (url === "https://api.x.com/2/tweets") {
        return jsonResponse({ data: { id: "1900001" } }, 201);
      }
      return jsonResponse({ error: `unexpected url: ${url}` }, 404);
    });

    const env: NodeJS.ProcessEnv = {
      DEVTO_API_KEY: "k-devto",
      BLUESKY_IDENTIFIER: "tla.bsky.social",
      BLUESKY_APP_PASSWORD: "k-bsky",
      MASTODON_INSTANCE_URL: "https://fosstodon.org",
      MASTODON_ACCESS_TOKEN: "k-masto",
      LINKEDIN_ACCESS_TOKEN: "k-li",
      LINKEDIN_AUTHOR_URN: "urn:li:person:abc",
      THREADS_USER_ID: "12345",
      THREADS_ACCESS_TOKEN: "k-threads",
      DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/tok",
      TELEGRAM_BOT_TOKEN: "123:tg",
      TELEGRAM_CHAT_ID: "@schmadev",
      SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T0/B0/XYZ",
      GITHUB_TOKEN: "ghp_mock",
      GITHUB_DISCUSSION_REPO_ID: "R_123",
      GITHUB_DISCUSSION_CATEGORY_ID: "DIC_456",
      WORDPRESS_SITE_URL: "https://blog.example.com",
      WORDPRESS_USERNAME: "admin",
      WORDPRESS_APP_PASSWORD: "wp-app-password",
      GHOST_API_URL: "https://ghost.example.com",
      GHOST_ADMIN_API_KEY: "64characterid:0123456789abcdef0123456789abcdef",
      X_ACCESS_TOKEN: "k-x",
    };

    const results = await publishPost(
      {
        platforms: [
          "devto",
          "bluesky",
          "mastodon",
          "linkedin",
          "threads",
          "discord",
          "telegram",
          "slack",
          "github-discussions",
          "wordpress",
          "ghost",
          "x",
        ],
        title: "Launching SCHMA",
        text: "BYOD PostgreSQL Headless CMS.",
        url: "https://schma.dev",
        canonicalUrl: "https://schma.dev/blog/launch",
        tags: ["postgres", "nextjs"],
        dryRun: false,
      },
      env,
      fetchMock
    );

    expect(results).toHaveLength(12);
    expect(results.every((r) => r.ok && !r.dryRun)).toBe(true);
    expect(results.find((r) => r.platform === "discord")?.id).toBe("discord-msg-1");
    expect(results.find((r) => r.platform === "telegram")?.id).toBe("808");
    expect(results.find((r) => r.platform === "github-discussions")?.url).toContain("discussions/1");
    expect(results.find((r) => r.platform === "wordpress")?.id).toBe("901");
    expect(results.find((r) => r.platform === "ghost")?.id).toBe("ghost-1");
  });
});
