import { ListPageSkeleton } from "../skeletons";

/** Search cold load (EXPERIENCE.md: State patterns): skeleton results in the DESIGN.md `--surface-sunken` token. */
export default function SearchLoading() {
  return <ListPageSkeleton label="Searching" />;
}
