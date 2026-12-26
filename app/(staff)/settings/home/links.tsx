"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import { ChevronDown, ChevronUp } from "@/components/icons/icons";
import { PortalGlyph } from "@/components/icons/portal-icon";
import { iconButton, inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import {
  PORTAL_ICON_LABELS,
  PORTAL_LINE_MAX,
  PORTAL_NAME_MAX,
  PORTAL_PLACE_LABELS,
  PORTAL_URL_MAX,
  portalIcons,
  portalPlaces,
  type PortalIcon,
  type PortalLinkItem,
  type PortalPlace,
} from "@/data/core/portal-model";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { deletePortalLinkAction, movePortalLinkAction, savePortalLinkAction } from "./actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type Editing = { link: PortalLinkItem | null; place: PortalPlace };

export function Links({ links }: { links: PortalLinkItem[] }) {
  const [open, setOpen] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(call: () => Promise<{ ok: true } | { ok: false; error: { message: string } }>, done: string) {
    setError(null);
    startTransition(async () => {
      const result = await call().catch(() => null);
      if (result?.ok) announceSaved(done);
      else setError(result ? result.error.message : COULD_NOT_SAVE);
    });
  }

  return (
    <>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {portalPlaces.map((place) => {
        const here = links.filter((l) => l.place === place);
        return (
          <Card
            key={place}
            data-testid={`portal-links-${place}`}
            title={PORTAL_PLACE_LABELS[place]}
            actions={
              <button type="button" className={secondaryButton} onClick={() => setOpen({ link: null, place })}>
                Add link<span className="sr-only"> to {PORTAL_PLACE_LABELS[place]}</span>
              </button>
            }
          >
            {here.length === 0 ? (
              <p className="m-0 text-sm text-text-muted">No links here yet, so Home leaves this out.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {here.map((l, i) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-divider py-3 first:border-t-0" data-testid="portal-link-row">
                    <div className="flex min-w-0 flex-1 items-start gap-3 max-[759px]:basis-full">
                      <span className="mt-0.5 shrink-0 text-text-muted">
                        <PortalGlyph icon={l.icon} size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="m-0 break-words font-semibold">{l.name}</p>
                        <p className="m-0 break-all text-sm text-text-muted">{l.url}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className={iconButton()} disabled={pending || i === 0} aria-label={`Move ${l.name} up`} onClick={() => change(() => movePortalLinkAction(l.id, "up"), "Order saved")}>
                        <ChevronUp size={16} />
                      </button>
                      <button type="button" className={iconButton()} disabled={pending || i === here.length - 1} aria-label={`Move ${l.name} down`} onClick={() => change(() => movePortalLinkAction(l.id, "down"), "Order saved")}>
                        <ChevronDown size={16} />
                      </button>
                      <button type="button" className={secondaryButton} onClick={() => setOpen({ link: l, place })}>
                        Edit<span className="sr-only"> {l.name}</span>
                      </button>
                      <button
                        type="button"
                        className={textButton}
                        disabled={pending}
                        onClick={() => {
                          if (window.confirm(`Remove "${l.name}" from Home?`)) change(() => deletePortalLinkAction(l.id), "Link removed");
                        }}
                      >
                        Remove<span className="sr-only"> {l.name}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
      <Dialog open={open !== null} onClose={() => setOpen(null)} title={open?.link ? "Edit link" : "Add link"} testId="portal-link-dialog">
        {open ? <LinkForm key={open.link?.id ?? open.place} editing={open} onClose={() => setOpen(null)} /> : null}
      </Dialog>
    </>
  );
}

function LinkForm({ editing: { link, place: startPlace }, onClose }: { editing: Editing; onClose: () => void }) {
  const [place, setPlace] = useState<PortalPlace>(startPlace);
  const [name, setName] = useState(link?.name ?? "");
  const [line, setLine] = useState(link?.line ?? "");
  const [url, setUrl] = useState(link?.url ?? "");
  const [icon, setIcon] = useState<PortalIcon>(link?.icon ?? "link");
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ place, name, line, url, icon }) && !pending, link ? "Discard your changes to this link?" : "Discard this unsaved link?");
  const label = "mb-1 block text-sm font-semibold";
  const described = (key: string, hint?: string) => ({
    "aria-invalid": fields[key] ? true : undefined,
    "aria-describedby": [hint, fields[key] ? `link-${key}-error` : null].filter(Boolean).join(" ") || undefined,
  });

  return (
    <form
      className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto p-1"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await savePortalLinkAction(link?.id ?? null, { place, name, line, url, icon }).catch(() => null);
          if (result?.ok) {
            announceSaved("Link saved");
            onClose();
          } else setError({ message: result?.error.message ?? COULD_NOT_SAVE, fields: result?.error.fields ?? {} });
        });
      }}
    >
      <div>
        <label htmlFor="link-name" className={label}>
          Name
        </label>
        <input id="link-name" className={inputClass} value={name} maxLength={PORTAL_NAME_MAX} onChange={(e) => setName(e.target.value)} {...described("name")} />
        <FieldError id="link-name-error" message={fields.name} />
      </div>
      <div>
        <label htmlFor="link-url" className={label}>
          Web address
        </label>
        <input id="link-url" type="url" inputMode="url" className={inputClass} value={url} maxLength={PORTAL_URL_MAX} placeholder="https://" onChange={(e) => setUrl(e.target.value)} {...described("url", "link-url-hint")} />
        <p id="link-url-hint" className="mt-1 text-[13px] text-text-muted">
          Starts with https://
        </p>
        <FieldError id="link-url-error" message={fields.url} />
      </div>
      <div>
        <label htmlFor="link-line" className={label}>
          Short line (optional)
        </label>
        <input id="link-line" className={inputClass} value={line} maxLength={PORTAL_LINE_MAX} onChange={(e) => setLine(e.target.value)} {...described("line", "link-line-hint")} />
        <p id="link-line-hint" className="mt-1 text-[13px] text-text-muted">
          Shown under the name on big buttons and guides, not on everyday tools.
        </p>
        <FieldError id="link-line-error" message={fields.line} />
      </div>
      <div>
        <label htmlFor="link-place" className={label}>
          Where it shows
        </label>
        <select id="link-place" className={inputClass} value={place} onChange={(e) => setPlace(e.target.value as PortalPlace)} {...described("place")}>
          {portalPlaces.map((p) => (
            <option key={p} value={p}>
              {PORTAL_PLACE_LABELS[p]}
            </option>
          ))}
        </select>
        <FieldError id="link-place-error" message={fields.place} />
      </div>
      <fieldset>
        <legend className={label}>Icon</legend>
        <div className="flex flex-wrap gap-2">
          {portalIcons.map((i) => (
            <label
              key={i}
              title={PORTAL_ICON_LABELS[i]}
              className={`relative flex size-11 cursor-pointer items-center justify-center rounded-(--radius) border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${icon === i ? "border-accent bg-accent-soft text-accent" : "border-border-strong text-text-muted hover:bg-surface-subtle"}`}
            >
              <input type="radio" name="link-icon" className="absolute inset-0 m-0 cursor-pointer opacity-0" checked={icon === i} onChange={() => setIcon(i)} />
              <PortalGlyph icon={i} size={20} />
              <span className="sr-only">{PORTAL_ICON_LABELS[i]}</span>
            </label>
          ))}
        </div>
        <FieldError id="link-icon-error" message={fields.icon} />
      </fieldset>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || name.trim() === "" || url.trim() === ""}>
          {pending ? "Saving…" : "Save link"}
        </button>
      </div>
    </form>
  );
}
