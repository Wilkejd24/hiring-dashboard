"use client";

import dynamic from "next/dynamic";

/** Story 17.1: the board's code is downloaded only when Board is shown, so the list costs no more than before. */
export const LazyStageBoard = dynamic(() => import("./stage-board").then((m) => m.StageBoard));
