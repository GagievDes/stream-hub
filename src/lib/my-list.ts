import type { MediaItem, MediaType } from "@/lib/types";

export const MY_LIST_KEY = "strain-stream-my-list";
export const MY_LIST_EVENT = "strain-mylist-updated";

export type MyListItem = {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath: string | null;
  releaseDate: string | null;
  voteAverage: number;
  addedAt: number;
};

function canUseStorage() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function readMyList(): MyListItem[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(MY_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MyListItem[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "number" && item.title)
      .sort((a, b) => b.addedAt - a.addedAt);
  } catch {
    return [];
  }
}

function writeMyList(items: MyListItem[]) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(MY_LIST_KEY, JSON.stringify(items.slice(0, 80)));
  window.dispatchEvent(new Event(MY_LIST_EVENT));
}

export function isOnMyList(mediaType: MediaType, id: number): boolean {
  return readMyList().some((item) => item.mediaType === mediaType && item.id === id);
}

export function toggleMyList(item: MediaItem) {
  const list = readMyList();
  const exists = list.some((entry) => entry.mediaType === item.mediaType && entry.id === item.id);
  if (exists) {
    writeMyList(list.filter((entry) => !(entry.mediaType === item.mediaType && entry.id === item.id)));
    return false;
  }
  writeMyList([
    {
      mediaType: item.mediaType,
      id: item.id,
      title: item.title,
      posterPath: item.posterPath,
      releaseDate: item.releaseDate,
      voteAverage: item.voteAverage,
      addedAt: Date.now(),
    },
    ...list,
  ]);
  return true;
}

export function removeMyListItem(mediaType: MediaType, id: number) {
  writeMyList(readMyList().filter((item) => !(item.mediaType === mediaType && item.id === id)));
}

export function myListToMedia(item: MyListItem): MediaItem {
  return {
    id: item.id,
    title: item.title,
    overview: "",
    posterPath: item.posterPath,
    backdropPath: null,
    releaseDate: item.releaseDate,
    voteAverage: item.voteAverage,
    mediaType: item.mediaType,
  };
}
