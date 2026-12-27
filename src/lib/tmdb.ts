import {
  isUsingMockData,
  mockCast,
  mockDetails,
  mockPerson,
  mockPersonCredits,
  mockPopular,
  mockSearch,
  mockTvSeasons,
} from "./mock-data";
import { serviceForProviders, watchRegion, type CatalogKey, type CatalogShelf, type PopularWindow, type ProviderSort } from "./categories";
import type {
  CastMember,
  MediaDetails,
  MediaItem,
  MediaType,
  PersonCredit,
  PersonDetails,
  TvSeason,
} from "./types";

const TMDB_BASE = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

type TmdbMovieResult = {
  id: number;
  title: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  vote_average: number;
};

type TmdbTvResult = {
  id: number;
  name: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  first_air_date?: string;
  vote_average: number;
};

type TmdbMovieDetails = TmdbMovieResult & {
  tagline?: string;
  runtime?: number;
  genres?: { id: number; name: string }[];
};

type TmdbTvDetails = TmdbTvResult & {
  tagline?: string;
  episode_run_time?: number[];
  genres?: { id: number; name: string }[];
  number_of_seasons?: number;
  seasons?: {
    season_number: number;
    name: string;
    episode_count: number;
  }[];
};

type TmdbSeasonDetails = {
  season_number: number;
  name: string;
  episodes?: {
    episode_number: number;
    name: string;
    overview?: string;
    runtime?: number | null;
    still_path?: string | null;
  }[];
};

const FALLBACK_TMDB_KEY = "e568d7c77dd8fe416b1bb51b6f682466";

function apiKey(): string {
  const key =
    process.env.NEXT_PUBLIC_TMDB_API_KEY?.trim() ||
    process.env.TMDB_API_KEY?.trim() ||
    FALLBACK_TMDB_KEY;
  if (!key) {
    throw new Error("TMDB_API_KEY is not configured");
  }
  return key;
}

