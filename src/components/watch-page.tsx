"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { TvDetail } from "@/components/tv-detail";
import { useTvMode } from "@/components/use-tv-mode";
import { getCast, getDetails, getTvSeasons } from "@/lib/tmdb";
import type { CastMember, MediaDetails, MediaType, TvSeason } from "@/lib/types";

export function WatchPage({
  mediaType,
  id,
  season,
  episode,
}: {
  mediaType: MediaType;
  id: number;
  season?: number;
  episode?: number;
}) {
  const [details, setDetails] = useState<MediaDetails | null>(null);
  const [cast, setCast] = useState<CastMember[]>([]);
  const [seasons, setSeasons] = useState<TvSeason[] | undefined>(undefined);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [ready, setReady] = useState(false);
  const tv = useTvMode();

  useLayoutEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0) {
      setStatus("error");
      return;
    }

    let active = true;
    setStatus("loading");
    setDetails(null);

    void (async () => {
      try {
        const nextDetails = await getDetails(mediaType, id);
        if (!active) return;
        if (!nextDetails) {
          setStatus("error");
          return;
        }
        const [nextSeasons, nextCast] = await Promise.all([
          mediaType === "tv" ? getTvSeasons(nextDetails.id) : Promise.resolve(undefined),
          getCast(mediaType, nextDetails.id),
        ]);
        if (!active) return;
        setDetails(nextDetails);
        setSeasons(nextSeasons);
        setCast(nextCast);
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    })();

    return () => {
      active = false;
    };
  }, [mediaType, id]);

  const backHref = mediaType === "movie" ? "/movies" : "/tv";

  if (!Number.isFinite(id) || id <= 0 || status === "error") {
    return (
      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-16 text-center">
        <p className="text-lg text-[var(--fg)]">Title not found</p>
        <Link
          href={backHref}
          className="back-link mt-4 inline-flex text-sm text-[var(--accent)]"
        >
          Back to {mediaType === "movie" ? "Movies" : "TV Series"}
        </Link>
      </div>
    );
  }

  if (status === "loading" || !details) {
    if (tv) {
      return (
        <div className="tv-detail">
          <section className="tv-detail-hero tv-hero-loading" aria-hidden="true">
            <div className="tv-detail-copy">
              <div className="tv-skel tv-skel-kicker" />
              <div className="tv-skel tv-skel-title" />
              <div className="tv-skel tv-skel-text" />
              <div className="tv-skel tv-skel-buttons" />
            </div>
          </section>
        </div>
      );
    }
    return (
      <>
        <div className="tv-boot-placeholder" aria-hidden="true" />
        <div className="desktop-browse">
          <div className="tv-detail">
            <section className="tv-detail-hero tv-hero-loading" aria-hidden="true">
              <div className="tv-detail-copy">
                <div className="tv-skel tv-skel-kicker" />
                <div className="tv-skel tv-skel-title" />
                <div className="tv-skel tv-skel-text" />
                <div className="tv-skel tv-skel-buttons" />
              </div>
            </section>
          </div>
        </div>
      </>
    );
  }

  if (tv) {
    return (
      <TvDetail
        mediaType={mediaType}
        id={details.id}
        details={details}
        cast={cast}
        seasons={seasons ?? []}
        explicitSeason={season}
        explicitEpisode={episode}
        backHref={backHref}
      />
    );
  }

  if (!ready) return <div className="tv-boot-placeholder" aria-hidden="true" />;

  return (
    <div className="desktop-browse">
      <TvDetail
        desktop
        mediaType={mediaType}
        id={details.id}
        details={details}
        cast={cast}
        seasons={seasons ?? []}
        explicitSeason={season}
        explicitEpisode={episode}
        backHref={backHref}
      />
    </div>
  );
}
