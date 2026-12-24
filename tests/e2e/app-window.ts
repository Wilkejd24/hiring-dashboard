import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, test, type CDPSession, type Page } from "@playwright/test";

/**
 * Story 19.21: a real Chromium app window, where `display-mode: standalone` is true. Playwright can't emulate that. It
 * shows what the portal does without a browser's bar; it is not an iPhone's own app window.
 */
export async function openAppWindow(url: string, { insets = { top: 47, bottom: 34 } } = {}): Promise<{ page: Page; cdp: CDPSession; picture: (file: string) => Promise<void>; close: () => Promise<void> }> {
  const profile = await mkdtemp(path.join(tmpdir(), "app-window-"));
  const chrome = test.info().project.use.launchOptions?.executablePath ?? chromium.executablePath();
  const child = spawn(chrome, ["--headless=new", "--no-sandbox", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--app=${url}`], { stdio: "ignore" });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  let port = "";
  for (let i = 0; i < 100 && !port; i++) {
    await new Promise((r) => setTimeout(r, 100));
    port = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8").catch(() => "")).split("\n")[0];
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  const cdp = await page.context().newCDPSession(page);
  // A phone's size, with room for a status bar and a home line.
  await page.setViewportSize({ width: 390, height: 844 });
  await cdp.send("Emulation.setScrollbarsHidden", { hidden: true });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  // Newer than Playwright's own types.
  await (cdp.send as (method: string, params: object) => Promise<unknown>)("Emulation.setSafeAreaInsetsOverride", { insets: { ...insets, left: 0, right: 0 } });
  return {
    page,
    cdp,
    /** Playwright's own picture would put the window back to a laptop's sharpness. */
    picture: async (file: string) => {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 85 });
      await writeFile(file, Buffer.from(data, "base64"));
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    },
    close: async () => {
      await browser.close().catch(() => {});
      child.kill();
      await exited;
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
