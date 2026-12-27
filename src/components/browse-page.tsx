"use client";

import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { GenreShelf } from "@/components/browse-catalog";
import { TvLibrary } from "@/components/tv-library";
import { useTvMode } from "@/components/use-tv-mode";
import { REGION_EVENT, catalogShelves } from "@/lib/categories";
import { readContinueList } from "@/lib/continue-watching";
import { syncCatalogPosters } from "@/lib/poster-cache";
import { getShelf, mapLimit, searchMedia } from "@/lib/tmdb";
import type { MediaItem, MediaType } from "@/lib/types";

export function BrowsePage({ mediaType }: { mediaType: MediaType }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
          <div className="h-12 animate-pulse rounded-md bg-[var(--surface)]" />
        </div>
      }
    >
      <BrowsePageInner mediaType={mediaType} />
    </Suspense>
  );
}

function BrowsePageInner({ mediaType }: { mediaType: MediaType }) {
  const tv = useTvMode();
  const [ready, setReady] = useState(false);
  const searchParams = useSearchParams();
  const query = searchParams.get("q") ?? "";
  const label = mediaType === "movie" ? "Movies" : "TV Series";
  const shelves = useMemo(() => catalogShelves(mediaType), [mediaType]);
  const trimmed = query.trim();
  const searching = trimmed.length > 0;

  const [searchItems, setSearchItems] = useState<MediaItem[]>([]);
  const [catalogs, setCatalogs] = useState<Record<string, MediaItem[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [regionTick, setRegionTick] = useState(0);

  useEffect(() => {
    const sync = () => setRegionTick((value) => value + 1);
    window.addEventListener(REGION_EVENT, sync);
    return () => window.removeEventListener(REGION_EVENT, sync);
  }, []);

  useLayoutEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        if (searching) {
          const items = await searchMedia(mediaType, trimmed);
          if (!active) return;
          setSearchItems(items);
          setCatalogs({});
        } else {
          let failures = 0;
          const entries = await mapLimit(shelves, 6, async (shelf) => {
            try {
              const items = await getShelf(mediaType, shelf);
              return [shelf.key, items] as const;
            } catch {
              failures += 1;
              return [shelf.key, [] as MediaItem[]] as const;
            }
          });
          if (!active) return;
          setSearchItems([]);
          setCatalogs(Object.fromEntries(entries));
          if (failures === shelves.length) {
            setError("Failed to load titles");
          }
        }
      } catch (e) {
        if (!active) return;
        setSearchItems([]);
        setCatalogs({});
        setError(e instanceof Error ? e.message : "Failed to load titles");
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [mediaType, searching, trimmed, shelves, regionTick]);

  useEffect(() => {
    if (tv || searching) return;
    const paths = [
      ...shelves.flatMap((shelf) =>
        (catalogs[shelf.key] ?? []).map((item) => item.posterPath),
      ),
      ...readContinueList()
        .filter((item) => item.mediaType === mediaType)
        .map((item) => item.posterPath),
    ];
    void syncCatalogPosters(mediaType, paths);
  }, [tv, searching, mediaType, shelves, catalogs]);

  const library = (
    <TvLibrary
      mediaType={mediaType}
      label={label}
      query={query}
      trimmed={trimmed}
      searching={searching}
      shelves={shelves}
      catalogs={catalogs}
      searchItems={searchItems}
      error={error}
      loading={loading}
    >
      {!loading && !error && !searching ? <GenreShelf mediaType={mediaType} /> : null}
    </TvLibrary>
  );

  if (tv) return library;

  if (!ready) return <div className="tv-boot-placeholder" aria-hidden="true" />;

  return (
    <>
      <div className="tv-boot-placeholder" aria-hidden="true" />
      <div className="desktop-browse">{library}</div>
    </>
  );
}
