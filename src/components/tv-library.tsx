"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SearchBar } from "@/components/search-bar";
import { ServiceFilter } from "@/components/service-filter";
import { TvRow, TvRowSkeleton, mediaToTvCard, type TvCard } from "@/components/tv-row";
import {
  continueHref,
  continueSubtitle,
  readContinueList,
  removeContinueItem,
  type ContinueItem,
} from "@/lib/continue-watching";
import { STREAMING_SERVICES, type CatalogShelf } from "@/lib/categories";
import { mapLimit, titleOnService } from "@/lib/tmdb";
import { MY_LIST_EVENT, myListToMedia, readMyList, removeMyListItem } from "@/lib/my-list";
import { shelfHref } from "@/lib/paths";
import type { MediaItem, MediaType } from "@/lib/types";

export function TvLibrary({
  mediaType,
  label,
  query,
  trimmed,
  searching,
  shelves,
  catalogs,
  searchItems,
  error,
  loading,
  children,
}: {
  mediaType: MediaType;
  label: string;
  query: string;
  trimmed: string;
  searching: boolean;
  shelves: CatalogShelf[];
  catalogs: Record<string, MediaItem[]>;
  searchItems: MediaItem[];
  error: string | null;
  loading: boolean;
  children?: ReactNode;
}) {
  const [continued, setContinued] = useState<ContinueItem[]>([]);
  const [saved, setSaved] = useState<ReturnType<typeof readMyList>>([]);
  const [service, setService] = useState("all");
  const [visibleSearch, setVisibleSearch] = useState(searchItems);
  const [filtering, setFiltering] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setContinued(readContinueList().filter((item) => item.mediaType === mediaType));
      setSaved(readMyList().filter((item) => item.mediaType === mediaType));
    };
    refresh();
    window.addEventListener("strain-continue-updated", refresh);
    window.addEventListener(MY_LIST_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("strain-continue-updated", refresh);
      window.removeEventListener(MY_LIST_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [mediaType]);

  useEffect(() => {
    if (!searching || service === "all") {
      setVisibleSearch(searchItems);
      setFiltering(false);
      return;
    }
    const providers = STREAMING_SERVICES.find((item) => item.id === service)?.providers;
    if (!providers) {
      setVisibleSearch(searchItems);
      return;
    }
    let active = true;
    setFiltering(true);
    void mapLimit(searchItems, 4, async (item) => {
      try {
        return (await titleOnService(item.mediaType, item.id, providers)) ? item : null;
      } catch {
        return null;
      }
    }).then((next) => {
      if (!active) return;
      setVisibleSearch(next.filter((item): item is MediaItem => item != null));
      setFiltering(false);
    });
    return () => {
      active = false;
    };
  }, [searching, service, searchItems]);

  const continueCards: TvCard[] = continued.map((item) => ({
    key: `${item.mediaType}-${item.id}`,
    href: `${continueHref(item)}#watch`,
    title: item.title,
    posterPath: item.posterPath,
    subtitle: continueSubtitle(item),
    onRemove: () => removeContinueItem(item.mediaType, item.id),
  }));

  return (
    <main className="tv-library">
      <header className="tv-library-head">
        <h1>{label}</h1>
        <p>Search for your favorite {label.toLowerCase()}</p>
        <SearchBar mediaType={mediaType} initialQuery={query} />
        <ServiceFilter value={service} onChange={setService} />
      </header>

      {error ? <p className="tv-message">{error}</p> : null}

      {loading ? (
        <>
          <TvRowSkeleton />
          <TvRowSkeleton />
        </>
      ) : searching ? (
        filtering ? (
          <TvRowSkeleton />
        ) : visibleSearch.length === 0 ? (
          <p className="tv-message">
            No titles found
            {trimmed ? ` for “${trimmed}”` : ""}
            {service !== "all" ? " on this service" : ""}.
          </p>
        ) : (
          <TvRow title="Results" cards={visibleSearch.map(mediaToTvCard)} />
        )
      ) : (
        <>
          <TvRow title="Continue Watching" cards={continueCards} />
          <TvRow
            title="My List"
            cards={saved.map((item) => ({
              ...mediaToTvCard(myListToMedia(item)),
              onRemove: () => removeMyListItem(item.mediaType, item.id),
            }))}
          />
          {shelves
            .filter((shelf) => service === "all" || shelf.key.startsWith(`${service}-`))
            .map((shelf) => (
              <TvRow
                key={shelf.key}
                title={shelf.title}
                cards={(catalogs[shelf.key] ?? []).map(mediaToTvCard)}
                seeAllHref={shelfHref(mediaType, shelf.key)}
              />
            ))}
        </>
      )}
      {service === "all" ? children : null}
    </main>
  );
}
