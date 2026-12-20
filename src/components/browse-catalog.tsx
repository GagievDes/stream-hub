"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TvRow, TvRowSkeleton, mediaToTvCard } from "@/components/tv-row";
import { POPULAR_WINDOWS, type PopularWindow } from "@/lib/categories";
import { discoverByGenre, getGenres, type Genre } from "@/lib/tmdb";
import { cn } from "@/lib/utils";
import type { MediaItem, MediaType } from "@/lib/types";

/** Genre browser kept from the desktop catalog, shown as a poster row. */
export function GenreShelf({ mediaType }: { mediaType: MediaType }) {
  const [genres, setGenres] = useState<Genre[]>([]);
  const [listReady, setListReady] = useState(false);
  const [genreId, setGenreId] = useState<number | null>(null);
  const [genreWindow, setGenreWindow] = useState<PopularWindow>("now");
  const [genreItems, setGenreItems] = useState<MediaItem[]>([]);
  const [genreLoading, setGenreLoading] = useState(false);
  const [genreError, setGenreError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setListReady(false);
    setGenreId(null);
    setGenres([]);
    void getGenres(mediaType)
      .then((list) => {
        if (!active) return;
        setGenres(list);
        setGenreId(list[0]?.id ?? null);
      })
      .catch(() => {
        if (active) setGenreError("Could not load categories");
      })
      .finally(() => {
        if (active) setListReady(true);
      });
    return () => {
      active = false;
    };
  }, [mediaType]);

  useEffect(() => {
    if (genreId == null) return;
    let active = true;
    setGenreLoading(true);
    setGenreError(null);
    void discoverByGenre(mediaType, genreId, genreWindow)
      .then((items) => {
        if (!active) return;
        setGenreItems(items);
      })
      .catch(() => {
        if (!active) return;
        setGenreItems([]);
        setGenreError("Could not load this category");
      })
      .finally(() => {
        if (active) setGenreLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mediaType, genreId, genreWindow]);

  const selected = genres.find((genre) => genre.id === genreId) ?? null;

  return (
    <section className="desktop-genres" aria-label="Categories">
      <h2 className="tv-row-title">Categories</h2>
      <GenreTools
        genres={genres}
        genreId={genreId}
        window={genreWindow}
        onGenre={setGenreId}
        onWindow={setGenreWindow}
      />
      {genreError ? (
        <p className="tv-message">{genreError}</p>
      ) : !listReady || genreId == null ? (
        listReady && genres.length === 0 ? (
          <p className="tv-message">No categories right now.</p>
        ) : (
          <TvRowSkeleton />
        )
      ) : genreLoading ? (
        <TvRowSkeleton />
      ) : genreItems.length === 0 ? (
        <p className="tv-message">Nothing in this category for that period.</p>
      ) : (
        <TvRow title={selected?.name ?? "Category"} cards={genreItems.map(mediaToTvCard)} />
      )}
    </section>
  );
}

function GenreTools({
  genres,
  genreId,
  window,
  onGenre,
  onWindow,
}: {
  genres: Genre[];
  genreId: number | null;
  window: PopularWindow;
  onGenre: (id: number) => void;
  onWindow: (window: PopularWindow) => void;
}) {
  const selected = genres.find((genre) => genre.id === genreId) ?? null;
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="desktop-genre-tools">
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-white/15 px-4 text-sm leading-none text-white"
        >
          {selected?.name ?? "Category"}
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
        </button>
        {open ? (
          <div
            role="listbox"
            aria-label="Categories"
            className="absolute left-0 z-30 mt-2 grid max-h-80 w-72 max-w-[calc(100vw-2.5rem)] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-white/15 bg-black/95 p-2 shadow-lg"
          >
            {genres.map((genre) => (
              <button
                key={genre.id}
                type="button"
                role="option"
                aria-selected={genre.id === genreId}
                onClick={() => {
                  onGenre(genre.id);
                  setOpen(false);
                }}
                className={cn(
                  "rounded-xl px-3 py-2 text-left text-sm",
                  genre.id === genreId
                    ? "bg-white/15 text-white"
                    : "text-white/70 hover:bg-white/10 hover:text-white",
                )}
              >
                {genre.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className="shelf-tabs is-inline" role="tablist" aria-label="Sort category">
        {POPULAR_WINDOWS.map((option) => (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={window === option.key}
            className={window === option.key ? "on" : undefined}
            onClick={() => onWindow(option.key)}
          >
            {option.title}
          </button>
        ))}
      </div>
    </div>
  );
}
