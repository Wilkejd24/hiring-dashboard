"use client";

import Link from "@/components/controls/link";
import { usePathname } from "next/navigation";

/**
 * The church website's banner: the photo, the logo (to the church's home page)
 * and one nav link. On the list it is tall and holds the page's title, one line and the way to the
 * positions, over a photo of people; on a role's pages it is a short bar, so the role's own title stays first.
 */
export function SiteHeader() {
  const hero = usePathname() === "/jobs";
  return (
    <header className="px-3 pt-3 min-[760px]:px-6 min-[760px]:pt-6">
      <div className={`on-dark relative isolate mx-auto flex max-w-[1216px] flex-col overflow-hidden bg-charcoal text-white ${hero ? "min-h-[560px] rounded-t-[18px] min-[760px]:min-h-[660px]" : "rounded-[18px]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
        <img
          src={hero ? "/careers/lobby.webp" : "/careers/banner.webp"}
          // The short bar is as wide as the screen and short, so a phone needs far fewer pixels. The tall hero photo is
          // cropped from a much wider one, which needs every pixel it has.
          {...(hero ? null : { srcSet: "/careers/banner-800.webp 800w, /careers/banner-1200.webp 1200w, /careers/banner.webp 1600w", sizes: "(min-width: 1264px) 1216px, 100vw" })}
          alt={hero ? "Two people laughing together in the church lobby" : ""}
          width={1600}
          height={hero ? 1066 : 1022}
          fetchPriority={hero ? "high" : "low"}
          // The short bar shows the brick below the sign, so no half-cut words sit behind the logo.
          className={`absolute inset-0 -z-20 size-full object-cover ${hero ? "object-[34%_0%] min-[760px]:object-[50%_12%]" : "object-bottom"}`}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-0 -z-10 ${hero ? "bg-[linear-gradient(180deg,rgba(43,33,28,0.72)_0%,rgba(43,33,28,0.3)_30%,rgba(43,33,28,0.94)_85%)]" : "bg-[rgba(20,14,10,0.68)]"}`}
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
          <div className="mt-auto px-5 pb-9 pt-56 min-[760px]:px-12 min-[760px]:pb-16">
            <h1 className="brand-headline church-hero-title">Join our team</h1>
            <p className="church-lead mt-5 max-w-[34em]">
              Your job here isn&apos;t to do all the ministry yourself. It&apos;s to equip ordinary people to do it right where God has placed them.
            </p>
            <a href="#open-positions" className="church-button mt-7">
              See open roles
            </a>
          </div>
        ) : null}
      </div>
    </header>
  );
}
