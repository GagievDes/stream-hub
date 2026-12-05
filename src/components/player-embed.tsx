"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PlayerControls, type PlayerServer } from "@/components/player-controls";
import { TvCueLine } from "@/components/tv-cue-line";
import { useTvMode } from "@/components/use-tv-mode";
import { fetchQualities, fetchStream, isPlaylistUrl, qualityChoices, toWebVtt, type StreamSubtitle } from "@/lib/stream-api";
import { ChevronDown } from "lucide-react";
import {
  getExpandedSeason,
  setExpandedSeason,
} from "@/lib/continue-watching";
import {
  episodeStartAt,
  MIN_RESUME_SECONDS,
  saveWatchProgress,
} from "@/lib/watch-progress";
import {
  nextTvSlot,
  readPlaybackSignal,
  shouldAdvanceEpisode,
} from "@/lib/episode-advance";
import {
  cueFont,
  parseVttCues,
  readCueSize,
  writeCueSize,
  type Cue,
  type CueSize,
} from "@/lib/tv-cues";
import {
  isRestartGlitch,
  maySwapHost,
  NEXT_EPISODE_SECONDS,
  PLAYER_SANDBOX,
  stallView,
} from "@/lib/playback-guard";
import { EMBED_SOURCES, getEmbedUrl, noteEmbedOrigin, postToEmbed } from "@/lib/vidsrc";
import type { MediaType, TvSeason } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Give a TV time to fill a buffer before the next host is tried. */
const SOURCE_WAIT_MS = 20000;
/** How often to notice a stall. The hint itself waits a few seconds. */
const STALL_POLL_MS = 1000;
/** Write resume position without redrawing the page on every tick. */
const PROGRESS_SAVE_MS = 15000;
const EMPTY_SEASONS: TvSeason[] = [];

/** webOS scrolls to the top when the episode URL changes. Hold the old position. */
function holdPageScroll(y: number) {
  const until = Date.now() + 1500;
  const guard = () => {
    if (Date.now() > until) {
      window.removeEventListener("scroll", guard);
      return;
    }
    if (Math.abs(window.scrollY - y) > 2) {
      const root = document.documentElement;
      const previous = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, y);
      root.style.scrollBehavior = previous;
    }
  };
  window.addEventListener("scroll", guard, { passive: true });
  guard();
}

function subscribeWatchHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readWatchHash() {
  return window.location.hash === "#watch";
}

function subscribeCueSize(onChange: () => void) {
  window.addEventListener("strain-cue-size", onChange);
  return () => window.removeEventListener("strain-cue-size", onChange);
}

function applySubtitle(video: HTMLVideoElement, index: number | null) {
  const elements = [...video.querySelectorAll("track")];
  for (let i = 0; i < video.textTracks.length; i += 1) {
    const wanted = elements[i]?.dataset.index;
    video.textTracks[i].mode = index != null && wanted === String(index) ? "showing" : "disabled";
  }
}

function sendSubtitle(frame: HTMLIFrameElement | null, index: number | null) {
  postToEmbed(frame, { action: "setSubtitle", index: index ?? 1000 });
}

type PlayerEmbedProps = {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  posterPath?: string | null;
  initialSeason?: number;
  initialEpisode?: number;
  seasons?: TvSeason[];
  /** Seconds to seek to once this episode actually starts. 0 starts at the beginning. */
  startAt?: number;
  onSlotChange?: (season: number, episode: number) => void;
};

