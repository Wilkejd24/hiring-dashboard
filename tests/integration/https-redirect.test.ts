import { describe, expect, it } from "vitest";
import { httpsRedirect } from "@/data/http/https-redirect";

describe("httpsRedirect (INV-10)", () => {
  it("redirects plain HTTP to the same URL over HTTPS", () => {
    const res = httpsRedirect(new Request("http://preview.example.workers.dev/sign-in?error=x"));
    expect(res?.status).toBe(308);
    expect(res?.headers.get("location")).toBe("https://preview.example.workers.dev/sign-in?error=x");
  });

  it("leaves HTTPS requests to the app", () => {
    expect(httpsRedirect(new Request("https://preview.example.workers.dev/"))).toBeNull();
  });

  it("leaves local development hosts alone", () => {
    expect(httpsRedirect(new Request("http://localhost:3000/"))).toBeNull();
    expect(httpsRedirect(new Request("http://127.0.0.1:8787/"))).toBeNull();
  });
});
