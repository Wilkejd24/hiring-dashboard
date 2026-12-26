"use client";

// The move's first step: choose the backup file.

import { useRef } from "react";
import { Card } from "@/components/display/card";
import { primaryButton } from "@/components/controls/styles";

export function ChooseBackupStep({ busy, onChoose }: { busy: string; onChoose: (file: File) => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <Card title="Choose the backup">
      <div className="flex max-w-[60ch] flex-col gap-3">
        <p>In the old app, press Backup. It saves one zip file. Choose that file here.</p>
        <p className="text-sm text-text-muted">The file is opened on this computer. Passwords and sign-in links in it are never sent.</p>
        <input
          ref={fileInput}
          type="file"
          accept=".zip,application/zip"
          className="sr-only"
          aria-label="Backup file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void onChoose(file);
          }}
        />
        <button type="button" className={`${primaryButton} self-start`} disabled={!!busy} onClick={() => fileInput.current?.click()}>
          {busy || "Choose the backup file"}
        </button>
      </div>
    </Card>
  );
}
