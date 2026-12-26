import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/(apply)/jobs/feed.xml/route";
import { listFeedJobs } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { CHURCH } from "@/data/core/church";
import { cdata, jobFeedXml, type FeedJob } from "@/data/hiring/job-feed";
import { actorFor, addUser, openRole, ownerDb, resetDatabase } from "./helpers";
import { sql } from "drizzle-orm";

/** The public job feed Indeed can read. */
const ORIGIN = "https://jobs.example.org";
const job: FeedJob = {
  id: "0190a000-0000-7000-8000-000000000001",
  title: "Youth & Family <Pastor> ]]> \u0001",
  publicDescription: "Lead **youth** ministry.\n\n<script>alert(1)</script>\n\nEnd ]]> here.",
  department: "Ministry",
  location: null,
  employmentType: "full_time",
  listingHook: null,
  cardPhoto: null,
  applyBy: "2027-02-08",
  payMin: 52000,
  payMax: 60000,
  payUnit: "year",
  updatedAt: new Date("2026-12-20T12:00:00Z"),
  openedAt: new Date("2026-12-01T15:30:00Z"),
};
const xml = (jobs: FeedJob[]) => jobFeedXml(jobs, CHURCH, ORIGIN, new Date("2026-12-22T12:00:00Z"));
const field = (doc: string, name: string) => new RegExp(`<${name}><!\\[CDATA\\[(.*?)\\]\\]></${name}>`, "s").exec(doc)?.[1];

/** The text a CDATA element holds, with split sections joined again. */
const unsplit = (s: string) => s.replaceAll("]]]]><![CDATA[>", "]]>");

describe("job feed: the XML", () => {
  it("is a valid document with no jobs", () => {
    const doc = xml([]);
    expect(doc).toMatch(/^<\?xml version="1.0" encoding="utf-8"\?>\n<source>\n/);
    expect(doc.trimEnd().endsWith("</source>")).toBe(true);
    expect(doc).not.toContain("<job>");
    expect(field(doc, "publisher")).toBe("Christ Community Church");
    expect(field(doc, "publisherurl")).toBe(`${ORIGIN}/jobs`);
    expect(field(doc, "lastBuildDate")).toBe("Tue, 22 Dec 2026 12:00:00 GMT");
  });

  it("carries one job's public fields in Indeed's formats, with no email address", () => {
    const doc = xml([job]);
    expect(field(doc, "date")).toBe("Tue, 01 Dec 2026 15:30:00 GMT");
    expect(field(doc, "referencenumber")).toBe(job.id);
    expect(field(doc, "url")).toBe(`${ORIGIN}/jobs/${job.id}?source=indeed`);
    expect(field(doc, "city")).toBe("Lemont");
    expect(field(doc, "state")).toBe("IL");
    expect(field(doc, "country")).toBe("US");
    expect(field(doc, "postalcode")).toBe("60439");
    expect(field(doc, "salary")).toBe("$52000 - $60000 per year");
    expect(field(doc, "jobtype")).toBe("fulltime");
    expect(field(doc, "expirationdate")).toBe("Mon, 08 Feb 2027");
    expect(field(doc, "description")).toContain("<strong>youth</strong>");
    expect(doc).not.toContain("<email>");
    expect(doc).not.toContain("@");
  });

  it("escapes special characters: a CDATA end stays inside, control characters go", () => {
    expect(cdata("a]]>b")).toBe("<![CDATA[a]]]]><![CDATA[>b]]>");
    const doc = xml([job]);
    const title = /<title>(.*?)<\/title>/s.exec(doc)![1]!;
    expect(unsplit(title.slice("<![CDATA[".length, -"]]>".length))).toBe("Youth & Family <Pastor> ]]> ");
    expect(doc).not.toContain("\u0001");
    // Outside CDATA sections there is only markup.
    expect(doc.replace(/<!\[CDATA\[.*?\]\]>/gs, "")).not.toMatch(/&|alert|<script|Pastor/);
    expect(field(doc, "description")).not.toContain("<script>");
  });

  it("leaves out what is not set, handles remote and another town, and skips a job with no description", () => {
    const bare = xml([{ ...job, employmentType: null, payMin: null, payMax: null, payUnit: null, applyBy: null }]);
    for (const name of ["salary", "jobtype", "expirationdate", "remotetype"]) expect(bare).not.toContain(`<${name}>`);
    const remote = xml([{ ...job, location: "Remote" }]);
    expect(field(remote, "city")).toBe("Remote");
    expect(field(remote, "state")).toBe("");
    expect(field(remote, "remotetype")).toBe("Fully remote");
    const away = xml([{ ...job, location: "Joliet, IL" }]);
    expect(field(away, "city")).toBe("Joliet");
    expect(away).not.toContain("<streetaddress>");
    expect(xml([{ ...job, publicDescription: "  " }])).not.toContain("<job>");
  });
});

describe("job feed: which roles", () => {
  beforeEach(resetDatabase);

  it("lists only what /jobs lists: not closed, on hold, past apply-by or offline roles", async () => {
    const hm = actorFor(await addUser({ email: "petra.manager@example.org", name: "Petra Manager" }));
    const make = async (title: string, takesApplications = true) => {
      const role = await openRole(hm, title);
      expect((await updateRolePublic(hm, role.id, { publicDescription: "Serve with us.", takesApplications })).ok).toBe(true);
      return role.id;
    };
    const listed = await make("Listed role");
    const closed = await make("Closed role");
    const held = await make("Held role");
    const past = await make("Past role");
    await make("Offline role", false);
    await ownerDb().execute(sql`update role set status = 'closed', attachment_count = 0 where id = ${closed}`);
    await ownerDb().execute(sql`update role set status = 'on_hold' where id = ${held}`);
    await ownerDb().execute(sql`update role set apply_by = '2000-01-01' where id = ${past}`);

    const jobs = await listFeedJobs();
    expect(jobs.map((j) => j.id)).toEqual([listed]);
    expect(jobs[0]!.openedAt).toBeInstanceOf(Date);

    const response = await GET();
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toContain("max-age=600");
    const body = await response.text();
    expect(body).toContain("Listed role");
    for (const title of ["Closed role", "Held role", "Past role", "Offline role", "Petra"]) expect(body).not.toContain(title);
  });
});
