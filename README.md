<p align="center">
  <img src="https://raw.githubusercontent.com/TheLeadAgents-official/DevCastMCP/main/assets/logo.jpg" alt="DevCastMCP Logo" width="96" height="96" />
</p>

<h1 align="center">DevCastMCP</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/devcast-mcp"><img src="https://img.shields.io/npm/v/devcast-mcp.svg" alt="npm version" /></a>
  <a href="https://github.com/TheLeadAgents-official/DevCastMCP/actions/workflows/ci.yml"><img src="https://github.com/TheLeadAgents-official/DevCastMCP/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://glama.ai/mcp/servers/TheLeadAgents-official/DevCastMCP"><img src="https://glama.ai/mcp/servers/TheLeadAgents-official/DevCastMCP/badges/score.svg" alt="Glama MCP Server" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg" alt="Node.js >= 20" /></a>
</p>

Open-source, **Bring Your Own Keys (BYOK)** Model Context Protocol (MCP) server for cross-posting developer updates, release notes, and technical articles across **12 official APIs** (11 completely `$0` free + optional BYOK X) directly from Claude Desktop, Claude Code, Cursor, or any MCP client.

Built by **The Lead Agents Ltd** — makers of [SCHMA](https://schma.dev), the BYOD-PostgreSQL Headless CMS.

---

## Supported Platforms (Official APIs Only)

| Platform | ID | Official API Free? | Required Env Vars | Max Length |
| :--- | :--- | :--- | :--- | :--- |
| **Dev.to (Forem)** | `devto` | Yes (`$0`) | `DEVTO_API_KEY` | 100k chars (Markdown) |
| **Bluesky (ATProto)** | `bluesky` | Yes (`$0`) | `BLUESKY_IDENTIFIER`, `BLUESKY_APP_PASSWORD` | 300 chars |
| **Mastodon** | `mastodon` | Yes (`$0`) | `MASTODON_INSTANCE_URL`, `MASTODON_ACCESS_TOKEN` | 500 chars |
| **LinkedIn (Profile)** | `linkedin` | Yes (`$0`) | `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AUTHOR_URN` | 3,000 chars |
| **Threads (Meta)** | `threads` | Yes (`$0`, own account) | `THREADS_USER_ID`, `THREADS_ACCESS_TOKEN` | 500 chars |
| **Discord** | `discord` | Yes (`$0`) | `DISCORD_WEBHOOK_URL` | 2,000 chars |
| **Telegram** | `telegram` | Yes (`$0`) | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | 4,096 chars |
| **Slack** | `slack` | Yes (`$0`) | `SLACK_WEBHOOK_URL` | 40,000 chars |
| **GitHub Discussions** | `github-discussions` | Yes (`$0`) | `GITHUB_TOKEN`, `GITHUB_DISCUSSION_REPO_ID`, `GITHUB_DISCUSSION_CATEGORY_ID` | 65,536 chars |
| **WordPress** | `wordpress` | Yes (`$0`) | `WORDPRESS_SITE_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD` | 100k chars (Markdown, sent as HTML) |
| **Ghost** | `ghost` | Yes (`$0`) | `GHOST_API_URL`, `GHOST_ADMIN_API_KEY` | 100k chars (Markdown) |
| **X / Twitter** | `x` | Paid (X developer credits) | `X_ACCESS_TOKEN` | 280 chars |

Lengths are counted the way each platform counts them: links are 23 characters on X and Mastodon, emoji are 2 on X, and Bluesky and Mastodon count visible characters.

> **Why HN, Reddit, Substack, Medium, Hashnode, and Product Hunt aren't bundled:** Hacker News and Substack APIs are read-only; Reddit ended self-service API access; Medium deprecated its publishing API; Hashnode gates API publishing behind Pro; Product Hunt restricts write mutations. DevCastMCP only uses documented, compliant official APIs.

> **BYOK & Compliance Notice:** DevCastMCP runs locally with your own credentials. Users are responsible for complying with each platform's terms of service and rate limits.

---

## Tools Exposed

1. **`list_platforms`** — Lists all 12 platforms, free/paid API status, character limits, and which ones are configured in your environment (never exposes secret values).
2. **`preview_post`** — Renders and validates a post or article against each platform's character limits and required env vars without making network calls.
3. **`publish_post`** — Publishes to one or more platforms. **Defaults to `dryRun: true`** so nothing posts until you explicitly pass `dryRun: false`. A dry run reports `ok: false` for any platform that is over its limit or missing env vars. Discord posts never ping `@everyone` or `@here`.

---

## Quick Start (Claude Desktop / Cursor)

```json
{
  "mcpServers": {
    "devcast": {
      "command": "npx",
      "args": ["-y", "devcast-mcp"],
      "env": {
        "DEVTO_API_KEY": "your_devto_key",
        "BLUESKY_IDENTIFIER": "yourhandle.bsky.social",
        "BLUESKY_APP_PASSWORD": "your_app_password",
        "DISCORD_WEBHOOK_URL": "https://discord.com/api/webhooks/...",
        "TELEGRAM_BOT_TOKEN": "123456:ABC...",
        "TELEGRAM_CHAT_ID": "@your_channel"
      }
    }
  }
}
```

---

## OAuth Helper CLI (LinkedIn & Threads)

Need to grab your LinkedIn `LINKEDIN_ACCESS_TOKEN` + `LINKEDIN_AUTHOR_URN` or a 60-day long-lived Meta `THREADS_ACCESS_TOKEN` + `THREADS_USER_ID`? Run the built-in OAuth helper:

```bash
# LinkedIn personal profile (openid, profile, w_member_social)
LINKEDIN_CLIENT_ID=... LINKEDIN_CLIENT_SECRET=... npx -y devcast-mcp auth linkedin

# Meta Threads (threads_basic, threads_content_publish — exchanges for 60-day token)
THREADS_APP_ID=... THREADS_APP_SECRET=... npx -y devcast-mcp auth threads
```

Pass `--redirect-uri <uri>` and `--code <code>` if your app uses an HTTPS redirect URI.

---

## Local Development

```bash
pnpm install
pnpm check-types
pnpm test
pnpm build
```

## Glama MCP Directory

You can browse DevCastMCP's tools, inspect its quality score, or test it online with [MCP Inspector](https://glama.ai/mcp/inspector) on its [Glama MCP Server listing](https://glama.ai/mcp/servers/TheLeadAgents-official/DevCastMCP).

---

## License

MIT © 2026 [The Lead Agents Ltd](https://schma.dev)

See [CONTRIBUTING.md](./CONTRIBUTING.md) to add a new official-API provider and [SECURITY.md](./SECURITY.md) for security details.
