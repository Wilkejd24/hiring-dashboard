"use client";

import { useEffect, useRef, useState } from "react";
import { secondaryButton } from "@/components/controls/styles";
import { Opening } from "../opening";
import { drawWord } from "./draw-word";
import { fitPage } from "./fit-page";
import { FRAME_PAGE, FRAME_SANDBOX } from "./page-frame";

export type WordViewProps = { url: string; fileName: string; onDownload: () => void; className?: string };

/** docx-preview places tab stops half a second after drawing, at the page's own size; it is sized after that. */
const TABS_PLACED_MS = 600;

/** A Word file, drawn in a frame that runs no scripts and loads nothing. Loaded only when one is opened. */
export default function WordView({ url, fileName, onDownload, className = "" }: WordViewProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<"opening" | "ready" | "cannot">("opening");

  useEffect(() => {
    const element = frame.current;
    if (!loaded || !element?.contentDocument) return;
    const page = element.contentDocument;
    let current = true;
    let resize: ResizeObserver | undefined;
    const draw = async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error("word: not fetched");
      const drawn = await drawWord(new Uint8Array(await response.arrayBuffer()));
      if (!current) return;
      page.body.replaceChildren(...drawn.map((node) => page.adoptNode(node)));
      await new Promise((done) => setTimeout(done, TABS_PLACED_MS));
      if (!current) return;
      let width = -1;
      resize = new ResizeObserver(() => {
        if (element.clientWidth === width) return;
        width = element.clientWidth;
        fitPage(element);
      });
      resize.observe(element);
      fitPage(element);
      setState("ready");
    };
    draw().catch(() => current && setState("cannot"));
    return () => {
      current = false;
      resize?.disconnect();
    };
  }, [url, loaded]);

  return (
    <div className={`flex-col ${className}`} data-testid="word-view">
      {state === "cannot" ? (
        <div className="m-auto p-8 text-center" role="alert">
          <p className="text-base">This Word file can&apos;t be shown here. Download it to read it.</p>
          <button type="button" className={`${secondaryButton} mt-4`} onClick={onDownload}>
            Download
          </button>
        </div>
      ) : (
        <>
          <p className="px-3 py-1.5 text-sm text-text-muted">Word files can look a little different here. Download it to see it exactly.</p>
          <div className="relative min-h-0 flex-1">
            <iframe
              ref={frame}
              srcDoc={FRAME_PAGE}
              sandbox={FRAME_SANDBOX}
              title={fileName}
              data-testid="word-frame"
              onLoad={() => setLoaded(true)}
              // The same scheme as the document inside, or the browser paints the frame white in dark mode.
              style={{ colorScheme: "light" }}
              className={`h-full w-full border-0 ${state === "ready" ? "" : "invisible"}`}
            />
            {state === "opening" ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <Opening fileName={fileName} />
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
