"use client";

import Link from "@/components/controls/link";
import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Link as LinkIcon, Megaphone, Share2 } from "@/components/icons/icons";
import { menu as menuLook, menuItem, secondaryButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";

/**
 * Story 11.1 (E11-REQ-04, D12): View posting and Copy link for an Open role that
 * takes applications online. The caller decides when to show it (`isListed`).
 * E12-REQ-14: Share, after Copy link.
 */
export function PostingActions({
  roleId,
  title,
  publicOrigin = "",
  canPostToBoards = false,
  asMenuItems = false,
}: {
  roleId: string;
  title: string;
  /** The jobs address, when staff have their own (story 19.13): the link that is copied, shared and opened. */
  publicOrigin?: string;
  canPostToBoards?: boolean;
  /** Below 760px the same actions are items of the role's ⋯ menu. */
  asMenuItems?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (fallback !== null) field.current?.select();
  }, [fallback]);

  async function copy() {
    const url = `${publicOrigin || window.location.origin}/jobs/${roleId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setFallback(url);
      return;
    }
    setCopied(true);
    announceSaved("Link copied");
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 4000);
  }

  const fallbackDialog = (
    <Dialog open={fallback !== null} onClose={() => setFallback(null)} title="Copy this link" testId="copy-link-dialog">
      <input
        ref={field}
        readOnly
        value={fallback ?? ""}
        aria-label="Link to the posting"
        onFocus={(e) => e.currentTarget.select()}
        className="block min-h-9 w-full rounded-(--radius) border border-border bg-surface px-3 text-sm text-text max-[759px]:min-h-11 max-[759px]:text-base"
      />
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={() => setFallback(null)} className={secondaryButton}>
          Close
        </button>
      </div>
    </Dialog>
  );

  if (asMenuItems) {
    return (
      <>
        {canPostToBoards ? (
          <Link href={`/roles/${roleId}/boards`} role="menuitem" className={menuItem}>
            Post to job boards
          </Link>
        ) : null}
        <a href={`${publicOrigin}/jobs/${roleId}`} target="_blank" rel="noopener" role="menuitem" className={menuItem}>
          View posting<span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button type="button" role="menuitem" className={menuItem} onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </button>
        <ShareMenu roleId={roleId} title={title} publicOrigin={publicOrigin} asMenuItem />
        {fallbackDialog}
      </>
    );
  }

  return (
    <>
      {/* E13-REQ-31: Post to job boards, first, for `role.manage` only. Below 760px it is in the ⋯ menu's links. */}
      {canPostToBoards ? (
        <Link href={`/roles/${roleId}/boards`} className={secondaryButton} data-testid="post-to-boards">
          <Megaphone size={16} />
          Post to job boards
        </Link>
      ) : null}
      <a href={`${publicOrigin}/jobs/${roleId}`} target="_blank" rel="noopener" className={secondaryButton} data-testid="view-posting">
        <ExternalLink size={16} />
        <span>
          View posting<span className="sr-only"> (opens in a new tab)</span>
        </span>
      </a>
      <button type="button" onClick={copy} className={secondaryButton} data-testid="copy-posting-link">
        {copied ? <Check size={16} /> : <LinkIcon size={16} />}
        {copied ? "Copied" : "Copy link"}
      </button>
      <ShareMenu roleId={roleId} title={title} publicOrigin={publicOrigin} />
      {fallbackDialog}
    </>
  );
}

const SITE = "Christ Community Church";

/** True on a phone or tablet that can hand the link to any app (touch first, with the Web Share API). */
function canShareNatively(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
}

/**
 * E12-REQ-14: Share for a listed role. On a touch device with `navigator.share`
 * it opens the phone's own share sheet; elsewhere a menu offers LinkedIn,
 * Facebook, X and Email. Plain URLs only: no tracking parameters, no scripts.
 */
function ShareMenu({ roleId, title, publicOrigin, asMenuItem = false }: { roleId: string; title: string; publicOrigin: string; asMenuItem?: boolean }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || asMenuItem) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open, asMenuItem]);

  async function onClick() {
    const link = `${publicOrigin || window.location.origin}/jobs/${roleId}`;
    if (canShareNatively()) {
      try {
        await navigator.share({ title: `${title} · ${SITE}`, url: link });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return; // cancelled: nothing to do
        // Refused for another reason: fall through to the menu.
      }
    }
    setUrl(link);
    setOpen((v) => !v);
  }

  function closeAndFocus() {
    setOpen(false);
    button.current?.focus();
  }

  const enc = encodeURIComponent;
  const targets = [
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}` },
    { id: "x", label: "X", href: `https://x.com/intent/post?url=${enc(url)}&text=${enc(`${title} at ${SITE}`)}` },
  ];
  const itemClass = `${menuItem} focus:bg-surface-subtle`;

  if (asMenuItem) {
    return (
      <div ref={wrapper}>
        <button ref={button} type="button" role="menuitem" aria-expanded={open} className={itemClass} onClick={() => void onClick()}>
          Share this job
        </button>
        {open ? (
          <div role="group" aria-label="Share this job" className="pl-3">
            {targets.map((t) => (
              <a key={t.id} role="menuitem" href={t.href} target="_blank" rel="noopener noreferrer" className={itemClass}>
                {t.label}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ))}
            <a role="menuitem" href={`mailto:?subject=${enc(`${title} at ${SITE}`)}&body=${enc(url)}`} className={itemClass}>
              Email
            </a>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        className={secondaryButton}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="share-posting"
        onClick={() => void onClick()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open && !canShareNatively()) {
            e.preventDefault();
            setUrl(`${publicOrigin || window.location.origin}/jobs/${roleId}`);
            setOpen(true);
          }
        }}
      >
        <Share2 size={16} />
        Share
      </button>
      {open ? (
        <div
          ref={menu}
          role="menu"
          aria-label="Share this job"
          data-testid="share-menu"
          className={`absolute top-11 left-0 z-30 w-56 max-[759px]:fixed max-[759px]:inset-x-4 max-[759px]:top-auto max-[759px]:mt-1 max-[759px]:w-auto ${menuLook}`}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              button.current?.focus();
              setOpen(false);
              return;
            }
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]"));
            const i = all.indexOf(document.activeElement as HTMLElement);
            if (e.key === "Home") {
              e.preventDefault();
              all[0]?.focus();
            } else if (e.key === "End") {
              e.preventDefault();
              all[all.length - 1]?.focus();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              all[(i + 1) % all.length]?.focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              all[(i - 1 + all.length) % all.length]?.focus();
            }
          }}
        >
          {targets.map((t) => (
            <a key={t.id} role="menuitem" href={t.href} target="_blank" rel="noopener noreferrer" className={itemClass} data-testid={`share-${t.id}`} onClick={() => closeAndFocus()}>
              {t.label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ))}
          <hr className="my-1 border-divider" role="separator" />
          <a
            role="menuitem"
            href={`mailto:?subject=${enc(`${title} at ${SITE}`)}&body=${enc(url)}`}
            className={itemClass}
            data-testid="share-email"
            onClick={() => closeAndFocus()}
          >
            Email
          </a>
        </div>
      ) : null}
    </div>
  );
}
