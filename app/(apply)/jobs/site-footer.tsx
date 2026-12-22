import Link from "next/link";
import type { ReactNode } from "react";
import { Clock, Mail, MapPin, Phone } from "@/app/ui/icons";

const CHURCH_SITE = "https://www.ccconbell.com";
const MEDIA = "https://media.thechurchcoassets.com/accounts/3904";

const SOCIAL = [
  { label: "Facebook", href: "https://www.facebook.com/CCConBell" },
  { label: "YouTube", href: "https://www.youtube.com/@ChristCommunityofLemont" },
];

/** The church website's footer links. */
const LINKS = [
  { label: "My Church", href: "https://ccconbell.churchcenter.com/me" },
  { label: "Leadership", href: `${CHURCH_SITE}/team` },
  { label: "Privacy Policy", href: `${MEDIA}/4bac3d67-fa3d-4822-9442-65639cd6171d-/CCC%20Website%20Privacy%20Policy.docx.pdf` },
  { label: "Media Policy", href: `${MEDIA}/d0f8dc50-bff3-424f-acef-18867fbc2174-/CCC%20Media%20Policy.pdf` },
  { label: "Alpha in Lemont", href: `${CHURCH_SITE}/grow` },
];

const link = "inline-flex min-h-11 min-w-11 items-center justify-center text-[#F7F2EB] no-underline hover:underline hover:underline-offset-4";

function Contact({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span className="mb-1">{icon}</span>
      <h2 className="text-[1.75rem] leading-tight min-[760px]:text-[2.25rem]">{title}</h2>
      {children}
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="px-3 pb-3 min-[760px]:px-6 min-[760px]:pb-6">
      <div className="on-dark mx-auto flex max-w-[1216px] flex-col items-center gap-8 rounded-[18px] bg-[#5F483D] px-4 py-10 text-base text-[#F7F2EB] min-[760px]:py-14">
        <div className="grid w-full gap-8 min-[560px]:grid-cols-2 min-[900px]:grid-cols-4">
          <Contact icon={<Mail size={20} />} title="Email">
            <a href="mailto:office@ccconbell.com" className={link}>
              office@ccconbell.com
            </a>
          </Contact>
          <Contact icon={<Phone size={20} />} title="Phone">
            <a href="tel:+16302577770" className={link}>
              (630) 257-7770
            </a>
          </Contact>
          <Contact icon={<Clock size={20} />} title="Office Hours">
            <p className="flex min-h-11 items-center">Mon to Thur 9a-4p</p>
          </Contact>
          <Contact icon={<MapPin size={20} />} title="Address">
            <a href="https://maps.app.goo.gl/sx24ocBMKDSwCJhu6" className={link}>
              13400 Bell Road, Lemont, IL 60439
            </a>
          </Contact>
        </div>
        <ul className="m-0 flex list-none flex-wrap justify-center gap-x-6 p-0">
          {SOCIAL.map((item) => (
            <li key={item.href}>
              <a href={item.href} className={`${link} font-semibold`}>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
        <ul className="m-0 flex list-none flex-wrap justify-center gap-x-6 p-0">
          {LINKS.map((item) => (
            <li key={item.label}>
              <a href={item.href} className={link}>
                {item.label}
              </a>
            </li>
          ))}
          <li>
            <Link href="/jobs" className={link}>
              Careers
            </Link>
          </li>
        </ul>
        <p className="text-sm text-[#E8E6DC]">© {new Date().getFullYear()} Christ Community Church</p>
      </div>
    </footer>
  );
}
