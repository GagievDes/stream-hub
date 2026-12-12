import type { NextConfig } from "next";

const isStatic = process.env.STRAIN_STATIC === "1";

/** Project Pages path, e.g. `/stream-hub`. Empty when the site is served at the domain root. */
function pagesBasePath(): string {
  const raw = (process.env.BASE_PATH ?? "").trim();
  if (!raw || raw === "/") return "";
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  return withSlash.replace(/\/+$/, "");
}

const basePath = pagesBasePath();

const tmdbKey =
  process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim() ||
  process.env.TMDB_API_KEY?.trim() ||
  "";

if (!tmdbKey) {
  throw new Error(
    [
      "TMDB_API_KEY is not set, so this build stopped.",
      "Posters would not load without it.",
      "On your computer: copy .env.example to .env.local and set TMDB_API_KEY.",
      "On GitHub Pages: add an Actions repository secret named TMDB_API_KEY.",
    ].join(" "),
  );
}

const nextConfig: NextConfig = {
  output: isStatic ? "export" : "standalone",
  trailingSlash: isStatic,
  ...(basePath ? { basePath, assetPrefix: basePath } : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    // The browser bundle has to carry the key. Static Pages has no server to hide it.
    NEXT_PUBLIC_TMDB_API_KEY: tmdbKey,
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  images: {
    unoptimized: isStatic,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
    ],
  },
};

export default nextConfig;
