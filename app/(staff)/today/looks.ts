import { button } from "@/components/controls/styles";

/** A row's buttons: full width side by side on a phone, natural width on a laptop. */
export const actionClass = (small = false) => `${button({ variant: "secondary", size: small ? "sm" : "md" })} max-[759px]:flex-1`;
export const primaryClass = (small = false) => `${button({ variant: "primary", size: small ? "sm" : "md" })} max-[759px]:flex-1`;
