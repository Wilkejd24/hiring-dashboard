import { TodaySkeleton } from "../skeletons";

/** Today only: the route group keeps this from being the fallback of every staff page. */
export default function TodayLoading() {
  return <TodaySkeleton />;
}
