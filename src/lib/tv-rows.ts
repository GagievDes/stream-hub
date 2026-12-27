import { STREAMING_SERVICES, type CatalogKey, type ProviderSort } from "@/lib/categories";
import type { MediaType } from "@/lib/types";

export type TvRowSource = {
  key: string;
  title: string;
  mediaType: MediaType;
  catalog?: CatalogKey;
  providerIds?: string;
  sort?: ProviderSort;
};

const BASE_HOME_ROWS: TvRowSource[] = [
  { key: "trending-movies", title: "Trending", mediaType: "movie", catalog: "trending" },
  { key: "popular-movies", title: "Popular Movies", mediaType: "movie", catalog: "popular" },
  { key: "popular-tv", title: "Popular TV", mediaType: "tv", catalog: "popular" },
  { key: "trending-tv", title: "Trending TV", mediaType: "tv", catalog: "trending" },
  { key: "now-playing", title: "Now Playing", mediaType: "movie", catalog: "now_playing" },
  { key: "on-the-air", title: "On the Air", mediaType: "tv", catalog: "on_the_air" },
  { key: "top-movies", title: "Top Rated Movies", mediaType: "movie", catalog: "top_rated" },
  { key: "top-tv", title: "Top Rated TV", mediaType: "tv", catalog: "top_rated" },
];

function providerHomeRows(): TvRowSource[] {
  return STREAMING_SERVICES.flatMap((service) => {
    const rows: TvRowSource[] = [];
    for (const mediaType of ["movie", "tv"] as const) {
      const kind = mediaType === "movie" ? "Movies" : "TV";
      rows.push({
        key: `${service.id}-${mediaType}-popular`,
        title: `Popular ${kind} on ${service.name}`,
        mediaType,
        providerIds: service.providers,
        sort: "popular",
      });
      rows.push({
        key: `${service.id}-${mediaType}-new`,
        title: `New ${kind} on ${service.name}`,
        mediaType,
        providerIds: service.providers,
        sort: "new",
      });
    }
    return rows;
  });
}

/** Home rows reuse the same catalog endpoints as the Movies and TV libraries. */
export const TV_HOME_ROWS: TvRowSource[] = [...BASE_HOME_ROWS, ...providerHomeRows()];
