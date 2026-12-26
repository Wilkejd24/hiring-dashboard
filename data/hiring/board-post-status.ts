/** Story 13.4 (E13-REQ-32): a board row's status. Pure, so the boards page can use it in the browser. */
export type BoardPostStatus = { kind: "not_posted" } | { kind: "posted"; postedOn: string; endsOn: string | null } | { kind: "ended"; postedOn: string; endsOn: string } | { kind: "taken_down"; takenDownOn: string };

/** E13-REQ-32: Not posted, Posted (ends), Ended (end date passed, not taken down) or Taken down. */
export function postStatus(post: { postedOn: string; endsOn: string | null; takenDownOn: string | null } | undefined, today: string): BoardPostStatus {
  if (!post) return { kind: "not_posted" };
  if (post.takenDownOn) return { kind: "taken_down", takenDownOn: post.takenDownOn };
  if (post.endsOn !== null && post.endsOn < today) return { kind: "ended", postedOn: post.postedOn, endsOn: post.endsOn };
  return { kind: "posted", postedOn: post.postedOn, endsOn: post.endsOn };
}

