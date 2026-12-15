/**
 * E04-REQ-30: unsent questionnaire answers kept on this device. Keyed by
 * application and step, stored with when they were saved; drafts older than
 * 7 days are ignored and removed. Every storage call is in try/catch: with
 * storage unavailable the form still works, just without a draft.
 */

const PREFIX = "hd-step-draft:";
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const draftKey = (applicationId: string, stepId: string) => `${PREFIX}${applicationId}:${stepId}`;

type Stored = { savedAt: number; answers: Record<string, string> };

export function readDraft(applicationId: string, stepId: string): Record<string, string> {
  try {
    const key = draftKey(applicationId, stepId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    const fresh = parsed && typeof parsed.savedAt === "number" && Date.now() - parsed.savedAt <= DRAFT_MAX_AGE_MS;
    if (!fresh || !parsed?.answers || typeof parsed.answers !== "object") {
      window.localStorage.removeItem(key);
      return {};
    }
    return parsed.answers;
  } catch {
    return {};
  }
}

export function writeDraft(applicationId: string, stepId: string, answers: Record<string, string> | null): void {
  try {
    const key = draftKey(applicationId, stepId);
    if (answers) window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), answers } satisfies Stored));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable (private mode, full, blocked): no draft.
  }
}

/** Removes every questionnaire draft on this device (a shared computer must not keep another applicant's answers). */
export function clearAllDrafts(): void {
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage unavailable: nothing stored to clear.
  }
}
