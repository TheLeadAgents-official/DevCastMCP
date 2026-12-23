const MAX_DETAIL_LENGTH = 300;

function firstString(...values: unknown[]): string | undefined {
  return values.find((v): v is string => typeof v === "string" && v.trim() !== "");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** Pulls the human-readable reason out of the error shapes the supported APIs use. */
function extractDetail(body: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    // Slack answers in plain text ("invalid_payload"). An HTML error page is just noise.
    return body.trimStart().startsWith("<") ? undefined : body;
  }

  const root = asRecord(parsed);
  const nested = asRecord(root.error);
  const first = asRecord(Array.isArray(root.errors) ? root.errors[0] : undefined);
  const main = firstString(
    root.message,
    root.detail,
    root.description,
    nested.message,
    root.error,
    first.message,
    root.title
  );
  // Ghost and X keep the specific reason next to, or below, a generic message.
  const extra = firstString(first.context, first.message);
  if (main && extra && extra !== main) return `${main} (${extra})`;
  if (main) return main;

  // Discord and others can report only per-field errors.
  return Object.keys(root).length > 0 ? JSON.stringify(root) : undefined;
}

/** Describes a failed response, including the platform's own reason when it gives one. */
export async function describeHttpError(label: string, res: Response): Promise<string> {
  const summary = `${label} returned HTTP ${res.status}`;
  const body = await res.text().catch(() => "");
  const detail = extractDetail(body)?.replace(/\s+/g, " ").trim();
  if (!detail) return summary;
  const short =
    detail.length > MAX_DETAIL_LENGTH ? `${detail.slice(0, MAX_DETAIL_LENGTH)}…` : detail;
  return `${summary}: ${short}`;
}

/** Removes credential values from text, in case an API or a network error echoes one back. */
export function redactSecrets(
  text: string,
  envNames: readonly string[],
  env: NodeJS.ProcessEnv
): string {
  let out = text;
  for (const name of envNames) {
    if (!/TOKEN|PASSWORD|KEY|WEBHOOK/.test(name)) continue;
    const value = env[name]?.trim();
    if (value) out = out.replaceAll(value, "[redacted]");
  }
  return out;
}
