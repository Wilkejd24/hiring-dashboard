"use client";

import Link from "@/components/controls/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** The form's first control a person can type into. */
export function firstField(target: HTMLElement): HTMLElement | null {
  return target.querySelector<HTMLElement>("input:not([type=hidden]):not([tabindex='-1']), textarea, select");
}

/** The apply page's address, keeping the posting's query (a `?source=` tag) so it still counts there. */
export function applyHref(roleId: string, search: string): string {
  return `/jobs/${roleId}/apply${search}`;
}

/**
 * E11-REQ-09, story 15.1: "Apply for this job" goes to the application's own
 * page. An old link to the form on this page (`#apply-form`) is sent there too.
 */
export function ApplyLink({
  roleId,
  className,
  id,
  preview = false,
  redirectOldLinks = false,
}: {
  roleId: string;
  className: string;
  id?: string;
  /** The staff preview: go to the inert form below, never to the public page. */
  preview?: boolean;
  /** Only one link on the page handles old `#apply-form` links. */
  redirectOldLinks?: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (preview) return;
    const query = window.location.search;
    if (redirectOldLinks && window.location.hash === "#apply-form") {
      router.replace(applyHref(roleId, query));
      return;
    }
    // Read after mount: the server renders the plain link, which works with no JavaScript.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearch(query);
  }, [roleId, router, preview, redirectOldLinks]);
  if (preview) {
    return (
      <a id={id} href="#preview-apply" className={className}>
        Apply for this job
      </a>
    );
  }
  return (
    <Link id={id} href={applyHref(roleId, search)} className={className}>
      Apply for this job
    </Link>
  );
}
