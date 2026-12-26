import { describe, expect, it } from "vitest";
import { SAVE_FAILURE_MESSAGES, saveFailure, saveFailureKind } from "@/components/unsaved-work/save-failure";

/**
 * Save resilience: a failed save from the browser says what happened. A page
 * from before a deploy (stale Server Action, missing chunk) is "updated", a
 * request with no answer is "network", anything else is "unknown".
 */

/** What Next 16 throws on `x-nextjs-action-not-found: 1` (client/components/unrecognized-action-error). */
class UnrecognizedActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnrecognizedActionError";
  }
}

describe("saveFailureKind", () => {
  it("calls a stale Server Action an app update", () => {
    const error = new UnrecognizedActionError(
      'Server Action "40057ec2cff061337066c6855568916cee561139d0" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
    );
    expect(saveFailureKind(error, true)).toBe("updated");
    // Even offline: the server answered, so it is the update, not the connection.
    expect(saveFailureKind(error, false)).toBe("updated");
    // The message alone (an error rebuilt across a boundary) still counts.
    expect(saveFailureKind(new Error('Server Action "abc" was not found on the server.'), true)).toBe("updated");
  });

  it("calls missing code chunks an app update", () => {
    const chunk = new Error("Loading chunk 123 failed.");
    chunk.name = "ChunkLoadError";
    expect(saveFailureKind(chunk, true)).toBe("updated");
    expect(saveFailureKind(new TypeError("Failed to fetch dynamically imported module: https://x/_next/static/chunks/a.js"), true)).toBe("updated");
    expect(saveFailureKind(new TypeError("Importing a module script failed."), true)).toBe("updated");
  });

  it("calls a request with no answer a network failure", () => {
    expect(saveFailureKind(new TypeError("Failed to fetch"), true)).toBe("network"); // Chrome
    expect(saveFailureKind(new TypeError("NetworkError when attempting to fetch resource."), true)).toBe("network"); // Firefox
    expect(saveFailureKind(new TypeError("Load failed"), true)).toBe("network"); // Safari
    expect(saveFailureKind(new Error("anything"), false)).toBe("network"); // the browser says it is offline
  });

  it("calls anything else unknown", () => {
    expect(saveFailureKind(new Error("An unexpected response was received from the server."), true)).toBe("unknown");
    expect(saveFailureKind(new TypeError("Cannot read properties of undefined (reading 'ok')"), true)).toBe("unknown");
    expect(saveFailureKind(undefined, true)).toBe("unknown");
    expect(saveFailureKind("boom", true)).toBe("unknown");
    expect(saveFailureKind({ name: 5 }, true)).toBe("unknown");
  });
});

describe("saveFailure", () => {
  it("gives the honest message for each kind", () => {
    expect(saveFailure(new UnrecognizedActionError("x"), true)).toEqual({
      kind: "updated",
      message: "The app was just updated. Your changes are kept — reload to save them.",
    });
    expect(saveFailure(new TypeError("Failed to fetch"), true).message).toMatch(/^Couldn't save\. Check your connection/);
    // Only a real network failure blames the connection.
    expect(SAVE_FAILURE_MESSAGES.updated).not.toMatch(/connection/i);
    expect(SAVE_FAILURE_MESSAGES.unknown).not.toMatch(/connection/i);
  });
});

describe("saveFailureKind offline", () => {
  it("calls a chunk that failed to load while offline a network failure, not an update", () => {
    const chunk = new Error("Loading chunk 123 failed.");
    chunk.name = "ChunkLoadError";
    expect(saveFailureKind(chunk, false)).toBe("network");
    expect(saveFailureKind(new TypeError("Failed to fetch dynamically imported module: x"), false)).toBe("network");
  });
});