export function PlayerEmbed({
  mediaType,
  tmdbId,
  title,
  posterPath = null,
  initialSeason = 1,
  initialEpisode = 1,
  seasons = EMPTY_SEASONS,
  startAt = 0,
  onSlotChange,
}: PlayerEmbedProps) {

  const seasonOptions = useMemo<TvSeason[]>(() => {
    if (seasons.length > 0) return seasons;
    return [
      {
        seasonNumber: 1,
        name: "Season 1",
        episodeCount: 1,
        episodes: [{ episodeNumber: 1, name: "Episode 1" }],
      },
    ];
  }, [seasons]);

  const [season, setSeason] = useState(() => {
    const match = seasonOptions.find((s) => s.seasonNumber === initialSeason);
    return match?.seasonNumber ?? seasonOptions[0].seasonNumber;
  });

  const defaultExpanded =
    seasonOptions.find((s) => s.seasonNumber === initialSeason)?.seasonNumber ??
    seasonOptions[0].seasonNumber;
  const [expandedSeason, setExpandedSeasonState] = useState(defaultExpanded);

  useEffect(() => {
    setExpandedSeasonState(getExpandedSeason(tmdbId, defaultExpanded));
  }, [tmdbId, defaultExpanded]);

  const episodes = useMemo(() => {
    const current =
      seasonOptions.find((s) => s.seasonNumber === season) ?? seasonOptions[0];
    return current.episodes;
  }, [season, seasonOptions]);

  const [episode, setEpisode] = useState(() => {
    const seasonMatch =
      seasonOptions.find((s) => s.seasonNumber === initialSeason) ??
      seasonOptions[0];
    const epMatch = seasonMatch.episodes.find(
      (e) => e.episodeNumber === initialEpisode,
    );
    return epMatch?.episodeNumber ?? seasonMatch.episodes[0]?.episodeNumber ?? 1;
  });

  const [sourceIndex, setSourceIndex] = useState(0);
  const [probe, setProbe] = useState(0);
  const [phase, setPhase] = useState<"idle" | "finding" | "playing" | "failed">("idle");
  const [phaseSrc, setPhaseSrc] = useState<string | null>(null);
  const [stall, setStall] = useState<"hidden" | "buffering" | "offer">("hidden");
  const [blockedNav, setBlockedNav] = useState(false);
  const [upNext, setUpNext] = useState<{
    season: number;
    episode: number;
    label: string;
    left: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [server, setServer] = useState<PlayerServer>(
    (EMBED_SOURCES[0]?.id as PlayerServer) ?? "hog_rider",
  );
  const [nativeReady, setNativeReady] = useState(false);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<StreamSubtitle[]>([]);
  const [subtitleIndex, setSubtitleIndex] = useState<number | null>(null);
  const [qualities, setQualities] = useState<
    { index: number; label: string; height: number; url?: string }[]
  >([{ index: -1, label: "Auto", height: 0 }]);
  const [qualityIndex, setQualityIndex] = useState(-1);
  const [wantCatalog, setWantCatalog] = useState(false);
  const [catalog, setCatalog] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [theater, setTheater] = useState(false);
  const [cues, setCues] = useState<Cue[]>([]);
  const cueSize = useSyncExternalStore(subscribeCueSize, readCueSize, () => "lg" as CueSize);
  const playerOpen = useSyncExternalStore(subscribeWatchHash, readWatchHash, () => false);
  const tv = useTvMode();
  const stage = tv && playerOpen;

  useLayoutEffect(() => {
    if (!stage) return;
    const y = window.scrollY;
    const button = document.querySelector<HTMLElement>(
      ".player-up-next button, .player-chrome button[aria-label='Pause'], .player-chrome button[aria-label='Play']",
    );
    try {
      button?.focus({ preventScroll: true });
    } catch {
      button?.focus();
    }
    if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  }, [season, episode, sourceIndex, stage, upNext]);

  useEffect(() => {
    if (!theater) return;
    const root = document.documentElement;
    const prevBody = document.body.style.overflow;
    const prevRoot = root.style.overflow;
    const prevScroll = root.scrollTop;
    document.body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    root.scrollTop = 0;
    return () => {
      document.body.style.overflow = prevBody;
      root.style.overflow = prevRoot;
      root.scrollTop = prevScroll;
    };
  }, [theater]);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const full =
        document.fullscreenElement === shellRef.current ||
        doc.webkitFullscreenElement === shellRef.current;
      root.classList.toggle("tv-playing", stage);
      root.classList.toggle("playback-cover", stage || theater || Boolean(full));
    };
    sync();
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    if (stage) {
      const button = document.querySelector<HTMLElement>(
        ".player-chrome button[aria-label='Pause'], .player-chrome button[aria-label='Play']",
      );
      button?.focus({ preventScroll: true });
    }
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
      root.classList.remove("tv-playing", "playback-cover");
    };
  }, [stage, theater]);
  const hlsRef = useRef<{ currentLevel: number; destroy: () => void } | null>(null);
  const playbackTimeRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const sawPlaybackRef = useRef(false);
  const loadedAtRef = useRef(0);
  const playbackAdvancedRef = useRef(false);
  const soughtKeyRef = useRef("");
  const seekTriesRef = useRef(0);
  const seekAtRef = useRef(0);
  const caughtRef = useRef("");
  const sessionRef = useRef({ key: "", position: 0 });
  const durationRef = useRef(0);
  const lastPersistAt = useRef(0);
  const lastPersistPos = useRef(0);
  const bootRef = useRef({ key: "", startAt: 0 });
  const rememberRef = useRef<(current: number, duration: number) => void>(() => {});
  const startedRef = useRef(false);
  const userPausedRef = useRef(false);
  const lastMoveAtRef = useRef(0);
  const lastMoveTimeRef = useRef(0);
  const expectLoadRef = useRef(true);
  const upNextRef = useRef(upNext);
  const onSlotChangeRef = useRef(onSlotChange);
  const advancingRef = useRef(false);
  const stickFullscreen = useRef(false);
  const pinScroll = useRef<number | null>(null);

  function shellIsFullscreen() {
    const shell = shellRef.current;
    if (!shell) return false;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return document.fullscreenElement === shell || doc.webkitFullscreenElement === shell;
  }

  function scrollToPinned() {
    const y = pinScroll.current;
    if (y == null || Math.abs(window.scrollY - y) <= 1) return;
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = "auto";
    window.scrollTo(0, y);
    root.style.scrollBehavior = previous;
  }

  function restoreFullscreen() {
    const shell = shellRef.current;
    if (!shell || !stickFullscreen.current || shellIsFullscreen()) return;
    const target = shell as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    if (!shell.requestFullscreen) {
      target.webkitRequestFullscreen?.();
      return;
    }
    void shell.requestFullscreen().catch(() => {});
  }

  function keepView(update: () => void) {
    const y = window.scrollY;
    pinScroll.current = y;
    if (shellIsFullscreen()) stickFullscreen.current = true;
    update();
    holdPageScroll(y);
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") stickFullscreen.current = false;
    };
    const onChange = () => {
      if (shellIsFullscreen()) stickFullscreen.current = true;
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  useEffect(() => {
    if (!episodes.some((e) => e.episodeNumber === episode)) {
      setEpisode(episodes[0]?.episodeNumber ?? 1);
    }
  }, [episodes, episode]);

  function selectSource(index: number) {
    const count = EMBED_SOURCES.length;
    const next = ((index % count) + count) % count;
    setSourceIndex(next);
    const id = EMBED_SOURCES[next]?.id as PlayerServer | undefined;
    if (id) setServer(id);
  }

  const src = useMemo(() => {
    const sourceId = EMBED_SOURCES[sourceIndex]?.id ?? EMBED_SOURCES[0].id;
    if (mediaType === "tv") {
      return getEmbedUrl(mediaType, tmdbId, { season, episode }, sourceId);
    }
    return getEmbedUrl(mediaType, tmdbId, undefined, sourceId);
  }, [mediaType, tmdbId, season, episode, sourceIndex]);

  useEffect(() => {
    if (mediaType !== "tv") return;
    onSlotChangeRef.current?.(season, episode);
    const y = window.scrollY;
    const url = new URL(window.location.href);
    if (url.searchParams.get("s") === String(season) && url.searchParams.get("e") === String(episode)) {
      return;
    }
    url.searchParams.set("s", String(season));
    url.searchParams.set("e", String(episode));
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", next);
    holdPageScroll(y);
  }, [mediaType, season, episode]);

  useEffect(() => {
    if (pinScroll.current == null) return;
    const restore = () => scrollToPinned();
    const frame = requestAnimationFrame(restore);
    const timer = window.setTimeout(restore, 50);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [season, episode]);

  useLayoutEffect(() => {
    scrollToPinned();
    restoreFullscreen();
  }, [src]);

  useEffect(() => {
    if (!stickFullscreen.current) return;
    const onChange = () => {
      if (!stickFullscreen.current || shellIsFullscreen()) return;
      stickFullscreen.current = false;
      const shell = shellRef.current;
      if (!shell?.requestFullscreen) return;
      void shell.requestFullscreen().then(() => {
        stickFullscreen.current = true;
      }).catch(() => {});
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    const timer = window.setTimeout(() => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, [src]);

  useEffect(() => {
    bootRef.current = {
      key: mediaType === "tv" ? `tv:${tmdbId}:${initialSeason}:${initialEpisode}` : `movie:${tmdbId}`,
      startAt,
    };
    soughtKeyRef.current = "";
    seekTriesRef.current = 0;
    seekAtRef.current = 0;
  }, [mediaType, tmdbId, initialSeason, initialEpisode, startAt]);

  useEffect(() => {
    const key = mediaType === "tv" ? `tv:${tmdbId}:${season}:${episode}` : `movie:${tmdbId}`;
    sessionRef.current = { key, position: 0 };
    durationRef.current = 0;
    lastPersistAt.current = 0;
    lastPersistPos.current = 0;
    return () => {
      const session = sessionRef.current;
      if (session.key !== key || session.position < MIN_RESUME_SECONDS) return;
      saveWatchProgress({
        mediaType,
        id: tmdbId,
        title,
        posterPath,
        season: mediaType === "tv" ? season : undefined,
        episode: mediaType === "tv" ? episode : undefined,
        position: session.position,
        duration: durationRef.current,
        seasons: seasonOptions,
      });
    };
    // seasonOptions is read from this render's closure on cleanup. Listing it
    // would reset the in-memory position whenever the parent passes a new array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, tmdbId, title, posterPath, season, episode]);

  const embedActive = !tv || stage;
  if (!embedActive) {
    if (phase !== "idle") setPhase("idle");
    if (phaseSrc !== null) setPhaseSrc(null);
  } else if (phaseSrc !== src) {
    setPhaseSrc(src);
    setPhase("finding");
    setStall("hidden");
    setBlockedNav(false);
  }

  const watchedSrcRef = useRef<string | null>(null);
  useEffect(() => {
    if (!embedActive) return;
    const srcChanged = watchedSrcRef.current !== src;
    watchedSrcRef.current = src;
    if (srcChanged) {
      startedRef.current = false;
      lastMoveAtRef.current = Date.now();
      lastMoveTimeRef.current = 0;
      expectLoadRef.current = true;
    }
    // A host that has already shown picture is never swapped because it stalled.
    if (!maySwapHost(startedRef.current)) return;
    playbackAdvancedRef.current = false;
    const timer = window.setTimeout(() => {
      if (!maySwapHost(startedRef.current)) return;
      if (sourceIndex + 1 >= EMBED_SOURCES.length) {
        setPhase("failed");
        return;
      }
      selectSource(sourceIndex + 1);
    }, SOURCE_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [src, embedActive, probe]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const view = stallView(
        Date.now() - lastMoveAtRef.current,
        startedRef.current,
        userPausedRef.current,
      );
      setStall((current) => (current === view ? current : view));
    }, STALL_POLL_MS);
    return () => window.clearInterval(timer);
  }, [src]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setNativeReady(false);
    setStreamUrl(null);
    setSubtitles([]);
    setSubtitleIndex(null);
    setQualities([{ index: -1, label: "Auto", height: 0 }]);
    setQualityIndex(-1);

    if (!wantCatalog) {
      setCatalog("idle");
      return () => {
        cancelled = true;
        controller.abort();
      };
    }

    setCatalog("loading");
    void fetchStream({
      mediaType,
      tmdbId,
      season,
      episode,
      provider: server,
      signal: controller.signal,
    })
      .then(async (stream) => {
        if (cancelled) return;
        setSubtitles(stream.subtitles);
        const choices = qualityChoices(stream.sources);
        if (choices.length > 0) {
          setStreamUrl(null);
          setQualities([{ index: -1, label: "Auto", height: 0 }, ...choices]);
          setCatalog("ready");
          return;
        }
        const playlist = stream.sources.find((source) => source.url && isPlaylistUrl(source.url))?.url ?? null;
        setStreamUrl(playlist);
        if (playlist) {
          const levels = await fetchQualities(playlist).catch(() => []);
          if (cancelled) return;
          if (levels.length > 0) {
            setQualities([{ index: -1, label: "Auto", height: 0 }, ...levels]);
          }
        }
        if (!cancelled) setCatalog("ready");
      })
      .catch((error: unknown) => {
        if (cancelled || (error instanceof DOMException && error.name === "AbortError")) return;
        setStreamUrl(null);
        setCatalog("error");
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [wantCatalog, mediaType, tmdbId, season, episode, server]);

  useEffect(() => {
    playbackTimeRef.current = 0;
  }, [src]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (typeof event.origin === "string") noteEmbedOrigin(event.origin);
      const data = event.data;
      if (!data || typeof data !== "object") return;
      const root = data as Record<string, unknown>;
      const nested =
        root.data && typeof root.data === "object"
          ? (root.data as Record<string, unknown>)
          : root;
      const current = [nested.currentTime, nested.current_time, root.currentTime].find(
        (value) => typeof value === "number",
      );
      if (typeof current !== "number") return;
      const duration = [nested.duration, root.duration].find((value) => typeof value === "number");
      rememberRef.current(current, typeof duration === "number" ? duration : 0);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!nativeReady || !video) return;
    const onTime = () => {
      rememberRef.current(video.currentTime || 0, Number.isFinite(video.duration) ? video.duration : 0);
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [nativeReady]);

  useEffect(() => {
    const selected = qualities.find((item) => item.index === qualityIndex);
    const mediaUrl = selected?.url || streamUrl;
    if (qualityIndex < 0 || !mediaUrl) {
      setNativeReady(false);
      return;
    }
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let detach: (() => void) | null = null;

    const handoff = () => {
      const resumeAt = playbackTimeRef.current;
      if (resumeAt > 1) video.currentTime = resumeAt;
      postToEmbed(frameRef.current, { action: "pause" });
      void video.play().then(() => {
        if (!cancelled) setNativeReady(true);
      }).catch(() => {
        if (!cancelled) setQualityIndex(-1);
      });
    };

    if (!isPlaylistUrl(mediaUrl)) {
      const onReady = () => handoff();
      const onError = () => {
        if (!cancelled) setQualityIndex(-1);
      };
      video.addEventListener("loadeddata", onReady);
      video.addEventListener("error", onError);
      video.src = mediaUrl;
      return () => {
        cancelled = true;
        video.removeEventListener("loadeddata", onReady);
        video.removeEventListener("error", onError);
        const at = video.currentTime;
        setNativeReady(false);
        video.pause();
        video.removeAttribute("src");
        video.load();
        if (at > 1) {
          playbackTimeRef.current = at;
          postToEmbed(frameRef.current, { action: "seek", time: at });
          postToEmbed(frameRef.current, { action: "play" });
        }
      };
    }

    void (async () => {
      try {
        const { default: Hls } = await import("hls.js");
        if (cancelled) return;
        if (!Hls.isSupported()) {
          setQualityIndex(-1);
          return;
        }

        const height = selected?.height ?? 0;
        const sortedHeights = qualities
          .map((item) => item.height)
          .filter((value) => value > 0)
          .sort((a, b) => a - b);
        const startLevel = sortedHeights.indexOf(height);
        const hls = new Hls({
          startLevel: startLevel >= 0 ? startLevel : -1,
          capLevelToPlayerSize: true,
          maxBufferLength: 30,
        });
        hlsRef.current = hls;
        detach = () => {
          hls.destroy();
          if (hlsRef.current === hls) hlsRef.current = null;
        };
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const match = hls.levels.findIndex((level) => level.height === height);
          if (match >= 0) hls.currentLevel = match;
          else if (hls.levels.length > 1 && height > 0) {
            if (!cancelled) setQualityIndex(-1);
            return;
          }
          handoff();
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || cancelled) return;
          setNativeReady(false);
          setQualityIndex(-1);
        });
        hls.loadSource(mediaUrl);
        hls.attachMedia(video);
      } catch {
        if (!cancelled) setQualityIndex(-1);
      }
    })();

    return () => {
      cancelled = true;
      const at = video.currentTime;
      detach?.();
      setNativeReady(false);
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (at > 1) {
        playbackTimeRef.current = at;
        postToEmbed(frameRef.current, { action: "seek", time: at });
        postToEmbed(frameRef.current, { action: "play" });
      }
    };
  }, [qualityIndex, streamUrl, qualities]);

  useEffect(() => {
    const video = videoRef.current;
    if (subtitleIndex == null) {
      if (video) {
        for (const node of video.querySelectorAll("track")) node.remove();
        applySubtitle(video, null);
      }
      const clear = window.setTimeout(() => setCues([]), 0);
      return () => window.clearTimeout(clear);
    }

    const track = subtitles.find((item) => item.index === subtitleIndex);
    if (!track) return;

    let cancelled = false;
    const urls: string[] = [];
    if (video) {
      for (const node of video.querySelectorAll("track")) node.remove();
    }

    void (async () => {
      try {
        const response = await fetch(track.url);
        if (!response.ok || cancelled) return;
        const vtt = toWebVtt(await response.text());
        if (cancelled) return;
        const parsed = parseVttCues(vtt);
        if (cancelled) return;
        setCues(parsed);
        if (parsed.length === 0 && tv) sendSubtitle(frameRef.current, subtitleIndex);
        if (!nativeReady || !video || tv) return;
        const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        urls.push(url);
        const element = document.createElement("track");
        element.kind = "subtitles";
        element.label = track.label;
        element.src = url;
        element.dataset.index = String(track.index);
        element.addEventListener("load", () => applySubtitle(video, subtitleIndex));
        video.appendChild(element);
        applySubtitle(video, subtitleIndex);
      } catch {
        if (!cancelled) setCues([]);
        if (!cancelled && tv) sendSubtitle(frameRef.current, subtitleIndex);
      }
    })();

    return () => {
      cancelled = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [nativeReady, subtitleIndex, subtitles, src, tv]);

  useEffect(() => {
    if (!tv || subtitleIndex == null || cues.length === 0) return;
    sendSubtitle(frameRef.current, null);
  }, [tv, subtitleIndex, cues, src]);

  useLayoutEffect(() => {
    if (stage || theater || shellIsFullscreen()) return;
    const list = listRef.current;
    if (!list) return;
    const active = list.querySelector<HTMLElement>("[data-active='true']");
    if (!active) return;
    const delta = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const hidden = delta < 0 || delta + active.offsetHeight > list.clientHeight;
    if (hidden) list.scrollTop += delta - 36;
  }, [season, episode, expandedSeason, theater, stage]);

  function toggleSeason(nextSeason: number) {
    const next = expandedSeason === nextSeason ? -1 : nextSeason;
    setExpandedSeasonState(next);
    if (next > 0) setExpandedSeason(tmdbId, next);
  }

  function onEpisodeSelect(nextSeason: number, nextEpisode: number) {
    keepView(() => {
      setNotice(null);
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      selectSource(0);
      setExpandedSeasonState(nextSeason);
      setExpandedSeason(tmdbId, nextSeason);
    });
  }

  const upcoming =
    mediaType === "tv" ? nextTvSlot(seasonOptions, season, episode) : null;

  useEffect(() => {
    if (mediaType !== "tv") return;
    sawPlaybackRef.current = false;
    loadedAtRef.current = 0;
    advancingRef.current = false;

    function onMessage(event: MessageEvent) {
      const signal = readPlaybackSignal(event.data);
      if (!signal) return;
      if (signal.kind === "progress") {
        sawPlaybackRef.current = true;
        return;
      }
      if (advancingRef.current) return;
      if (
        !shouldAdvanceEpisode({
          signal,
          slot: { season, episode },
          sawPlayback: sawPlaybackRef.current,
          loadedForMs: loadedAtRef.current
            ? Date.now() - loadedAtRef.current
            : 0,
        })
      ) {
        return;
      }

      const length = durationRef.current;
      const at = lastMoveTimeRef.current;
      if (length > 60 && at > 0 && at < length - 30) return;

      const next = nextTvSlot(seasonOptions, season, episode);
      advancingRef.current = true;
      if (!next) {
        setNotice("That was the last episode.");
        return;
      }

      const seasonMeta = seasonOptions.find(
        (item) => item.seasonNumber === next.season,
      );
      const episodeMeta = seasonMeta?.episodes.find(
        (item) => item.episodeNumber === next.episode,
      );
      const label = episodeMeta
        ? `S${next.season}:E${episodeMeta.episodeNumber} ${episodeMeta.name}`
        : `S${next.season}:E${next.episode}`;
      setNotice(null);
      setUpNext({
        season: next.season,
        episode: next.episode,
        label,
        left: NEXT_EPISODE_SECONDS,
      });
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [mediaType, season, episode, seasonOptions, tmdbId]);

  function tryNextServer() {
    playbackAdvancedRef.current = false;
    soughtKeyRef.current = "";
    seekTriesRef.current = 0;
    setBlockedNav(false);
    setStall("hidden");
    setPhase("finding");
    setProbe((current) => current + 1);
    selectSource(sourceIndex + 1);
  }

  function retrySources() {
    playbackAdvancedRef.current = false;
    soughtKeyRef.current = "";
    seekTriesRef.current = 0;
    setPhase("finding");
    setProbe((current) => current + 1);
    selectSource(0);
  }

  useEffect(() => {
    upNextRef.current = upNext;
    onSlotChangeRef.current = onSlotChange;
  });

  useEffect(() => {
    if (!upNext) return;
    const timer = window.setTimeout(() => {
      const current = upNextRef.current;
      if (!current) return;
      if (current.left <= 1) {
        setUpNext(null);
        advancingRef.current = false;
        keepView(() => {
          setNotice(null);
          setSeason(current.season);
          setEpisode(current.episode);
          selectSource(0);
          setExpandedSeasonState(current.season);
          setExpandedSeason(tmdbId, current.season);
        });
        return;
      }
      setUpNext({ ...current, left: current.left - 1 });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNext, tmdbId]);

  useEffect(() => {
    rememberRef.current = (current: number, duration: number) => {
    if (!Number.isFinite(current) || current < 0) return;
    if (Number.isFinite(duration) && duration > 1) durationRef.current = duration;
    const glitch = isRestartGlitch(sessionRef.current.position, current);
    if (!glitch) playbackTimeRef.current = current;

    if (current > 0.75 && !glitch) {
      playbackAdvancedRef.current = true;
      sawPlaybackRef.current = true;
      startedRef.current = true;
      if (current > lastMoveTimeRef.current + 0.2) {
        lastMoveTimeRef.current = current;
        lastMoveAtRef.current = Date.now();
      }
      setPhase((value) => (value === "playing" || value === "failed" ? value : "playing"));
      const pending = upNextRef.current;
      if (pending && duration > 60 && current < duration - 20) {
        advancingRef.current = false;
        setUpNext(null);
      }
    }
    if (!playbackAdvancedRef.current) return;

    const slotKey = mediaType === "tv" ? `tv:${tmdbId}:${season}:${episode}` : `movie:${tmdbId}`;
    const session = sessionRef.current;
    if (startedRef.current) {
      if (glitch || current < MIN_RESUME_SECONDS) return;
      sessionRef.current = { key: slotKey, position: current };
      const now = Date.now();
      const jumped = Math.abs(current - lastPersistPos.current) > 40;
      if (!jumped && now - lastPersistAt.current < PROGRESS_SAVE_MS) return;
      lastPersistAt.current = now;
      lastPersistPos.current = current;
      saveWatchProgress({
        mediaType,
        id: tmdbId,
        title,
        posterPath,
        season: mediaType === "tv" ? season : undefined,
        episode: mediaType === "tv" ? episode : undefined,
        position: current,
        duration: durationRef.current,
        seasons: seasonOptions,
        notify: false,
      });
      return;
    }

    let desired = 0;
    if (session.key === slotKey && session.position >= MIN_RESUME_SECONDS) {
      desired = session.position;
    } else if (bootRef.current.key === slotKey) {
      desired = bootRef.current.startAt;
    } else if (mediaType === "tv") {
      desired = episodeStartAt(tmdbId, season, episode);
    }

    const seekKey = `${src}|${slotKey}`;
    if (soughtKeyRef.current !== seekKey) {
      soughtKeyRef.current = seekKey;
      seekTriesRef.current = 0;
      seekAtRef.current = 0;
      caughtRef.current = "";
    }
    if (desired >= MIN_RESUME_SECONDS && current + 8 < desired && seekTriesRef.current < 2) {
      const now = Date.now();
      if (now - seekAtRef.current > 1600) {
        seekTriesRef.current += 1;
        seekAtRef.current = now;
        playbackTimeRef.current = desired;
        postToEmbed(frameRef.current, { action: "seek", time: desired });
        const video = videoRef.current;
        if (nativeReady && video) video.currentTime = desired;
      }
    }
    };
  });

  const player = (
    <div
      ref={shellRef}
      className={cn(
        "player-shell relative w-full overflow-hidden bg-black",
        theater && "is-theater",
        stage && "tv-stage",
        (phase === "finding" || phase === "failed") && "is-source-pending",
      )}
    >
      {upNext ? (
        <div className="player-up-next" role="status" aria-live="polite">
          <p className="player-up-next-kicker">Next episode</p>
          <p className="player-up-next-title">{upNext.label}</p>
          <p className="player-up-next-count">Playing in {upNext.left}s</p>
          <button
            type="button"
            className="tv-btn tv-btn-play"
            onClick={() => {
              const current = upNextRef.current;
              if (!current) return;
              setUpNext(null);
              advancingRef.current = false;
              keepView(() => {
                setNotice(null);
                setSeason(current.season);
                setEpisode(current.episode);
                selectSource(0);
                setExpandedSeasonState(current.season);
                setExpandedSeason(tmdbId, current.season);
              });
            }}
          >
            Play now
          </button>
        </div>
      ) : null}
      {phase === "playing" && !upNext && stall !== "hidden" ? (
        <div className="player-buffer-chip" data-buffering={stall} role="status">
          <span className="player-source-spinner player-buffer-spinner" aria-hidden="true" />
          <span>Buffering…</span>
          {stall === "offer" ? (
            <button type="button" onClick={tryNextServer}>
              Try another source
            </button>
          ) : null}
        </div>
      ) : null}
      {phase === "finding" || phase === "failed" ? (
        <div
          className="player-source-status"
          data-source-phase={phase}
          role="status"
          aria-live="polite"
        >
          {phase === "finding" ? (
            <>
              <span className="player-source-spinner" aria-hidden="true" />
              Finding best source…
            </>
          ) : (
            <>
              <p>
                {blockedNav
                  ? "The player tried to open another page. This title stayed here."
                  : "Couldn't find a working source."}
              </p>
              <button
                type="button"
                className="tv-btn tv-btn-play"
                onClick={() => {
                  setBlockedNav(false);
                  retrySources();
                }}
              >
                Try again
              </button>
              <button type="button" className="tv-btn tv-btn-info" onClick={tryNextServer}>
                Try another source
              </button>
            </>
          )}
        </div>
      ) : null}
      <video
        ref={videoRef}
        className={cn(
          "absolute inset-0 h-full w-full bg-black",
          nativeReady ? "z-[1]" : "invisible pointer-events-none",
        )}
        playsInline
        onEnded={() => {
          if (!nativeReady || mediaType !== "tv" || advancingRef.current) return;
          const next = nextTvSlot(seasonOptions, season, episode);
          advancingRef.current = true;
          if (!next) {
            setNotice("That was the last episode.");
            return;
          }
          const episodeMeta = seasonOptions
            .find((item) => item.seasonNumber === next.season)
            ?.episodes.find((item) => item.episodeNumber === next.episode);
          setUpNext({
            season: next.season,
            episode: next.episode,
            label: episodeMeta
              ? `S${next.season}:E${episodeMeta.episodeNumber} ${episodeMeta.name}`
              : `S${next.season}:E${next.episode}`,
            left: NEXT_EPISODE_SECONDS,
          });
        }}
      />
      <iframe
        ref={frameRef}
        src={blockedNav ? "about:blank" : tv && !stage ? undefined : src}
        title={`${title} player`}
        sandbox={PLAYER_SANDBOX}
        allowFullScreen
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="no-referrer"
        className={cn(
          "pointer-events-none absolute inset-0 h-full w-full border-0",
          nativeReady && "invisible",
        )}
        onLoad={() => {
          const unexpected = startedRef.current && !expectLoadRef.current;
          if (unexpected) {
            expectLoadRef.current = true;
            startedRef.current = false;
            setStall("hidden");
            setBlockedNav(true);
            setPhase("failed");
            return;
          }
          expectLoadRef.current = false;
          loadedAtRef.current = Date.now();
          if (!playbackAdvancedRef.current) sawPlaybackRef.current = false;
          if (subtitleIndex != null && !(tv && cues.length > 0)) {
            sendSubtitle(frameRef.current, subtitleIndex);
          }
        }}
      />
      {stage && cues.length > 0 ? (
        <TvCueLine
          cues={cues}
          font={cueFont(cueSize)}
          useVideo={nativeReady}
          videoRef={videoRef}
          frameRef={frameRef}
        />
      ) : null}
      <PlayerControls
        mediaKey={src}
        frameRef={frameRef}
        videoRef={videoRef}
        shellRef={shellRef}
        useVideo={nativeReady}
        subtitles={subtitles}
        subtitleIndex={subtitleIndex}
        holdPlay={phase !== "playing" || upNext != null}
        onUserPause={(paused) => {
          userPausedRef.current = paused;
          if (paused) lastMoveAtRef.current = Date.now();
        }}
        heading={
          stage ? (mediaType === "tv" ? `${title} · S${season} E${episode}` : title) : undefined
        }
        cueSize={stage ? cueSize : undefined}
        onCueSize={stage ? writeCueSize : undefined}
        onSubtitle={(index) => {
          setSubtitleIndex(index);
          if (!nativeReady && !(tv && index != null)) sendSubtitle(frameRef.current, index);
        }}
        onInspect={() => setWantCatalog(true)}
        catalog={catalog}
        qualities={qualities}
        qualityIndex={qualityIndex}
        onQuality={setQualityIndex}
        server={server}
        onServer={(next) => {
          setServer(next);
          if (next !== "auto") {
            postToEmbed(frameRef.current, { action: "setProvider", provider: next });
          }
        }}
        theater={theater}
        onTheater={() => setTheater((value) => !value)}
        onFullscreenIntent={(active) => {
          stickFullscreen.current = active;
        }}
        episodes={
          mediaType === "tv"
            ? {
                seasons: seasonOptions,
                season,
                episode,
                onSelect: onEpisodeSelect,
              }
            : null
        }
      />
    </div>
  );

  if (stage) return player;

  return (
    <div className="space-y-4">
      {mediaType === "tv" ? (
        <div className="episode-layout grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="side-panel flex max-h-[50vh] flex-col overflow-hidden lg:h-0 lg:max-h-none lg:min-h-full">
            <div className="shrink-0 border-b border-[var(--line)] bg-[var(--surface)] px-3 py-2.5">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
                Seasons & episodes
              </p>
            </div>
            <div
              ref={listRef}
              className="scroll-panel min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
              <div className="divide-y divide-[var(--line)]">
                {seasonOptions.map((s) => {
                  const open = expandedSeason === s.seasonNumber;
                  return (
                    <div key={s.seasonNumber}>
                      <button
                        type="button"
                        onClick={() => toggleSeason(s.seasonNumber)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 px-3 py-3 text-left text-sm transition-colors hover:bg-[var(--surface-2)]",
                          open || season === s.seasonNumber
                            ? "text-[var(--fg)]"
                            : "text-[var(--muted)]",
                        )}
                      >
                        <span className="font-medium">{s.name}</span>
                        <ChevronDown
                          className={cn(
                            "size-4 shrink-0 transition-transform",
                            open && "rotate-180 text-[var(--accent)]",
                          )}
                        />
                      </button>
                      {open ? (
                        <ul className="bg-[var(--bg)]/40 px-2 pb-2">
                          {s.episodes.map((ep) => {
                            const active =
                              season === s.seasonNumber &&
                              episode === ep.episodeNumber;
                            return (
                              <li key={ep.episodeNumber}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onEpisodeSelect(
                                      s.seasonNumber,
                                      ep.episodeNumber,
                                    )
                                  }
                                  data-active={active ? "true" : "false"}
                                  className={cn(
                                    "mb-1 w-full rounded-xl px-2.5 py-2 text-left text-sm transition-colors",
                                    active
                                      ? "bg-white/15 text-white"
                                      : "text-white/55 hover:bg-white/10 hover:text-white",
                                  )}
                                >
                                  <span className="font-medium">
                                    {ep.episodeNumber}.
                                  </span>{" "}
                                  <span className="line-clamp-2">{ep.name}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
          <div className="min-w-0">{player}</div>
        </div>
      ) : (
        player
      )}

      {mediaType === "tv" ? (
        <p className="text-sm text-[var(--muted)]">
          {notice ??
            (upcoming
              ? "The next episode starts when this one ends. A finished season continues at episode 1."
              : "This is the last episode.")}
        </p>
      ) : null}

      <div className="player-actions flex flex-wrap items-center justify-end gap-3 text-sm">
        {upcoming ? (
          <button
            type="button"
            onClick={() => onEpisodeSelect(upcoming.season, upcoming.episode)}
            className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs text-white transition-colors hover:border-white hover:bg-white/15"
          >
            Next episode
          </button>
        ) : null}
        <button
          type="button"
          onClick={tryNextServer}
          className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs text-white transition-colors hover:border-white hover:bg-white/15"
        >
          Still not playing? Try {EMBED_SOURCES[(sourceIndex + 1) % EMBED_SOURCES.length]?.label ?? "another server"}
        </button>
      </div>
    </div>
  );
}
