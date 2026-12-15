"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MediaCard } from "@/components/media-card";
import { TvRow, mediaToTvCard, type TvCard } from "@/components/tv-row";
import { useTvMode } from "@/components/use-tv-mode";
import {
  getPerson,
  getPersonCredits,
  profileUrl,
  yearFromDate,
} from "@/lib/tmdb";
import type { PersonCredit, PersonDetails } from "@/lib/types";

function creditCards(items: PersonCredit[]): TvCard[] {
  return items.slice(0, 20).map((item) => {
    const card = mediaToTvCard(item);
    const character = item.character?.trim();
    return {
      ...card,
      subtitle: [card.subtitle, character].filter(Boolean).join(" · "),
    };
  });
}

export function PersonPage({ id }: { id: number }) {
  const tv = useTvMode();
  const [person, setPerson] = useState<PersonDetails | null>(null);
  const [credits, setCredits] = useState<PersonCredit[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0) {
      setStatus("error");
      return;
    }
    let active = true;
    setStatus("loading");
    void (async () => {
      try {
        const nextPerson = await getPerson(id);
        if (!active) return;
        if (!nextPerson) {
          setStatus("error");
          return;
        }
        const nextCredits = await getPersonCredits(id);
        if (!active) return;
        setPerson(nextPerson);
        setCredits(nextCredits);
        setStatus("ready");
      } catch {
        if (active) setStatus("error");
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  if (status === "error" || !Number.isFinite(id) || id <= 0) {
    return (
      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-16 text-center">
        <p className="text-lg text-[var(--fg)]">Cast member not found</p>
        <Link href="/" className="back-link mt-4 inline-flex text-sm text-[var(--accent)]">
          Back home
        </Link>
      </div>
    );
  }

  if (status === "loading" || !person) {
    return (
      <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <div className="h-48 animate-pulse rounded-md bg-[var(--surface)]" />
      </div>
    );
  }

  const movies = credits.filter((c) => c.mediaType === "movie");
  const shows = credits.filter((c) => c.mediaType === "tv");
  const photo = profileUrl(person.profilePath, "h632");

  const profile = (
    <>
      <Link
        href="/"
        className="back-link mb-8 inline-flex items-center gap-2 text-sm text-[var(--muted)] transition-colors hover:text-[var(--fg)]"
      >
        <ArrowLeft className="size-4" />
        Back
      </Link>

      <div className="flex flex-col gap-8 md:flex-row md:items-start">
        <div className="person-photo relative mx-auto aspect-[2/3] w-44 shrink-0 overflow-hidden bg-[var(--surface-2)] md:mx-0 md:w-56">
          {photo ? (
            <Image
              src={photo}
              alt={person.name}
              fill
              priority
              className="object-cover"
              sizes="224px"
            />
          ) : (
            <div className="flex h-full items-end p-4">
              <span className="font-[family-name:var(--font-display)] text-6xl text-[var(--line)]">
                {person.name.charAt(0)}
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 animate-rise text-center md:text-left">
          <p className="mb-2 text-xs font-medium uppercase tracking-[0.2em] text-[var(--accent)]">
            {person.knownForDepartment || "Cast"}
          </p>
          <h1 className="font-[family-name:var(--font-display)] text-4xl tracking-wide text-[var(--fg)] sm:text-5xl md:text-6xl">
            {person.name}
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-[var(--muted)] md:justify-start">
            {person.birthday ? (
              <span>Born {yearFromDate(person.birthday)}</span>
            ) : null}
            {person.placeOfBirth ? <span>{person.placeOfBirth}</span> : null}
          </div>
          {person.biography ? (
            <p className="mt-5 max-w-3xl text-[var(--muted)] leading-relaxed">
              {person.biography.length > 600
                ? `${person.biography.slice(0, 600).trim()}…`
                : person.biography}
            </p>
          ) : null}
        </div>
      </div>
    </>
  );

  return (
    <div className={tv ? "person-page mx-auto w-full max-w-6xl flex-1 px-5 py-10" : "person-page tv-library"}>
      {tv ? profile : <div className="desktop-person-hero">{profile}</div>}

      {movies.length > 0 ? (
        tv ? (
          <section className="mt-12">
            <h2 className="mb-4 font-[family-name:var(--font-display)] text-2xl tracking-wide">
              Movies
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {movies.slice(0, 20).map((item) => (
                <MediaCard key={`movie-${item.id}`} item={item} />
              ))}
            </div>
          </section>
        ) : (
          <TvRow title="Movies" cards={creditCards(movies)} />
        )
      ) : null}

      {shows.length > 0 ? (
        tv ? (
          <section className="mt-12">
            <h2 className="mb-4 font-[family-name:var(--font-display)] text-2xl tracking-wide">
              TV Series
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {shows.slice(0, 20).map((item) => (
                <MediaCard key={`tv-${item.id}`} item={item} />
              ))}
            </div>
          </section>
        ) : (
          <TvRow title="TV Series" cards={creditCards(shows)} />
        )
      ) : null}

      {movies.length === 0 && shows.length === 0 ? (
        <p className="mt-12 text-[var(--muted)]">No other titles found.</p>
      ) : null}
    </div>
  );
}
