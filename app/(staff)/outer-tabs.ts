import type { NavItem } from "./nav-items";

/** Home and each module the person has: the phone bar outside a module. Settings is in the top bar (story 19.6). */
export const outerTabs = (items: NavItem[]) => items.filter((i) => i.key !== "settings");
