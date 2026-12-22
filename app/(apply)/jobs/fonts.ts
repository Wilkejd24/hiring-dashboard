import localFont from "next/font/local";

/** Self-hosted (SIL OFL, licences beside them): no request leaves this site. */
export const churchSans = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", style: "normal", display: "swap", variable: "--font-church-sans" });
export const churchSerif = localFont({ src: "./fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal", display: "swap", variable: "--font-church-serif" });
