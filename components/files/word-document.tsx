"use client";

import dynamic from "next/dynamic";
import { createContext, useContext } from "react";
import { Opening } from "./opening";
import type { WordViewProps } from "./word/word-view";

const Shown = createContext<WordViewProps>({ url: "", fileName: "", onDownload: () => {} });

function Loading() {
  const { fileName, className = "" } = useContext(Shown);
  return (
    <div className={`items-center justify-center ${className}`}>
      <Opening fileName={fileName} />
    </div>
  );
}

const WordView = dynamic(() => import("./word/word-view"), { ssr: false, loading: Loading });

/** A Word file wherever a PDF shows. The code that draws it is fetched only when one is opened. */
export function WordDocument(props: WordViewProps) {
  return (
    <Shown.Provider value={props}>
      <WordView {...props} />
    </Shown.Provider>
  );
}
