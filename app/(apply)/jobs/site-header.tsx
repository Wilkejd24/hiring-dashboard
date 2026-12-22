"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";

/**
 * The church website's banner: the photo, the logo (to the church's home page)
 * and one nav link. On the list it is tall and holds the page's title; on a
 * role's pages it is a short bar, so the role's own title stays first.
 */
export function SiteHeader() {
  const hero = usePathname() === "/jobs";
  return (
    <header className="px-3 pt-3 min-[760px]:px-6 min-[760px]:pt-6">
      <div className={`on-dark relative isolate mx-auto flex max-w-[1216px] flex-col overflow-hidden rounded-[18px] bg-charcoal text-white ${hero ? "min-h-[240px] min-[760px]:min-h-[440px]" : ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
        <img
          src="/careers/banner.webp"
          alt={hero ? "A white tiled wall with a framed sign that reads “We like you too :)”" : ""}
          width={1600}
          height={1022}
          fetchPriority={hero ? "high" : "low"}
          // The short bar shows the brick below the sign, so no half-cut words sit behind the logo.
          className={`absolute inset-0 -z-20 size-full object-cover ${hero ? "" : "object-bottom"}`}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-0 -z-10 ${hero ? "bg-[linear-gradient(180deg,rgba(20,14,10,0.6)_0%,rgba(20,14,10,0.2)_40%,rgba(20,14,10,0.78)_100%)]" : "bg-[rgba(20,14,10,0.68)]"}`}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 min-[760px]:px-8 min-[760px]:py-4">
          <a href="https://www.ccconbell.com" className="inline-flex min-h-11 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- the church's logo, a static file */}
            <img src="/careers/logo.webp" alt="Christ Community Church" width={480} height={142} className="h-auto w-[112px] min-[375px]:w-[132px] min-[760px]:w-[196px]" />
          </a>
          <nav aria-label="Careers">
            <Link href="/jobs" className="inline-flex min-h-11 items-center text-base font-semibold text-white no-underline hover:underline hover:underline-offset-4">
              Open positions
            </Link>
          </nav>
        </div>
        {hero ? (
          <h1 className="brand-headline church-hero-title mt-auto px-4 pb-5 min-[760px]:px-8 min-[760px]:pb-10">Join our team</h1>
        ) : null}
      </div>
    </header>
  );
}
