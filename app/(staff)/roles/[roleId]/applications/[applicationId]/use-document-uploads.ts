"use client";

// Uploading files from the Documents card: progress for each file and what was refused.

import { startTransition, useState } from "react";
import type { useRouter } from "next/navigation";
import { acceptsByName } from "@/data/core/document-types";
import type { ActionResult } from "@/data/core/result";
import { FORBIDDEN, sendFile } from "@/components/files/send-file";

type Uploading = { key: string; name: string; percent: number };
export type Refused = { key: string; name: string; cause: string };

let nextKey = 0;

export function useDocumentUploads({
  applicationId,
  resumeUploadFailed,
  setMessage,
  router,
}: {
  applicationId: string;
  resumeUploadFailed: boolean;
  setMessage: (message: string) => void;
  router: ReturnType<typeof useRouter>;
}) {
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [refused, setRefused] = useState<Refused[]>([]);
  const [storageFailed, setStorageFailed] = useState(false);
  const [resumeFailed, setResumeFailed] = useState(resumeUploadFailed);

  async function uploadAll(files: File[]) {
    if (files.length === 0) return;
    setStorageFailed(false);
    setResumeFailed(false);
    const accepted: { file: File; key: string }[] = [];
    const early: Refused[] = [];
    for (const file of files) {
      const check = acceptsByName(file.name, file.size);
      const key = `f${nextKey++}`;
      if (check.ok) accepted.push({ file, key });
      else early.push({ key, name: file.name, cause: check.message });
    }
    if (early.length) setRefused((r) => [...r, ...early]);
    if (accepted.length === 0) return;
    setUploading((u) => [...u, ...accepted.map(({ file, key }) => ({ key, name: file.name, percent: 0 }))]);

    // One request per file, one after another, so documents keep the order they were chosen in.
    const results: { file: File; key: string; result: ActionResult<unknown> }[] = [];
    for (const { file, key } of accepted) {
      const result = await sendFile(applicationId, file, (percent) =>
        setUploading((u) => u.map((row) => (row.key === key ? { ...row, percent } : row))),
      );
      results.push({ file, key, result });
    }

    let stored = 0;
    let storageDown = false;
    const late: Refused[] = [];
    for (const { file, key, result } of results) {
      if (result.ok) stored += 1;
      else if (result.error.code === "storage_failed") storageDown = true;
      else late.push({ key, name: file.name, cause: result.error.code === "forbidden" ? FORBIDDEN : result.error.message });
    }
    const done = new Set(accepted.map((a) => a.key));
    // The progress rows give way to the stored rows when the refreshed list arrives.
    startTransition(() => {
      setUploading((u) => u.filter((row) => !done.has(row.key)));
      if (late.length) setRefused((r) => [...r, ...late]);
      if (storageDown) setStorageFailed(true);
      if (stored > 0) {
        setMessage(stored === 1 ? "1 document uploaded" : `${stored} documents uploaded`);
        router.refresh();
      }
    });
  }

  return { uploading, refused, setRefused, storageFailed, resumeFailed, uploadAll };
}
