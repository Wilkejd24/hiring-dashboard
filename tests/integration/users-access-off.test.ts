// Story 26.1: since when someone's portal access is off, and who turned it off.

import { describe, expect, it } from "vitest";
import { accessOff, setUserActive } from "@/data/access/users";
import { isAccessRefused } from "@/data/access";
import { actorFor, addUser } from "./helpers";
import { setup, suiteHooks } from "./users-setup";

describe("since when access is off", () => {
  suiteHooks();

  it("names who turned it off, from the last time it was turned off", async () => {
    const { admin } = await setup();
    const robin = await addUser({ email: "robin@example.org", name: "Robin Example", appRole: "interviewer" });
    expect(await accessOff(admin, robin.id)).toBeNull();

    await setUserActive(admin, robin.id, false);
    const first = await accessOff(admin, robin.id);
    expect(first).toEqual({ at: expect.any(Date), by: expect.any(String) });

    await setUserActive(admin, robin.id, true);
    await setUserActive(admin, robin.id, false);
    const again = await accessOff(admin, robin.id);
    expect(again!.at.getTime()).toBeGreaterThan(first!.at.getTime());
  });

  it("is refused without user.manage", async () => {
    await setup();
    const sam = await addUser({ email: "sam@example.org", name: "Sam Sample", appRole: "hiring_manager" });
    const refused = await accessOff(actorFor(sam), sam.id).catch((e: unknown) => e);
    expect(isAccessRefused(refused)).toBe(true);
  });
});
