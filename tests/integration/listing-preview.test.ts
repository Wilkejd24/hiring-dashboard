import { beforeEach, describe, expect, it } from "vitest";
import { GET as jobImage } from "@/app/(apply)/jobs/[roleId]/opengraph-image/route";
import { generateMetadata as jobMetadata } from "@/app/(apply)/jobs/[roleId]/page";
import { generateMetadata as listMetadata } from "@/app/(apply)/jobs/page";
import { GET as ListImage } from "@/app/(apply)/jobs/opengraph-image/route";
import robots from "@/app/robots";
import nextConfig, { securityHeaders } from "@/next.config";
import { getRolePreview, updateRolePublic } from "@/src/access/roles";
import { getJob } from "@/src/access/public";
import { setHumanCheckForTests } from "@/src/platform/captcha";
import { application } from "@/src/hiring/schema";
import { getDb } from "@/src/platform/db";
import { actorFor, addUser, auditEvents, openRole, resetDatabase } from "./helpers";
import { createRole } from "@/src/access/roles";

const SECRET_TITLE = "Quillfeather Secret Director";
const DESCRIPTION = "## Duties\n\nLead **Sunday** worship at [our campus](https://example.org). " + "More words here. ".repeat(30);

async function pngSize(response: Response) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  expect([...bytes.slice(1, 4)]).toEqual([80, 78, 71]);
  return { bytes, width: view.getUint32(16), height: view.getUint32(20) };
}

describe("E12-REQ-09 robots.txt", () => {
  it("blocks everything for everyone, and allows /jobs only for the link-preview bots", () => {
    const rules = robots().rules as { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] }[];
    expect(rules[0]).toEqual({ userAgent: "*", disallow: "/" });
    const bots = rules[1]!;
    expect(bots.allow).toBe("/jobs");
    expect(bots.disallow).toBe("/");
    expect(bots.userAgent).toEqual([
      "facebookexternalhit",
      "Facebot",
      "WhatsApp",
      "LinkedInBot",
      "Twitterbot",
      "Slackbot-LinkExpanding",
      "Discordbot",
      "TelegramBot",
      "SkypeUriPreview",
      "MicrosoftPreview",
      "Google-PageRenderer",
    ]);
    const all = rules.flatMap((r) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]));
    for (const search of ["Googlebot", "Bingbot", "Applebot", "DuckDuckBot", "*"]) {
      const allowed = rules.filter((r) => (Array.isArray(r.userAgent) ? r.userAgent : [r.userAgent]).includes(search) && r.allow);
      expect(allowed).toEqual([]);
    }
    expect(all).not.toContain("Googlebot");
  });

  it("keeps the noindex header on every page (INV-3)", async () => {
    expect(securityHeaders).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
    const rules = await nextConfig.headers!();
    expect(rules.find((r) => r.source === "/:path*")?.headers).toContainEqual({ key: "X-Robots-Tag", value: "noindex, nofollow" });
  });
});