async function tmdbFetch<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${TMDB_BASE}${path}`);
  url.searchParams.set("api_key", apiKey());
  url.searchParams.set("language", "en-US");
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(
    url.toString(),
    typeof window === "undefined" ? { next: { revalidate: 3600 } } : undefined,
  );

  if (!response.ok) {
    throw new Error(`TMDB request failed (${response.status})`);
  }

  return response.json() as Promise<T>;
}

function mapMovie(item: TmdbMovieResult): MediaItem {
  return {
    id: item.id,
    title: item.title,
    overview: item.overview ?? "",
    posterPath: item.poster_path,
    backdropPath: item.backdrop_path,
    releaseDate: item.release_date ?? null,
    voteAverage: item.vote_average ?? 0,
    mediaType: "movie",
  };
}

function mapTv(item: TmdbTvResult): MediaItem {
  return {
    id: item.id,
    title: item.name,
    overview: item.overview ?? "",
    posterPath: item.poster_path,
    backdropPath: item.backdrop_path,
    releaseDate: item.first_air_date ?? null,
    voteAverage: item.vote_average ?? 0,
    mediaType: "tv",
  };
}

export function posterUrl(
  path: string | null,
  size: "w300" | "w342" | "w500" | "w780" | "original" = "w500",
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function profileUrl(
  path: string | null,
  size: "w185" | "w342" | "h632" = "w185",
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function backdropUrl(
  path: string | null,
  size: "w780" | "w1280" | "original" = "w1280",
): string | null {
  if (!path) return null;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function yearFromDate(date: string | null): string {
  if (!date) return "";
  return date.slice(0, 4);
}

export async function getPopular(type: MediaType): Promise<MediaItem[]> {
  return getCatalog(type, "popular");
}

export type Genre = {
  id: number;
  name: string;
};

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateRange(window: Exclude<PopularWindow, "now">) {
  const start = new Date();
  const end = new Date();
  if (window === "week") {
    start.setDate(start.getDate() - 6);
  } else if (window === "month") {
    start.setDate(1);
    end.setMonth(end.getMonth() + 1, 0);
  } else {
    start.setMonth(0, 1);
    end.setMonth(11, 31);
  }
  return { gte: formatDate(start), lte: formatDate(end) };
}

async function discoverTitles(
  type: MediaType,
  options: { window: PopularWindow; genreId?: number; page?: number },
): Promise<MediaItem[]> {
  if (isUsingMockData()) return mockPopular(type);

  const params: Record<string, string> = {
    sort_by: "popularity.desc",
    include_adult: "false",
    page: String(options.page ?? 1),
    "vote_count.gte": options.window === "now" ? "40" : "1",
  };
  if (options.genreId) params.with_genres = String(options.genreId);
  if (options.window !== "now") {
    const range = dateRange(options.window);
    if (type === "movie") {
      params["primary_release_date.gte"] = range.gte;
      params["primary_release_date.lte"] = range.lte;
    } else {
      params["first_air_date.gte"] = range.gte;
      params["first_air_date.lte"] = range.lte;
      params.include_null_first_air_dates = "false";
    }
  }

  if (type === "movie") {
    const data = await tmdbFetch<{ results: TmdbMovieResult[] }>("/discover/movie", params);
    return data.results.map(mapMovie);
  }
  const data = await tmdbFetch<{ results: TmdbTvResult[] }>("/discover/tv", params);
  return data.results.map(mapTv);
}

export async function getGenres(type: MediaType): Promise<Genre[]> {
  if (isUsingMockData()) {
    return [
      { id: 28, name: "Action" },
      { id: 35, name: "Comedy" },
      { id: 18, name: "Drama" },
    ];
  }
  const data = await tmdbFetch<{ genres: Genre[] }>(
    type === "movie" ? "/genre/movie/list" : "/genre/tv/list",
  );
  return data.genres;
}

export async function discoverByGenre(
  type: MediaType,
  genreId: number,
  window: PopularWindow,
): Promise<MediaItem[]> {
  return discoverTitles(type, { window, genreId });
}

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return formatDate(date);
}

async function discoverProvider(
  type: MediaType,
  providerIds: string,
  sort: ProviderSort,
  recentOnly: boolean,
  page = 1,
): Promise<MediaItem[]> {
  const params: Record<string, string> = {
    include_adult: "false",
    page: String(page),
    watch_region: watchRegion(),
    with_watch_providers: providerIds,
    with_watch_monetization_types: "flatrate|free|ads",
    sort_by:
      sort === "popular" || recentOnly
        ? "popularity.desc"
        : type === "movie"
          ? "primary_release_date.desc"
          : "first_air_date.desc",
    "vote_count.gte": sort === "new" ? "8" : "20",
  };

  const today = formatDate(new Date());
  if (type === "movie") {
    params["primary_release_date.lte"] = today;
    if (recentOnly) params["primary_release_date.gte"] = daysAgo(180);
  } else {
    params["first_air_date.lte"] = today;
    params.include_null_first_air_dates = "false";
    if (recentOnly) params["first_air_date.gte"] = daysAgo(180);
  }

  if (type === "movie") {
    const data = await tmdbFetch<{ results: TmdbMovieResult[] }>("/discover/movie", params);
    return data.results.map(mapMovie);
  }
  const data = await tmdbFetch<{ results: TmdbTvResult[] }>("/discover/tv", params);
  return data.results.map(mapTv);
}

/** Titles included with a streaming service in the viewer's region. */
export async function discoverByProvider(
  type: MediaType,
  providerIds: string,
  sort: ProviderSort,
  page = 1,
): Promise<MediaItem[]> {
  if (isUsingMockData()) return mockPopular(type);

  if (sort === "popular") return discoverProvider(type, providerIds, sort, false, page);

  const recent = await discoverProvider(type, providerIds, sort, true, page);
  if (page > 1 || recent.length >= 8) return recent;
  return discoverProvider(type, providerIds, sort, false, page);
}

type WatchOffer = { provider_id: number; provider_name: string };

type WatchRegionOffers = {
  flatrate?: WatchOffer[];
  free?: WatchOffer[];
  ads?: WatchOffer[];
};

const providerCache = new Map<string, number[]>();

/** Provider ids that include this title in the current region. */
export async function getIncludedProviderIds(type: MediaType, id: number): Promise<number[]> {
  const region = watchRegion();
  const key = `${type}:${id}:${region}`;
  const cached = providerCache.get(key);
  if (cached) return cached;
  if (isUsingMockData()) return [];

  const data = await tmdbFetch<{ results?: Record<string, WatchRegionOffers> }>(
    `/${type}/${id}/watch/providers`,
  );
  const offers = data.results?.[region];
  const ids = [...(offers?.flatrate ?? []), ...(offers?.free ?? []), ...(offers?.ads ?? [])].map(
    (offer) => offer.provider_id,
  );
  providerCache.set(key, ids);
  return ids;
}

/** Service names for the title page, using our short names when we know the provider. */
export async function getTitleServices(type: MediaType, id: number): Promise<string[]> {
  const ids = await getIncludedProviderIds(type, id);
  const names: string[] = [];
  for (const idValue of ids) {
    const service = serviceForProviders([idValue]);
    const name = service?.name;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

export async function titleOnService(
  type: MediaType,
  id: number,
  providerIds: string,
): Promise<boolean> {
  const wanted = providerIds.split("|").map((value) => Number(value));
  const ids = await getIncludedProviderIds(type, id);
  return ids.some((idValue) => wanted.includes(idValue));
}

/** Run async work with a small cap so a page of shelves does not open dozens of requests at once. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return out;
}

export async function getShelf(
  type: MediaType,
  shelf: CatalogShelf,
  page = 1,
): Promise<MediaItem[]> {
  if (shelf.providerIds && shelf.sort) {
    return discoverByProvider(type, shelf.providerIds, shelf.sort, page);
  }
  return getCatalog(type, shelf.key as CatalogKey, page);
}

export async function getCatalog(
  type: MediaType,
  catalog: CatalogKey,
  page = 1,
): Promise<MediaItem[]> {
  if (isUsingMockData()) {
    // Demo mode reuses the curated popular list for every shelf.
    return mockPopular(type);
  }

  if (catalog === "popular_month" || catalog === "popular_year") {
    return discoverTitles(type, {
      window: catalog === "popular_month" ? "month" : "year",
      page,
    });
  }

  if (catalog === "trending") {
    const data = await tmdbFetch<{
      results: (TmdbMovieResult | TmdbTvResult)[];
    }>(`/trending/${type}/week`, { page: String(page) });
    return data.results.map((item) =>
      type === "movie"
        ? mapMovie(item as TmdbMovieResult)
        : mapTv(item as TmdbTvResult),
    );
  }

  if (type === "movie") {
    const path =
      catalog === "top_rated"
        ? "/movie/top_rated"
        : catalog === "now_playing"
          ? "/movie/now_playing"
          : "/movie/popular";
    const data = await tmdbFetch<{ results: TmdbMovieResult[] }>(path, { page: String(page) });
    return data.results.map(mapMovie);
  }

  const path =
    catalog === "top_rated"
      ? "/tv/top_rated"
      : catalog === "on_the_air"
        ? "/tv/on_the_air"
        : "/tv/popular";
  const data = await tmdbFetch<{ results: TmdbTvResult[] }>(path, { page: String(page) });
  return data.results.map(mapTv);
}

export async function searchAll(query: string): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (isUsingMockData()) {
    return [...mockSearch("movie", trimmed), ...mockSearch("tv", trimmed)];
  }

  const data = await tmdbFetch<{
    results: ((TmdbMovieResult | TmdbTvResult) & { media_type?: string })[];
  }>("/search/multi", {
    query: trimmed,
    include_adult: "false",
  });

  return data.results.flatMap((item) => {
    if (item.media_type === "movie") return [mapMovie(item as TmdbMovieResult)];
    if (item.media_type === "tv") return [mapTv(item as TmdbTvResult)];
    return [];
  });
}

export async function searchMedia(
  type: MediaType,
  query: string,
): Promise<MediaItem[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return getPopular(type);
  }

  if (isUsingMockData()) {
    return mockSearch(type, trimmed);
  }

  if (type === "movie") {
    const data = await tmdbFetch<{ results: TmdbMovieResult[] }>("/search/movie", {
      query: trimmed,
      include_adult: "false",
    });
    return data.results.map(mapMovie);
  }

  const data = await tmdbFetch<{ results: TmdbTvResult[] }>("/search/tv", {
    query: trimmed,
    include_adult: "false",
  });
  return data.results.map(mapTv);
}

export async function getDetails(
  type: MediaType,
  id: number,
): Promise<MediaDetails | null> {
  if (isUsingMockData()) {
    return mockDetails(type, id);
  }

  try {
    if (type === "movie") {
      const item = await tmdbFetch<TmdbMovieDetails>(`/movie/${id}`);
      return {
        ...mapMovie(item),
        tagline: item.tagline || null,
        runtime: item.runtime ?? null,
        genres: (item.genres ?? []).map((g) => g.name),
        numberOfSeasons: null,
      };
    }

    const item = await tmdbFetch<TmdbTvDetails>(`/tv/${id}`);
    return {
      ...mapTv(item),
      tagline: item.tagline || null,
      runtime: item.episode_run_time?.[0] ?? null,
      genres: (item.genres ?? []).map((g) => g.name),
      numberOfSeasons: item.number_of_seasons ?? null,
    };
  } catch {
    return null;
  }
}

/** Regular seasons only (skips specials / season 0). */
export async function getTvSeasons(id: number): Promise<TvSeason[]> {
  if (isUsingMockData()) {
    return mockTvSeasons(id);
  }

  try {
    const show = await tmdbFetch<TmdbTvDetails>(`/tv/${id}`);
    const seasonNumbers = (show.seasons ?? [])
      .map((s) => s.season_number)
      .filter((n) => n > 0);

    const seasons = await Promise.all(
      seasonNumbers.map(async (seasonNumber) => {
        const data = await tmdbFetch<TmdbSeasonDetails>(
          `/tv/${id}/season/${seasonNumber}`,
        );
        const episodes = (data.episodes ?? []).map((ep) => ({
          episodeNumber: ep.episode_number,
          name: ep.name || `Episode ${ep.episode_number}`,
          overview: ep.overview?.trim() || "",
          runtime: ep.runtime ?? null,
          stillPath: ep.still_path ?? null,
        }));
        return {
          seasonNumber,
          name: data.name || `Season ${seasonNumber}`,
          episodeCount: episodes.length,
          episodes,
        } satisfies TvSeason;
      }),
    );

    return seasons.filter((s) => s.episodes.length > 0);
  } catch {
    return [];
  }
}

export async function getCast(
  type: MediaType,
  id: number,
): Promise<CastMember[]> {
  if (isUsingMockData()) {
    return mockCast(type, id);
  }

  try {
    const data = await tmdbFetch<{
      cast: {
        id: number;
        name: string;
        character?: string;
        profile_path: string | null;
        order?: number;
      }[];
    }>(`/${type}/${id}/credits`);

    return (data.cast ?? [])
      .slice()
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .map((member) => ({
        id: member.id,
        name: member.name,
        character: member.character || "",
        profilePath: member.profile_path,
        order: member.order ?? 999,
      }));
  } catch {
    return [];
  }
}

export async function getPerson(id: number): Promise<PersonDetails | null> {
  if (isUsingMockData()) {
    return mockPerson(id);
  }

  try {
    const person = await tmdbFetch<{
      id: number;
      name: string;
      biography?: string;
      birthday?: string | null;
      place_of_birth?: string | null;
      profile_path: string | null;
      known_for_department?: string | null;
    }>(`/person/${id}`);

    return {
      id: person.id,
      name: person.name,
      biography: person.biography || "",
      birthday: person.birthday ?? null,
      placeOfBirth: person.place_of_birth ?? null,
      profilePath: person.profile_path,
      knownForDepartment: person.known_for_department ?? null,
    };
  } catch {
    return null;
  }
}

export async function getPersonCredits(id: number): Promise<PersonCredit[]> {
  if (isUsingMockData()) {
    return mockPersonCredits(id);
  }

  try {
    const data = await tmdbFetch<{
      cast: {
        id: number;
        title?: string;
        name?: string;
        overview?: string;
        poster_path: string | null;
        backdrop_path: string | null;
        release_date?: string;
        first_air_date?: string;
        vote_average?: number;
        character?: string;
        media_type?: "movie" | "tv";
        popularity?: number;
      }[];
    }>(`/person/${id}/combined_credits`);

    const credits = (data.cast ?? [])
      .filter((item) => item.media_type === "movie" || item.media_type === "tv")
      .map((item) => {
        const mediaType = item.media_type as MediaType;
        return {
          id: item.id,
          title: (mediaType === "movie" ? item.title : item.name) || "Untitled",
          overview: item.overview ?? "",
          posterPath: item.poster_path,
          backdropPath: item.backdrop_path,
          releaseDate:
            (mediaType === "movie" ? item.release_date : item.first_air_date) ??
            null,
          voteAverage: item.vote_average ?? 0,
          mediaType,
          character: item.character || null,
        } satisfies PersonCredit;
      })
      .sort((a, b) => {
        const da = a.releaseDate || "";
        const db = b.releaseDate || "";
        return db.localeCompare(da);
      });

    // Dedupe by media type + id
    const seen = new Set<string>();
    return credits.filter((credit) => {
      const key = `${credit.mediaType}-${credit.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch {
    return [];
  }
}

export { isUsingMockData };
