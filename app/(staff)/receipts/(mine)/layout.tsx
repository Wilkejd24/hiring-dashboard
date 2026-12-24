import { SavedMessage } from "../../roles/ui";

/** The saved message stays across "My receipts" and checking one, so "Receipt saved" shows on the list. */
export default function MyReceiptsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SavedMessage />
    </>
  );
}
