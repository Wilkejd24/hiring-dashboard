import type { MetadataRoute } from "next";

/**
 * INV-3: search crawlers stay out of every page, and the `X-Robots-Tag: noindex,
 * nofollow` header stays on every response (next.config.ts). E12-REQ-09: only
 * the link-preview bots of the common apps may fetch `/jobs` to build a share
 * card. Applebot and Googlebot are left out: they are also search crawlers.
 * (iMessage fetches previews on the sender's device and ignores robots.txt.)
 */
const LINK_PREVIEW_BOTS = [
  "facebookexternalhit",
  "Facebot",
  "WhatsApp",
  "LinkedInBot",
  "Twitterbot",
  "Slackbot-LinkExpanding",
  "Discordbot",
  "TelegramBot",
  "SkypeUriPreview",
  "MicrosoftPreview",
  "Google-PageRenderer",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", disallow: "/" },
      { userAgent: LINK_PREVIEW_BOTS, allow: "/jobs", disallow: "/" },
    ],
  };
}
