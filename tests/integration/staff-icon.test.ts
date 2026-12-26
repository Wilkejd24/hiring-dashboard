import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STAFF_APP_NAME, staffAppMetadata } from "@/components/icons/staff-icon";
import { CHURCH_MARK_PATH } from "@/components/icons/church-mark";
import { linkKind } from "@/components/files/file-opener";
import { sideOf } from "@/data/http/staff-host";

/** Width, height and color type from a PNG's header; color type 2 is RGB, with no transparency. */
function png(path: string) {
  const file = readFileSync(`public${path}`);
  return { size: `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, colorType: file[25] };
}

/** Story 19.20: the staff portal's own icon and name. */
describe("the staff portal's icon", () => {
  const manifest = JSON.parse(readFileSync("public/staff-app/manifest.webmanifest", "utf8"));

  it("has a manifest with its name and icons of the sizes it says", () => {
    expect(manifest).toMatchObject({ short_name: STAFF_APP_NAME, start_url: "/", scope: "/" });
    expect(STAFF_APP_NAME.length).toBeLessThanOrEqual(11);
    expect(manifest.icons.map((i: { sizes: string; purpose?: string }) => [i.sizes, i.purpose])).toEqual([["192x192", undefined], ["512x512", undefined], ["512x512", "maskable"]]);
    for (const icon of manifest.icons) expect(png(`/staff-app/${icon.src}`)).toEqual({ size: icon.sizes, colorType: 2 });
  });

  it("opens as its own app, where the emailed code signs in (story 19.21)", () => {
    expect(manifest.display).toBe("standalone");
    // The same app as before, so an icon added earlier stays the same one.
    expect(manifest.id).toBe("/");
    expect(staffAppMetadata.appleWebApp).toEqual({ capable: true, title: STAFF_APP_NAME, statusBarStyle: "default" });
  });

  it("every staff address that answers something other than a page is known as a file, or listed here as not one", () => {
    // These send the browser on to a page.
    const NOT_FILES = ["/interviews/confirm/[token]", "/interviews/decline/[token]", "/settings/calendar/callback"];
    const routes = ["app/(staff)", "app/files"]
      .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => `${dir}/${f}`))
      .filter((f) => /\/route\.tsx?$/.test(f) && /export (async function|function|const) GET\b/.test(readFileSync(f, "utf8")))
      .map((f) => f.replace(/^app/, "").replace("/(staff)", "").replace(/\/route\.tsx?$/, ""));
    expect(routes.length).toBeGreaterThan(8);
    const here = "https://staff.example.org";
    const unknown = routes.filter((r) => linkKind(here + r.replace(/\[[^\]]+\]/g, "x"), here, { download: false, target: "" }) !== "file");
    expect(unknown.sort()).toEqual(NOT_FILES);
  });

  it("in its own window, files and new-tab staff pages stay inside it; other sites are left to the phone", () => {
    const here = "https://staff.example.org";
    const kind = (path: string, target = "", download = false) => linkKind(new URL(path, here).href, here, { download, target });
    for (const file of ["/receipts/export?kind=pdf", "/receipts/finance/export?kind=xlsx", "/receipts/mileage/report?kind=pdf", "/receipts/files/1", "/receipts/finance/files/1", "/settings/onboarding/files/1", "/files/token", "/records/export/system"]) {
      expect(kind(file, "_blank"), file).toBe("file");
      expect(kind(file), file).toBe("file");
    }
    expect(kind("/anything", "", true)).toBe("file");
    expect(linkKind(`blob:${here}/1`, here, { download: true, target: "" })).toBe("file");
    expect(kind("/my-calendar", "_blank")).toBe("page");
    expect(kind("/receipts/finance")).toBeNull();
    for (const outside of ["https://jobs.example.org/jobs", "https://meet.example.com/abc", "tel:5550100", "mailto:a@example.org"]) expect(kind(outside, "_blank"), outside).toBeNull();
  });

  it("has a 180px iPhone icon with no transparency", () => {
    expect(png("/staff-app/apple-touch-icon.png")).toEqual({ size: "180x180", colorType: 2 });
  });

  it("shows the church's symbol unchanged, and needs no sign-in", () => {
    expect(readFileSync("public/staff-app/icon.svg", "utf8")).toContain(CHURCH_MARK_PATH);
    expect(sideOf("/staff-app/icon.svg")).toBe("either");
  });
});
