import type { NavItem } from "../nav-items";

/** The receipt module's pages, in menu order. A new page adds its one line here (its key in `nav-items.ts`). */
export const receiptPages: NavItem[] = [
  { key: "my-receipts", href: "/receipts", label: "My receipts" },
  { key: "mileage", href: "/receipts/mileage", label: "Mileage" },
  { key: "spending", href: "/receipts/spending", label: "Spending" },
];
