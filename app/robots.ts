import type { MetadataRoute } from "next";

/** INV-3: nothing on this site may be indexed. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
