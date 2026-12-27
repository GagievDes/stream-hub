"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CachedPoster } from "@/components/cached-poster";
import { TvRowSkeleton, mediaToTvCard } from "@/components/tv-row";
import { REGION_EVENT, catalogShelves } from "@/lib/categories";
import { getShelf } from "@/lib/tmdb";
import type { MediaItem, MediaType } from "@/lib/types";

export function ShelfPage() {
  const params = useSearchParams();
  const mediaType: MediaType = params.get("type") === "tv" ? "tv" : "movie";
  const key = params.get("key") ?? "";
  const shelf = useMemo(
    () => catalogShelves(mediaType).find((item) => item.key === key) ?? null,
    [mediaType, key],
  );
  const [items, setItems] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [regionTick, setRegionTick] = useState(0);

  useEffect(() => {
    const sync = () => setRegionTick((value) => value + 1);
    window.addEventListener(REGION_EVENT, sync);
    return () => window.removeEventListener(REGION_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!shelf) {
      setLoading(false);
      setItems([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setPage(1);
    void getShelf(mediaType, shelf, 1)
      .then((next) => {
        if (active) setItems(next);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setItems([]);
        setError(reason instanceof Error ? reason.message : "Could not load this row");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mediaType, shelf, regionTick]);

  async function loadMore() {
    if (!shelf) return;
    const nextPage = page + 1;
    setLoading(true);
    try {
      const next = await getShelf(mediaType, shelf, nextPage);
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id));
        return [...current, ...next.filter((item) => !seen.has(item.id))];
      });
      setPage(nextPage);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load more titles");
    } finally {
      setLoading(false);
    }
  }

  const backHref = mediaType === "movie" ? "/movies" : "/tv";

  return (
    <main className="tv-library shelf-page">
      <header className="tv-library-head">
        <p>
          <Link href={backHref} className="tv-see-all">
            Back to {mediaType === "movie" ? "Movies" : "TV Series"}
          </Link>
        </p>
        <h1>{shelf?.title ?? "Row"}</h1>
      </header>
      {error ? <p className="tv-message">{error}</p> : null}
      {!shelf ? <p className="tv-message">That row is not available.</p> : null}
      {shelf && items.length > 0 ? (
        <div className="shelf-grid">
          {items.map((item) => {
            const card = mediaToTvCard(item);
            return (
              <Link key={card.key} href={card.href} className="tv-card">
                <span className="tv-card-poster">
                  {card.posterPath ? (
                    <CachedPoster posterPath={card.posterPath} alt="" size="w342" />
                  ) : (
                    <span className="tv-card-fallback">{card.title.charAt(0)}</span>
                  )}
                </span>
                <span className="tv-card-title">{card.title}</span>
                {card.subtitle ? <span className="tv-card-sub">{card.subtitle}</span> : null}
              </Link>
            );
          })}
        </div>
      ) : null}
      {shelf && !loading && items.length === 0 && !error ? (
        <p className="tv-message">Nothing in this row for the selected country.</p>
      ) : null}
      {shelf && items.length > 0 ? (
        <div className="shelf-more">
          <button type="button" className="tv-btn tv-btn-info" onClick={() => void loadMore()} disabled={loading}>
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      ) : null}
      {loading && items.length === 0 ? <TvRowSkeleton /> : null}
    </main>
  );
}
