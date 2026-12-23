import { describe, it, expect, afterEach } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createDevCastServer } from "../server.js";

describe("DevCastMCP MCP server tool contracts", () => {
  let client: Client | undefined;

  afterEach(async () => {
    if (client) {
      await client.close();
      client = undefined;
    }
  });

  async function connectServer(env: NodeJS.ProcessEnv = {}) {
    const server = createDevCastServer(env);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "devcast-test-client", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return client;
  }

  it("registers list_platforms, preview_post, and publish_post with MCP annotations", async () => {
    const mcp = await connectServer();
    const { tools } = await mcp.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

    expect(Object.keys(byName).sort()).toEqual([
      "list_platforms",
      "preview_post",
      "publish_post",
    ]);
    expect(byName.list_platforms?.annotations?.readOnlyHint).toBe(true);
    expect(byName.preview_post?.annotations?.readOnlyHint).toBe(true);
    expect(byName.publish_post?.annotations?.readOnlyHint).toBe(false);
    expect(byName.publish_post?.annotations?.openWorldHint).toBe(true);
  });

  it("list_platforms returns all 12 platforms without exposing secret values", async () => {
    const mcp = await connectServer({ DEVTO_API_KEY: "super-secret-value" });
    const res = await mcp.callTool({ name: "list_platforms", arguments: {} });
    const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";

    expect(text).not.toContain("super-secret-value");
    const parsed = JSON.parse(text) as { platforms: Array<{ id: string; configured: boolean }> };
    expect(parsed.platforms).toHaveLength(12);
    expect(parsed.platforms.find((p) => p.id === "devto")?.configured).toBe(true);
    expect(parsed.platforms.find((p) => p.id === "bluesky")?.configured).toBe(false);
  });

  it("preview_post validates character limits and configuration without network calls", async () => {
    const mcp = await connectServer({});
    const res = await mcp.callTool({
      name: "preview_post",
      arguments: {
        platforms: ["bluesky", "devto"],
        title: "Hello SCHMA",
        text: "a".repeat(310),
      },
    });
    const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text) as {
      previews: Array<{ platform: string; valid: boolean; configured: boolean }>;
    };

    expect(parsed.previews.find((p) => p.platform === "bluesky")?.valid).toBe(false);
    expect(parsed.previews.find((p) => p.platform === "devto")?.valid).toBe(true);
    expect(parsed.previews.find((p) => p.platform === "devto")?.configured).toBe(false);
  });

  it("publish_post defaults to dryRun=true when omitted", async () => {
    const mcp = await connectServer({
      DEVTO_API_KEY: "k",
      BLUESKY_IDENTIFIER: "k",
      BLUESKY_APP_PASSWORD: "k",
      MASTODON_INSTANCE_URL: "k",
      MASTODON_ACCESS_TOKEN: "k",
    });
    const res = await mcp.callTool({
      name: "publish_post",
      arguments: {
        platforms: ["devto", "bluesky", "mastodon"],
        text: "Safe dry-run test from DevCastMCP.",
      },
    });
    const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text) as {
      results: Array<{ platform: string; ok: boolean; dryRun: boolean }>;
    };

    expect(parsed.results).toHaveLength(3);
    expect(parsed.results.every((r) => r.ok && r.dryRun)).toBe(true);
  });
});
