// Next.js runs `register` once per server process before it serves requests.
// Under `next start` (local production builds, the e2e suite) it installs the
// log guard, so errors Next.js logs itself carry no applicant data (launch-check
// item 9). On Cloudflare, `worker.ts` installs the same guard.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { installLogGuard } = await import("./data/core/log");
    installLogGuard();
  }
}
