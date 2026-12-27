import type { MediaType } from "@/lib/types";

export type CatalogKey =
  | "popular"
  | "trending"
  | "popular_month"
  | "popular_year"
  | "top_rated"
  | "now_playing"
  | "on_the_air";

export type PopularWindow = "now" | "week" | "month" | "year";

export const POPULAR_WINDOWS: { key: PopularWindow; title: string }[] = [
  { key: "now", title: "Popular right now" },
  { key: "week", title: "This week" },
  { key: "month", title: "This month" },
  { key: "year", title: "This year" },
];

export type ProviderSort = "popular" | "new";

export type CatalogShelf = {
  key: string;
  title: string;
  providerIds?: string;
  sort?: ProviderSort;
};

/**
 * TMDB watch-provider ids. A pipe is OR, so a service that changed ids
 * (Prime Video is 9 in the US and 119 in Hungary) still matches.
 */
export const STREAMING_SERVICES: {
  id: string;
  name: string;
  providers: string;
}[] = [
  { id: "netflix", name: "Netflix", providers: "8" },
  { id: "hbo", name: "HBO Max", providers: "1899|384" },
  { id: "amazon", name: "Prime Video", providers: "9|119" },
  { id: "disney", name: "Disney+", providers: "337" },
  { id: "apple", name: "Apple TV", providers: "350" },
  { id: "skyshowtime", name: "SkyShowtime", providers: "1773" },
  { id: "hulu", name: "Hulu", providers: "15" },
  { id: "paramount", name: "Paramount+", providers: "531|2303|2616" },
  { id: "peacock", name: "Peacock", providers: "386|387" },
];

function baseShelves(mediaType: MediaType): CatalogShelf[] {
  if (mediaType === "movie") {
    return [
      { key: "popular", title: "Popular right now" },
      { key: "trending", title: "Trending this week" },
      { key: "popular_month", title: "Popular this month" },
      { key: "popular_year", title: "Popular this year" },
      { key: "top_rated", title: "Top rated" },
      { key: "now_playing", title: "Now playing" },
    ];
  }

  return [
    { key: "popular", title: "Popular right now" },
    { key: "trending", title: "Trending this week" },
    { key: "popular_month", title: "Popular this month" },
    { key: "popular_year", title: "Popular this year" },
    { key: "top_rated", title: "Top rated" },
    { key: "on_the_air", title: "On the air" },
  ];
}

export function providerShelves(): CatalogShelf[] {
  return STREAMING_SERVICES.flatMap((service) => [
    {
      key: `${service.id}-popular`,
      title: `Popular on ${service.name}`,
      providerIds: service.providers,
      sort: "popular" as const,
    },
    {
      key: `${service.id}-new`,
      title: `New on ${service.name}`,
      providerIds: service.providers,
      sort: "new" as const,
    },
  ]);
}

export function catalogShelves(mediaType: MediaType): CatalogShelf[] {
  return [...baseShelves(mediaType), ...providerShelves()];
}

const REGION_BY_LANGUAGE: Record<string, string> = {
  hu: "HU",
  de: "DE",
  fr: "FR",
  es: "ES",
  it: "IT",
  pl: "PL",
  ro: "RO",
  sk: "SK",
  cs: "CZ",
  nl: "NL",
  pt: "PT",
  en: "US",
};

export const REGION_STORAGE_KEY = "strain-stream-region";
export const REGION_EVENT = "strain-region-change";

export const WATCH_COUNTRIES: { code: string; name: string }[] = [
  { code: "HU", name: "Hungary" },
  { code: "AT", name: "Austria" },
  { code: "DE", name: "Germany" },
  { code: "SK", name: "Slovakia" },
  { code: "RO", name: "Romania" },
  { code: "CZ", name: "Czechia" },
  { code: "PL", name: "Poland" },
  { code: "HR", name: "Croatia" },
  { code: "SI", name: "Slovenia" },
  { code: "RS", name: "Serbia" },
  { code: "GB", name: "United Kingdom" },
  { code: "IE", name: "Ireland" },
  { code: "US", name: "United States" },
  { code: "CA", name: "Canada" },
  { code: "AU", name: "Australia" },
  { code: "FR", name: "France" },
  { code: "IT", name: "Italy" },
  { code: "ES", name: "Spain" },
  { code: "NL", name: "Netherlands" },
  { code: "BE", name: "Belgium" },
  { code: "CH", name: "Switzerland" },
  { code: "SE", name: "Sweden" },
  { code: "NO", name: "Norway" },
  { code: "DK", name: "Denmark" },
  { code: "FI", name: "Finland" },
  { code: "PT", name: "Portugal" },
  { code: "GR", name: "Greece" },
  { code: "TR", name: "Turkey" },
  { code: "JP", name: "Japan" },
  { code: "KR", name: "South Korea" },
  { code: "BR", name: "Brazil" },
  { code: "MX", name: "Mexico" },
  { code: "IN", name: "India" },
];

function detectedRegion(): string {
  if (typeof navigator === "undefined") return "US";
  const language = navigator.language || navigator.languages?.[0] || "en-US";
  const match = /[-_]([A-Za-z]{2})\b/.exec(language);
  if (match) return match[1].toUpperCase();
  return REGION_BY_LANGUAGE[language.slice(0, 2).toLowerCase()] || "US";
}

export function readStoredRegion(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(REGION_STORAGE_KEY);
    if (stored && /^[A-Z]{2}$/.test(stored)) return stored;
  } catch {
    // Storage can be blocked in a TV webview.
  }
  return null;
}

export function saveRegion(code: string) {
  const region = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) return;
  try {
    window.localStorage.setItem(REGION_STORAGE_KEY, region);
  } catch {
    // The in-memory choice still applies for this page if we also set it below.
  }
  window.dispatchEvent(new Event(REGION_EVENT));
}

export function countryName(code: string): string {
  return WATCH_COUNTRIES.find((country) => country.code === code)?.name ?? code;
}

/** Region whose streaming catalog TMDB should use. A saved choice wins over the browser language. */
export function watchRegion(): string {
  return readStoredRegion() || detectedRegion();
}

export function serviceForProviders(providerIds: number[]): (typeof STREAMING_SERVICES)[number] | null {
  for (const service of STREAMING_SERVICES) {
    const ids = service.providers.split("|").map((id) => Number(id));
    if (providerIds.some((id) => ids.includes(id))) return service;
  }
  return null;
}