describe("E12-REQ-06..08 preview read, metadata and share images", () => {
  beforeEach(async () => {
    await resetDatabase();
    setHumanCheckForTests(async () => "skipped");
    process.env.BETTER_AUTH_URL = "https://hiring.example.org";
  });

  async function setup() {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const listed = await openRole(hm, "Worship Director");
    await updateRolePublic(hm, listed.id, { publicDescription: DESCRIPTION, takesApplications: true, department: "Worship and Arts", location: "Main campus", employmentType: "full_time" });
    const created = await createRole(hm, { title: SECRET_TITLE, ministerial: false, worksWithMinors: false });
    if (!created.ok) throw new Error("create failed");
    await updateRolePublic(hm, created.data.id, { publicDescription: "Secret draft text", takesApplications: true });
    return { hm, listed: listed.id, draft: created.data.id };
  }

  it("lets staff read a Draft role in the public shape, and records the view", async () => {
    const { hm, draft } = await setup();
    expect(await getJob(draft)).toBeNull();
    const preview = await getRolePreview(hm, draft);
    expect(preview).toMatchObject({ id: draft, title: SECRET_TITLE, status: "draft", publicDescription: "Secret draft text" });
    expect(preview).toHaveProperty("steps");
    expect(preview).toHaveProperty("formQuestions");
    const viewed = (await auditEvents()).filter((e) => e.action === "role.viewed").at(-1)!;
    expect(viewed.details).toMatchObject({ status: "draft", preview: true });
    expect(JSON.stringify(viewed.details)).not.toContain(SECRET_TITLE);
    expect(await getRolePreview(hm, "00000000-0000-7000-8000-000000000000")).toBeNull();
  });

  it("refuses signed-out and inactive users", async () => {
    const { draft } = await setup();
    await expect(getRolePreview(null, draft)).rejects.toThrow();
    const gone = actorFor(await addUser({ email: "gone.user@example.org", active: false }));
    await expect(getRolePreview(gone, draft)).rejects.toThrow();
  });

  it("writes no application or intake record", async () => {
    const { hm, draft } = await setup();
    await getRolePreview(hm, draft);
    expect(await getDb().select().from(application)).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action.startsWith("intake"))).toEqual([]);
  });

  it("sets the title, description and link card for a listed job, with no Markdown in the description", async () => {
    const { listed } = await setup();
    const meta = await jobMetadata({ params: Promise.resolve({ roleId: listed }) });
    expect(meta.title).toBe("Worship Director · Christ Community Church");
    const description = meta.description!;
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).not.toMatch(/[*#[\]]/);
    expect(description.startsWith("Duties Lead Sunday worship at our campus.")).toBe(true);
    expect(meta.openGraph).toMatchObject({ type: "website", siteName: "Christ Community Church", url: `/jobs/${listed}`, title: meta.title, description });
    expect(meta.openGraph).toMatchObject({ images: [{ url: `/jobs/${listed}/opengraph-image`, width: 1200, height: 630, alt: "Worship Director at Christ Community Church" }] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
    expect(String(meta.metadataBase)).toBe("https://hiring.example.org/");
  });

  it("keeps a Draft's title and text out of the metadata and uses the list image", async () => {
    const { draft } = await setup();
    const meta = await jobMetadata({ params: Promise.resolve({ roleId: draft }) });
    expect(meta.title).toBe("Job · Christ Community Church");
    expect(JSON.stringify(meta)).not.toContain("Quillfeather");
    expect(JSON.stringify(meta)).not.toContain("Secret draft");
    expect(JSON.stringify(meta)).toContain("/jobs/opengraph-image");
  });

  it("sets the list page title, description and card", async () => {
    const meta = await listMetadata();
    expect(meta.title).toBe("Careers · Christ Community Church");
    expect(meta.description).toBe("Open positions at Christ Community Church.");
    expect(meta.openGraph).toMatchObject({ type: "website", siteName: "Christ Community Church", url: "/jobs" });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("draws 1200x630 PNGs, the list image for an unknown or draft role, cached for ten minutes", async () => {
    const { listed, draft } = await setup();
    const job = await jobImage(new Request("http://x/"), { params: Promise.resolve({ roleId: listed }) });
    expect(job.headers.get("cache-control")).toContain("max-age=600");
    const jobPng = await pngSize(job);
    expect(jobPng).toMatchObject({ width: 1200, height: 630 });

    const list = await pngSize(await ListImage());
    const forDraft = await pngSize(await jobImage(new Request("http://x/"), { params: Promise.resolve({ roleId: draft }) }));
    const forUnknown = await pngSize(await jobImage(new Request("http://x/"), { params: Promise.resolve({ roleId: "nope" }) }));
    expect(Buffer.from(forDraft.bytes).equals(Buffer.from(list.bytes))).toBe(true);
    expect(Buffer.from(forUnknown.bytes).equals(Buffer.from(list.bytes))).toBe(true);
    expect(Buffer.from(jobPng.bytes).equals(Buffer.from(list.bytes))).toBe(false);
  });

  it("draws titles with emoji and non-Latin letters without fetching anything", async () => {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const role = await openRole(hm, "Pastor 🙏 Łódź пастор");
    await updateRolePublic(hm, role.id, { publicDescription: "![](https://example.org/x.png)", takesApplications: true });
    const response = await jobImage(new Request("http://x/"), { params: Promise.resolve({ roleId: role.id }) });
    expect((await pngSize(response)).width).toBe(1200);
    const meta = await jobMetadata({ params: Promise.resolve({ roleId: role.id }) });
    expect(meta.description).toBe("Open position at Christ Community Church.");
  });

  it("long titles still draw", async () => {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const role = await openRole(hm, "Associate Pastor of Family Ministries, Student Discipleship and Community Outreach Coordination Team Lead");
    await updateRolePublic(hm, role.id, { publicDescription: "x", takesApplications: true });
    expect((await pngSize(await jobImage(new Request("http://x/"), { params: Promise.resolve({ roleId: role.id }) }))).width).toBe(1200);
  });
});
