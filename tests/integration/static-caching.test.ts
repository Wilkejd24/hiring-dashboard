import { readdir, readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { missingIcon } from "@/data/http/missing-icon";

/** Speed: built files are kept by the browser for good; nothing the Worker serves is given long caching here. */
describe("public/_headers", () => {
  const rules = async () => {
    const found = new Map<string, string[]>();
    let path = "";
    for (const line of (await readFile("public/_headers", "utf8")).split("\n")) {
      if (!line.trim() || line.startsWith("#")) continue;
      if (line.startsWith("/")) found.set((path = line.trim()), []);
      else found.get(path)!.push(line.trim());
    }
    return found;
  };

  it("caches the hashed build files for a year and the images for a day, and nothing else", async () => {
    const cached = [...(await rules())].flatMap(([path, headers]) => headers.filter((h) => h.startsWith("Cache-Control:")).map((h) => [path, h]));
    expect(cached.sort()).toEqual([
      ["/_next/static/*", "Cache-Control: public, max-age=31536000, immutable"],
      ["/apple-touch-icon.png", "Cache-Control: public, max-age=86400"],
      ["/careers/*", "Cache-Control: public, max-age=86400"],
      ["/church-logo.png", "Cache-Control: public, max-age=86400"],
      ["/favicon.ico", "Cache-Control: public, max-age=86400"],
      ["/icon.svg", "Cache-Control: public, max-age=86400"],
      ["/staff-app/*", "Cache-Control: public, max-age=86400"],
    ]);
  });
});

describe("icon requests", () => {
  const get = (path: string, method = "GET") => missingIcon(new Request(`https://hiring.example.org${path}`, { method }));

  it("answers the icons browsers ask for, without the app", () => {
    for (const path of ["/favicon.ico", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png", "/apple-touch-icon-120x120.png", "/apple-touch-icon-120x120-precomposed.png"]) {
      const response = get(path);
      expect(response?.status, path).toBe(404);
      expect(response?.headers.get("cache-control")).toBe("public, max-age=86400");
    }
  });

  it("leaves every other request to the app", () => {
    for (const path of ["/", "/roles", "/church-logo.png", "/files/favicon.ico", "/favicon.ico.map", "/apple-touch-icon.png/x"]) {
      expect(get(path), path).toBeNull();
    }
    expect(get("/favicon.ico", "POST")).toBeNull();
  });
});

describe("links", () => {
  it("every link in app/ and components/ prefetches on intent only (components/controls/link.tsx)", async () => {
    const offenders: string[] = [];
    for (const dir of ["app", "components"]) {
      for (const file of await readdir(dir, { recursive: true })) {
        const at = `${dir}/${file}`;
        if (!at.endsWith(".tsx") || at === "components/controls/link.tsx") continue;
        if (/from "next\/link"/.test(await readFile(at, "utf8"))) offenders.push(at);
      }
    }
    expect(offenders).toEqual([]);
  });
});
