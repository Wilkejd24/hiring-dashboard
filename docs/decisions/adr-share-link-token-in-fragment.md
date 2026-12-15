# Share-link tokens travel in the URL fragment, and only their hash is stored

**Context.** Committee and consistory members open candidates through a private link, without an account (E03-REQ-15..26). The link is the only secret. It is sent by email and must not leak through logs or Referer headers.

**Decision.** The token is 256 random bits in the URL fragment (`/r#token`). The database stores only its SHA-256 hash. A static `/r` page reads the fragment, clears it from the address bar and posts the token to `/r/open`. That route checks the Origin header and sets short-path cookies keyed from `FILE_LINK_SECRET` with HKDF. Review pages use those cookies, not the token.

**Why.** Browsers never send a fragment to the server, so the token stays out of server logs, proxy logs and Referer headers. A copy of the database alone gives no working link. The cost is a client-side step and a cookie session. Source: [story 3.3 plan](../../_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/tickets/story-share-candidates-by-private-link-plan.md) and the epic architecture (AD-25 to AD-28); commit `1294824` (#52). Governs INV-1, INV-2, INV-3 and E03-REQ-15 to E03-REQ-26.
