import { describe, expect, it } from "vitest";
import { isKeyUsable, open, seal } from "@/data/platform/secret-box";

const KEY = Buffer.alloc(32, 7).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 9).toString("base64");
const ID = "0193a000-0000-7000-8000-000000000001";
const TOKEN = "1//refresh-token-example-0123456789";

describe("secret box (story 14.1, D14-4)", () => {
  it("round-trips, and the sealed bytes hold neither the token nor a readable fragment of it", async () => {
    const sealed = await seal(TOKEN, KEY, ID);
    expect(await open(sealed, KEY, ID)).toBe(TOKEN);
    expect(Buffer.from(sealed).toString("latin1")).not.toContain("refresh-token");
    expect(sealed.byteLength).toBe(12 + TOKEN.length + 16);
  });

  it("seals one token twice into different bytes (a fresh IV each time)", async () => {
    const one = await seal(TOKEN, KEY, ID);
    const two = await seal(TOKEN, KEY, ID);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(false);
  });

  it("opens to null for a wrong key, another row's id, a changed byte, and a short blob", async () => {
    const sealed = await seal(TOKEN, KEY, ID);
    expect(await open(sealed, OTHER_KEY, ID)).toBeNull();
    expect(await open(sealed, KEY, "0193a000-0000-7000-8000-000000000002")).toBeNull();
    const changed = Uint8Array.from(sealed);
    changed[changed.length - 1] ^= 1;
    expect(await open(changed, KEY, ID)).toBeNull();
    expect(await open(sealed.slice(0, 20), KEY, ID)).toBeNull();
  });

  it("throws the key message, and no value, for a key that is not exactly 32 bytes", async () => {
    const short = Buffer.alloc(16, 1).toString("base64");
    for (const key of [short, "", undefined, "not base64 !!", Buffer.alloc(33, 1).toString("base64")]) {
      await expect(seal(TOKEN, key, ID)).rejects.toThrow("GOOGLE_TOKEN_KEY is not set (32 bytes, base64).");
      await expect(open(new Uint8Array(40), key, ID)).rejects.toThrow("GOOGLE_TOKEN_KEY is not set (32 bytes, base64).");
      expect(isKeyUsable(key)).toBe(false);
    }
    expect(isKeyUsable(KEY)).toBe(true);
  });
});
