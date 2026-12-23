import { SettingsSkeleton } from "../../../skeletons";

/** The list only: `[id]` can be a 404, which a loading boundary above it would answer as 200. */
export default function UsersLoading() {
  return <SettingsSkeleton />;
}
