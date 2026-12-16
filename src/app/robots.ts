import type { MetadataRoute } from "next";

/** Search engines may list the front page only; everything else is behind sign-in. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/$", "/login", "/signup"], disallow: "/" }] };
}
