// Story 26.6: turning access off shows even when what the page reads beside it fails.

import { renderToReadableStream } from "react-dom/server.edge";
import { beforeEach, expect, it, vi } from "vitest";
import UserPage from "@/app/(staff)/settings/users/[id]/page";
import { addUser, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
const broken = () => {
  throw new Error("made to fail");
};
vi.mock("@/data/access/possessions", () => ({ listPossessions: async () => broken() }));
vi.mock("@/data/access/offboarding", () => ({ getPersonOffboarding: async () => broken() }));

beforeEach(resetDatabase);

it("keeps Turn off now when their things and their offboarding can't be read", async () => {
  await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
  const robin = await addUser({ email: "robin@example.org", name: "Robin Example", appRole: "staff" });
  request.cookie = await signIn("ada@example.org");
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const stream = await renderToReadableStream(await UserPage({ params: Promise.resolve({ id: robin.id }) }));
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll("<!-- -->", "");
  logged.mockRestore();
  expect(html).toContain("Turn off now");
  expect(html).toContain("Couldn’t load what Robin has. Reload the page.");
  expect(html).toContain("Couldn’t load their offboarding. Reload the page.");
});
