// Epic 24: what Home, the menu and "My time off" show.
import { GET as menuCounts } from "@/app/api/menu-counts/route";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveProgress } from "@/data/access/getting-started";
import { setAfterResponseForTests } from "@/data/http/after-response";
import Home from "@/app/(staff)/(home)/page";
import MyTimeOffPage from "@/app/(staff)/time-off/page";
import { signIn } from "./helpers";
import { NOW, NOTE, ask, setUp, makePeople, avery, robin, html } from "./time-off-people";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

beforeEach(makePeople);
afterEach(() => setAfterResponseForTests(null));

describe("on the pages", () => {
  beforeEach(setUp);
  afterEach(() => void vi.useRealTimers());

  it("Home shows the request to the approver, the wait to the person, and the number is in the menu", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true });
    for (const who of [avery, robin]) await saveProgress(who, "card");
    await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    request.cookie = await signIn("avery@example.org");
    const home = await html(() => Home());
    expect(home).toContain("Robin Hale asks for July 12 to 16");
    expect(home).toContain(NOTE);
    expect(home).toContain("Nobody else is off");
    expect(home).toContain("All time off");
    expect(await (await menuCounts()).json()).toMatchObject({ home: 1 });
    request.cookie = await signIn("robin@example.org");
    const own = await html(() => Home());
    expect(own).toContain("You asked for July 12 to 16");
    expect(own).toContain("Waiting for Avery");
    expect(own).not.toContain(" asks for ");
    expect(own).not.toContain("All time off");
    expect(await (await menuCounts()).json()).not.toHaveProperty("home");
    expect(await html(() => MyTimeOffPage({ searchParams: Promise.resolve({}) }))).toContain("Mon, July 12 to Fri, July 16");
  });
});
