import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { printCliHelp, runAuthCommand } from "./cli/auth.js";
import { createDevCastServer } from "./server.js";
import { VERSION } from "./version.js";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    printCliHelp();
    return;
  }

  if (cmd === "--version" || cmd === "-v") {
    console.log(VERSION);
    return;
  }

  if (cmd === "auth") {
    await runAuthCommand(args.slice(1), process.env);
    return;
  }

  const server = createDevCastServer(process.env);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[devcast-mcp] Fatal error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
