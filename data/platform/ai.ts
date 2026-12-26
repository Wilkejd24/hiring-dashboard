// The one client for the Claude API; what it is asked to do is in the `ai-*.ts` files beside it.

import type Anthropic from "@anthropic-ai/sdk";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * The AI draft adapter (AD-32, story 3.2). Only this module imports
 * `@anthropic-ai/sdk` (a lint rule refuses it anywhere else). It drafts the
 * four writeup texts from a trimmed input (`data/hiring/writeup-draft.ts`
 * builds it: name, role, stage, document text, staff notes; never contact
 * details, rating, history or committee data). The draft is returned, never
 * stored. No prompt, response, document or note text goes into an error, a
 * log line or an audit event: `AiDraftError.code` is the only thing a caller
 * may log (E03-REQ-14). Tests swap in a fake with `setAiDraftServiceForTests`;
 * end-to-end tests set `AI_DRAFT_TRANSPORT=fake`. Neither ever calls the API.
 *
 * It also writes a role's posting kit and short posts, from the public job
 * page only (`data/hiring/role-posts.ts`), with the same client, key and model.
 *
 * And it reads a receipt (story 21.2): one receipt's pictures and PDFs in, the
 * fields and how sure it is of each out, with the same client, key and model.
 * What is read is never logged or kept as an answer.
 */

/** AD-32: the hiring manager named "the latest Sonnet" (2026-12-15). */
export const AI_DRAFT_MODEL = "claude-sonnet-5-5";
/** Server-side refusal fallback, scalar form (needs the 2026-07-01 beta). */
export const AI_DRAFT_BETA = "server-side-fallback-2026-07-01";
/** E03-REQ-13: a draft that takes longer than this is a failure. */
export const AI_DRAFT_TIMEOUT_MS = 60_000;
export const AI_DRAFT_MAX_TOKENS = 8000;

/** A draft failed. `code` is safe to log (no key, no prompt or response text). */
export class AiDraftError extends Error {
  constructor(readonly code: string) {
    super(`AI draft failed: ${code}`);
    this.name = "AiDraftError";
  }
}

/** Escapes text placed between the input's tags, so document text cannot close or open one. */
export const escapeTagText = (s: string) => s.replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttr = (s: string) => escapeTagText(s).replace(/"/g, "&quot;");

/** A safe code for an SDK or network failure: its kind and status only. */
function codeFor(sdk: typeof Anthropic, error: unknown): string {
  if (error instanceof sdk.APIConnectionTimeoutError) return "timeout";
  if (error instanceof sdk.APIUserAbortError) return "aborted";
  if (error instanceof sdk.APIConnectionError) return "network";
  if (error instanceof sdk.APIError) return typeof error.status === "number" ? `http_${error.status}` : "api_error";
  return "unknown";
}

/** A part of the message to the model: text, a picture or a PDF. */
export type ClaudeContentBlock = Anthropic.Beta.BetaContentBlockParam;

type AiCall = { system: string; user: string | Anthropic.Beta.BetaContentBlockParam[]; schema: Record<string, unknown>; effort: "low" | "medium" };

/** One structured request to the Claude API; returns the answer's JSON text. */
export async function askClaude(apiKey: string, call: AiCall, fetchImpl: typeof fetch | undefined, timeoutMs: number): Promise<string> {
  // Loaded here, not at the top: every page that only asks whether drafting is on would load the SDK too.
  const { default: Sdk } = await import("@anthropic-ai/sdk");
  const client = new Sdk({
    apiKey,
    timeout: timeoutMs,
    maxRetries: 1,
    // The SDK's own logging is off: nothing about a request reaches the console.
    logLevel: "off",
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
  let response: Anthropic.Beta.BetaMessage;
  // E03-REQ-13: one bound on the whole request, retry included.
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    response = await client.beta.messages.create(
      {
        model: AI_DRAFT_MODEL,
        max_tokens: AI_DRAFT_MAX_TOKENS,
        betas: [AI_DRAFT_BETA],
        fallbacks: "default",
        output_config: { effort: call.effort, format: { type: "json_schema", schema: call.schema } },
        system: call.system,
        messages: [{ role: "user", content: call.user }],
      },
      { signal },
    );
  } catch (error) {
    throw new AiDraftError(signal.aborted ? "timeout" : codeFor(Sdk, error));
  }
  // The whole fallback chain declined, or the answer was cut off: not a usable draft.
  if (response.stop_reason === "refusal") throw new AiDraftError("refusal");
  if (response.stop_reason === "max_tokens") throw new AiDraftError("max_tokens");
  if (response.stop_reason !== "end_turn") throw new AiDraftError("unexpected_stop");
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

export function anthropicKey(): string | undefined {
  try {
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const key = env.ANTHROPIC_API_KEY;
    if (typeof key === "string" && key) return key;
  } catch {
    // Not running inside a Cloudflare request (local Node, tests).
  }
  return process.env.ANTHROPIC_API_KEY || undefined;
}

/** Local and end-to-end tests only: never set on a deployed environment. */
export const fakeTransport = () => process.env.AI_DRAFT_TRANSPORT === "fake";
