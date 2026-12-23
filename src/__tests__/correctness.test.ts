import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { previewPost, publishPost } from "../providers/index.js";
import { findUrls } from "../text.js";
import type { PlatformId, PublishInput } from "../types.js";
import { VERSION } from "../version.js";

const ENV: NodeJS.ProcessEnv = {
  DEVTO_API_KEY: "k-devto",
  BLUESKY_IDENTIFIER: "tla.bsky.social",
  BLUESKY_APP_PASSWORD: "k-bsky",
  MASTODON_INSTANCE_URL: "https://fosstodon.org",
  MASTODON_ACCESS_TOKEN: "k-masto",
  LINKEDIN_ACCESS_TOKEN: "k-li",
  LINKEDIN_AUTHOR_URN: "urn:li:person:abc",
  DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/hook-secret",
  SLACK_WEBHOOK_URL: "https://hooks.slack.com/services/T0/B0/XYZ",
  WORDPRESS_SITE_URL: "https://blog.example.com",
  WORDPRESS_USERNAME: "admin",
  WORDPRESS_APP_PASSWORD: "wp-app-password",
  GHOST_API_URL: "https://ghost.example.com",
  GHOST_ADMIN_API_KEY: "keyid:0123456789abcdef",
  X_ACCESS_TOKEN: "k-x",
};

function successResponse(url: string): Response {
  const { hostname, pathname } = new URL(url);
  if (pathname.endsWith("createSession")) {
    return Response.json({ accessJwt: "jwt", did: "did:plc:123" });
  }
  if (pathname.endsWith("createRecord")) {
    return Response.json({ uri: "at://did:plc:123/app.bsky.feed.post/abc" });
  }
  if (hostname === "api.x.com") return Response.json({ data: { id: "1" } });
  if (hostname === "blog.example.com") return Response.json({ id: 1 });
  return Response.json({ id: "1" });
}

/** Publishes live against a stub and returns the results with every JSON body that was sent. */
async function publish(
  input: Omit<PublishInput, "dryRun">,
  respond: (url: string) => Response = successResponse
) {
  const bodies: any[] = [];
  const results = await publishPost({ ...input, dryRun: false }, ENV, async (url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return respond(String(url));
  });
  return { results, bodies };
}

const count = (platform: PlatformId, text: string) =>
  previewPost({ platforms: [platform], text }, ENV)[0]!;

describe("LinkedIn payload", () => {
  const commentary = async (text: string) =>
    (await publish({ platforms: ["linkedin"], text })).bodies[0].commentary;

  it("escapes reserved characters", async () => {
    expect(await commentary("DevCast (v0.1) by a@b.co: *new* snake_case [x] {y} <z> ~ | \\")).toBe(
      "DevCast \\(v0.1\\) by a\\@b.co: \\*new\\* snake\\_case \\[x\\] \\{y\\} \\<z\\> \\~ \\| \\\\"
    );
  });

  it("keeps hashtags and explicit mentions working", async () => {
    expect(await commentary("#mcp and #open_source, not C# or #1")).toBe(
      "{hashtag|\\#|mcp} and {hashtag|\\#|open\\_source}, not C\\# or \\#1"
    );
    expect(await commentary("By @[Lead (UK)](urn:li:organization:42)")).toBe(
      "By @[Lead \\(UK\\)](urn:li:organization:42)"
    );
  });

  it("previews the readable text, not the escaped text", () => {
    const preview = count("linkedin", "(hi)");
    expect(preview.renderedText).toBe("(hi)");
    expect(preview.charCount).toBe(4);
  });
});

describe("Bluesky payload", () => {
  it("marks links and hashtags with UTF-8 byte offsets", async () => {
    const { bodies } = await publish({
      platforms: ["bluesky"],
      text: "Café 🚀 (https://a.dev/x). #mcp",
      url: "https://schma.dev",
    });
    const { text, facets } = bodies[1].record;
    const bytes = Buffer.from(text, "utf8");
    const seen = facets.map(
      (f: { index: { byteStart: number; byteEnd: number }; features: Record<string, string>[] }) => [
        bytes.subarray(f.index.byteStart, f.index.byteEnd).toString("utf8"),
        f.features[0]!.uri ?? f.features[0]!.tag,
      ]
    );
    expect(seen).toEqual([
      ["https://a.dev/x", "https://a.dev/x"],
      ["https://schma.dev", "https://schma.dev"],
      ["#mcp", "mcp"],
    ]);
  });

  it("omits facets when there is nothing to mark", async () => {
    const { bodies } = await publish({ platforms: ["bluesky"], text: "plain" });
    expect(bodies[1].record).not.toHaveProperty("facets");
  });

  it("counts graphemes, and still enforces the 3000 byte limit", () => {
    expect(count("bluesky", "👨‍👩‍👧".repeat(100))).toMatchObject({ charCount: 100, valid: true });
    expect(count("bluesky", "👨‍👩‍👧".repeat(200))).toMatchObject({ charCount: 200, valid: false });
    expect(count("bluesky", "a".repeat(301)).valid).toBe(false);
  });
});

