import { HomeSkeleton } from "../skeletons";

/** Home only: the route group keeps this from being the fallback of every staff page. */
export default function HomeLoading() {
  return <HomeSkeleton />;
}
