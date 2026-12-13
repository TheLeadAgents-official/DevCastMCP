# Security Policy

## Security Model

- **100% Local & BYOK:** `devcast-mcp` runs locally over stdio inside your MCP client. It never sends analytics, telemetry, or credentials to any third-party server other than the official platform APIs you explicitly invoke.
- **No Secret Leakage:** `list_platforms` and `preview_post` only report boolean `configured` status and never return credential values.
- **Safe Publishing Default:** `publish_post` defaults to `dryRun: true` so nothing is posted without explicit confirmation (`dryRun: false`).

## Reporting a Vulnerability

If you discover a security vulnerability in DevCastMCP, please report it privately rather than opening a public issue:

- Use **GitHub Private Vulnerability Reporting** under the **Security** tab of `TheLeadAgents-official/DevCastMCP`, or
- Email **security@schma.dev** with reproduction steps.

We will acknowledge reports within 48 hours and coordinate a fix before public disclosure.