describe("WordPress payload", () => {
  const content = async (text: string) =>
    (await publish({ platforms: ["wordpress"], title: "T", text })).bodies[0].content;

  it("converts Markdown to HTML", async () => {
    expect(await content("## Heading\n\n**bold** and `a < b`\n\n- one\n- two")).toBe(
      "<h2>Heading</h2>\n<p><strong>bold</strong> and <code>a &lt; b</code></p>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>"
    );
  });

  it("does not leave soft line breaks for WordPress to turn into <br>", async () => {
    expect(await content("one\ntwo **three\nfour**")).toBe("<p>one two <strong>three four</strong></p>");
    expect(await content("```\na\nb\n```")).toBe("<pre><code>a\nb\n</code></pre>");
  });

  it("passes existing HTML through", async () => {
    expect(await content("<p>Hi <em>you</em></p>")).toBe("<p>Hi <em>you</em></p>");
  });
});

describe("Discord payload", () => {
  it("never allows @everyone or @here to ping", async () => {
    const { bodies } = await publish({ platforms: ["discord"], text: "hi @everyone" });
    expect(bodies[0].allowed_mentions).toEqual({ parse: ["users", "roles"] });
  });
});

describe("character counting", () => {
  it("counts X links as 23, and emoji and CJK as 2", () => {
    expect(count("x", `https://example.com/${"a".repeat(300)}`)).toMatchObject({
      charCount: 23,
      valid: true,
    });
    expect(count("x", "漢".repeat(140)).valid).toBe(true);
    expect(count("x", "漢".repeat(141)).valid).toBe(false);
    expect(count("x", "👨‍👩‍👧👾🙋🏽").charCount).toBe(6);
    expect(count("x", "schma.dev is live").charCount).toBe(31);
    expect(count("x", "node.js v1.2.3").charCount).toBe(14);
  });

  it("stays fast when a link is followed by a very long run of punctuation", () => {
    const text = `https://e.com/a_(b)${")".repeat(90_000)}`;
    const started = performance.now();
    expect(findUrls(text).map((match) => match.url)).toEqual(["https://e.com/a_(b)"]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("counts Mastodon links as 23 and skips the domain of a mention", () => {
    expect(count("mastodon", `https://e.com/${"a".repeat(600)}`)).toMatchObject({
      charCount: 23,
      valid: true,
    });
    expect(count("mastodon", "hi @alice@example.com!").charCount).toBe("hi @alice!".length);
  });
});

describe("dry run", () => {
  it("fails for missing env vars and names only the missing ones", async () => {
    const input: PublishInput = { platforms: ["bluesky", "devto"], text: "x", dryRun: true };
    const results = await publishPost(input, { BLUESKY_IDENTIFIER: "me", DEVTO_API_KEY: "k" });
    expect(results).toEqual([
      { platform: "bluesky", ok: false, dryRun: true, error: "Missing env vars: BLUESKY_APP_PASSWORD" },
      { platform: "devto", ok: true, dryRun: true },
    ]);
  });
});

describe("repeated platforms", () => {
  it("posts, and previews, once", async () => {
    const { results, bodies } = await publish({ platforms: ["x", "x"], text: "hello" });
    expect(bodies).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(previewPost({ platforms: ["x", "x"], text: "hello" }, ENV)).toHaveLength(1);
  });
});

describe("error messages", () => {
  const errorFor = async (platform: PlatformId, body: string, status = 400) =>
    (await publish({ platforms: [platform], text: "hello" }, () => new Response(body, { status })))
      .results[0]?.error;

  it.each<[PlatformId, unknown, string]>([
    ["devto", { error: "Tag is invalid", status: 422 }, "Dev.to API returned HTTP 400: Tag is invalid"],
    ["linkedin", { message: "Expired token", status: 401 }, "LinkedIn API returned HTTP 400: Expired token"],
    [
      "bluesky",
      { error: "AuthenticationRequired", message: "Invalid password" },
      "Bluesky auth returned HTTP 400: Invalid password",
    ],
    [
      "ghost",
      { errors: [{ message: "Validation error", context: "Title is too long" }] },
      "Ghost Admin API returned HTTP 400: Validation error (Title is too long)",
    ],
    ["x", { title: "Forbidden", detail: "Duplicate content" }, "X API returned HTTP 400: Duplicate content"],
    ["discord", { content: ["Too long"] }, 'Discord webhook returned HTTP 400: {"content":["Too long"]}'],
  ])("includes the reason from %s", async (platform, body, expected) => {
    expect(await errorFor(platform, JSON.stringify(body))).toBe(expected);
  });

  it("handles plain text, HTML, empty and very long bodies", async () => {
    expect(await errorFor("slack", "invalid_payload")).toBe("Slack webhook returned HTTP 400: invalid_payload");
    expect(await errorFor("slack", "<html>Bad gateway</html>", 502)).toBe("Slack webhook returned HTTP 502");
    expect(await errorFor("slack", "")).toBe("Slack webhook returned HTTP 400");
    expect((await errorFor("slack", "a".repeat(5000)))?.length).toBeLessThan(400);
  });

  it("never repeats a credential, from a response or a thrown error", async () => {
    expect(await errorFor("x", JSON.stringify({ detail: "Bad token k-x" }))).toBe(
      "X API returned HTTP 400: Bad token [redacted]"
    );
    const [result] = await publishPost(
      { platforms: ["discord"], text: "hi", dryRun: false },
      ENV,
      async (url) => {
        throw new TypeError(`Failed to parse URL from ${String(url)}`);
      }
    );
    expect(result?.error).not.toContain("hook-secret");
  });
});

it("reports the same version as package.json", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  expect(VERSION).toBe(pkg.version);
});
