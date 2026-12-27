"use client";

import { useEffect, useState } from "react";
import { ServiceFilter } from "@/components/service-filter";
import Link from "next/link";
import { Info, Play } from "lucide-react";
import { TvRow, TvRowSkeleton, mediaToTvCard, type TvCard } from "@/components/tv-row";
import {
  continueHref,
  continueSubtitle,
  readContinueList,
  removeContinueItem,
  type ContinueItem,
} from "@/lib/continue-watching";
import { REGION_EVENT } from "@/lib/categories";
import { MY_LIST_EVENT, myListToMedia, readMyList, removeMyListItem } from "@/lib/my-list";
import { shelfHref, watchHref } from "@/lib/paths";
import { TV_HOME_ROWS } from "@/lib/tv-rows";
import { backdropUrl, discoverByProvider, getCatalog, getDetails, mapLimit, yearFromDate } from "@/lib/tmdb";
import type { MediaDetails, MediaItem } from "@/lib/types";

function continueCards(items: ContinueItem[]): TvCard[] {
  return items.map((item) => ({
    key: `${item.mediaType}-${item.id}`,
    href: `${continueHref(item)}#watch`,
    title: item.title,
    posterPath: item.posterPath,
    subtitle: continueSubtitle(item),
    onRemove: () => removeContinueItem(item.mediaType, item.id),
  }));
}

function pickFeatured(groups: { key: string; items: MediaItem[] }[]): MediaItem | null {
  const preferred = ["trending-movies", "popular-movies", "trending-tv", "popular-tv"];
  for (const key of preferred) {
    const items = groups.find((group) => group.key === key)?.items ?? [];
    const found = items.find((item) => item.backdropPath && item.overview);
    if (found) return found;
  }
  for (const group of groups) {
    const found = group.items.find((item) => item.backdropPath) ?? group.items[0];
    if (found) return found;
  }
  return null;
}

export function TvHome() {
  const [groups, setGroups] = useState<{ key: string; title: string; items: MediaItem[] }[] | null>(
    null,
  );
  const [featured, setFeatured] = useState<MediaItem | null>(null);
  const [details, setDetails] = useState<MediaDetails | null>(null);
  const [continued, setContinued] = useState<ContinueItem[]>([]);
  const [saved, setSaved] = useState<ReturnType<typeof readMyList>>([]);
  const [service, setService] = useState("all");
  const [regionTick, setRegionTick] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setContinued(readContinueList());
      setSaved(readMyList());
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
  }, []);

  useEffect(() => {
    const sync = () => setRegionTick((value) => value + 1);
    window.addEventListener(REGION_EVENT, sync);
    return () => window.removeEventListener(REGION_EVENT, sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setGroups([]);
    setFeatured(null);
    setFailed(false);

    void mapLimit(TV_HOME_ROWS, 6, async (row) => {
      let items: MediaItem[] = [];
      try {
        items =
          row.providerIds && row.sort
            ? await discoverByProvider(row.mediaType, row.providerIds, row.sort)
            : await getCatalog(row.mediaType, row.catalog ?? "popular");
      } catch {
        items = [];
      }
      if (cancelled) return { key: row.key, title: row.title, items };
      setGroups((current) => {
        const next = current ? [...current] : [];
        const index = next.findIndex((group) => group.key === row.key);
        const entry = { key: row.key, title: row.title, items };
        if (index >= 0) next[index] = entry;
        else next.push(entry);
        setFeatured((current) => current ?? pickFeatured(next));
        return next;
      });
      return { key: row.key, title: row.title, items };
    }).then((loaded) => {
      if (cancelled) return;
      setGroups(loaded);
      setFeatured(pickFeatured(loaded));
      setFailed(loaded.every((row) => row.items.length === 0));
    });

    return () => {
      cancelled = true;
    };
  }, [regionTick]);

  useEffect(() => {
    if (!featured) return;
    let cancelled = false;
    void getDetails(featured.mediaType, featured.id).then((next) => {
      if (!cancelled) setDetails(next);
    });
    return () => {
      cancelled = true;
    };
  }, [featured]);

  const backdrop = backdropUrl(featured?.backdropPath ?? null, "w1280");
  const year = yearFromDate(featured?.releaseDate ?? null);
  const typeLabel = featured?.mediaType === "tv" ? "Series" : "Movie";
  const href = featured ? watchHref(featured.mediaType, featured.id) : "/";
  const meta = [
    year,
    featured ? typeLabel : "",
    featured && featured.voteAverage > 0 ? featured.voteAverage.toFixed(1) : "",
    details?.runtime ? `${details.runtime} min` : "",
    ...(details?.genres.slice(0, 3) ?? []),
  ].filter(Boolean);

  return (
    <main className="tv-home">
      {groups == null || (groups.length === 0 && !featured && !failed) ? (
        <section className="tv-hero tv-hero-loading" aria-hidden="true">
          <div className="tv-hero-copy">
            <div className="tv-skel tv-skel-kicker" />
            <div className="tv-skel tv-skel-title" />
            <div className="tv-skel tv-skel-text" />
            <div className="tv-skel tv-skel-buttons" />
          </div>
        </section>
      ) : featured ? (
        <section className="tv-hero" aria-label="Featured">
          {backdrop ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="tv-hero-art" src={backdrop} alt="" />
          ) : null}
          <div className="tv-hero-shade" />
          <div className="tv-hero-copy">
            <p className="tv-hero-kicker">Featured</p>
            <h1 className="tv-hero-title">{featured.title}</h1>
            {meta.length > 0 ? <p className="tv-hero-meta">{meta.join("  ·  ")}</p> : null}
            {featured.overview ? <p className="tv-hero-overview">{featured.overview}</p> : null}
            <div className="tv-hero-actions">
              <Link href={`${href}#watch`} className="tv-btn tv-btn-play">
                <Play aria-hidden="true" />
                Play
              </Link>
              <Link href={`${href}#about`} className="tv-btn tv-btn-info">
                <Info aria-hidden="true" />
                More info
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="tv-hero tv-hero-loading">
          <div className="tv-hero-copy">
            <h1 className="tv-hero-title">Nothing to feature right now</h1>
            <p className="tv-hero-overview">
              {failed ? "Titles could not be loaded. Check the connection and try again." : ""}
            </p>
          </div>
        </section>
      )}

      <div className="tv-rows">
        <ServiceFilter value={service} onChange={setService} />
        <TvRow title="Continue Watching" cards={continueCards(continued)} />
        <TvRow
          title="My List"
          cards={saved.map((item) => ({
            ...mediaToTvCard(myListToMedia(item)),
            onRemove: () => removeMyListItem(item.mediaType, item.id),
          }))}
        />
        {groups == null || groups.length < TV_HOME_ROWS.length ? (
          <>
            <TvRowSkeleton />
            <TvRowSkeleton />
          </>
        ) : null}
        {groups == null ? null : (
          TV_HOME_ROWS.filter((row) => service === "all" || row.key.startsWith(`${service}-`)).map((row) => {
            const group = groups.find((item) => item.key === row.key);
            if (!group) return null;
            const shelfKey = row.catalog
              ? row.catalog
              : row.providerIds
                ? row.key.replace(`-${row.mediaType}-`, "-")
                : "";
            return (
              <TvRow
                key={group.key}
                title={group.title}
                cards={group.items.map(mediaToTvCard)}
                seeAllHref={shelfKey ? shelfHref(row.mediaType, shelfKey) : undefined}
              />
            );
          })
        )}
      </div>
    </main>
  );
}
