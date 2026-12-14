export const TV_STORAGE_KEY = "strain-tv";
export const VIDAA_STORAGE_KEY = "strain-vidaa";
export const TV_CHANGE_EVENT = "strain-tv-change";

/**
 * Tokens real TV browsers send. Philips Saphi / NetTV does not say webOS:
 * it sends HbbTV, NETTV, Opera TV's OMI token, or a Philips model (PUS, TPM).
 * OPR alone is desktop Opera, so it is intentionally absent.
 */
const SMART_TV_UA_SOURCE = [
  "Smart-?TV",
  "Tizen",
  "Web0S",
  "webOS",
  "NetCast",
  "NETTV",
  "HbbTV",
  "Saphi",
  "PhilipsTV",
  "Opera\\s+TV",
  "OMI/",
  "SmartTvA",
  "Android\\s+TV",
  "Google\\s*TV",
  "BRAVIA",
  "Fire\\s*TV",
  "CrKey",
  "Apple\\s*TV",
  "Viera",
  "Philips[^)]{0,48}\\bTV\\b",
  "(?:^|[^A-Za-z])PUS\\d",
  "(?:^|[^A-Za-z])TPM\\d{3}",
  "_TV_",
].join("|");

const SMART_TV_UA = new RegExp(SMART_TV_UA_SOURCE, "i");
/** Fire TV model codes (AFTMM, AFTKA, …). Case-sensitive so the word "after" does not match. */
const AFT_UA = /\bAFT[B-Z0-9][A-Z0-9]*\b/;
const VIDAA_UA = /VIDAA/i;
const PHILIPS_UA = /Philips/i;
const MOBILE_UA = /Mobile/i;
const TIZEN_UA = /Tizen/i;
const TIZEN_TV_UA = /Smart-?TV/i;

/** Phones, tablets, and desktop OSes. The display heuristic must not treat these as a TV. */
const DISPLAY_BLOCK_UA_SOURCE =
  "Android|CrOS|iPhone|iPod|iPad|Mobile|Windows|Macintosh|IEMobile";
const DISPLAY_LINUX_UA_SOURCE = "Linux|X11";
const DISPLAY_BLOCK_UA = new RegExp(DISPLAY_BLOCK_UA_SOURCE, "i");
const DISPLAY_LINUX_UA = new RegExp(DISPLAY_LINUX_UA_SOURCE, "i");

const POINTER_QUERY = "(pointer: coarse), (pointer: none)";
const HOVER_QUERY = "(hover: none)";
const ANY_HOVER_QUERY = "(any-hover: none)";

/** Long side of a 960×540 TV viewport, the smallest size we treat as a set. */
const TV_LONG_MIN = 960;
/** Short side. Slightly under 540 so a browser chrome bar can eat a few pixels. */
const TV_SHORT_MIN = 480;
/** Just above 16:10 (1.6), so a normal tablet does not qualify. */
const TV_RATIO_MIN = 1.66;
/** Allows a 16:9 viewport with a bit of browser chrome. */
const TV_RATIO_MAX = 2.05;

const TV_MEMORY_KEY = "__STRAIN_TV__";
const VIDAA_MEMORY_KEY = "__STRAIN_VIDAA__";

type Flag = "1" | "0" | null;
type MemoryKey = typeof TV_MEMORY_KEY | typeof VIDAA_MEMORY_KEY;

type TvWindow = Window & {
  [TV_MEMORY_KEY]?: string;
  [VIDAA_MEMORY_KEY]?: string;
};

export type TvDisplaySignals = {
  width: number;
  height: number;
  coarsePointer: boolean;
  hoverNone: boolean;
};

function queryFlag(search: string, name: string): Flag {
  const value = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  ).get(name);
  if (value === "1" || value === "true") return "1";
  if (value === "0" || value === "false") return "0";
  return null;
}

function memoryFlag(key: MemoryKey): Flag {
  if (typeof window === "undefined") return null;
  const value = (window as TvWindow)[key];
  return value === "1" || value === "0" ? value : null;
}

function browserStorage(kind: "localStorage" | "sessionStorage"): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window[kind];
  } catch {
    return null;
  }
}

function storageGet(storage: Storage | null, key: string): Flag {
  if (!storage) return null;
  try {
    const stored = storage.getItem(key);
    if (stored === "1" || stored === "0") return stored;
  } catch {
    // Some embedded webviews block storage.
  }
  return null;
}

function storageSet(storage: Storage | null, key: string, flag: Flag) {
  if (!storage) return;
  try {
    if (flag) storage.setItem(key, flag);
    else storage.removeItem(key);
  } catch {
    // The in-memory flag still covers this document.
  }
}

function readFlag(storageKey: string, memoryKey: MemoryKey): Flag {
  const local = storageGet(browserStorage("localStorage"), storageKey);
  if (local) return local;
  const session = storageGet(browserStorage("sessionStorage"), storageKey);
  if (session) return session;
  return memoryFlag(memoryKey);
}

export function readTvFlag(): Flag {
  return readFlag(TV_STORAGE_KEY, TV_MEMORY_KEY);
}

export function readVidaaFlag(): Flag {
  return readFlag(VIDAA_STORAGE_KEY, VIDAA_MEMORY_KEY);
}

function remember(storageKey: string, memoryKey: MemoryKey, flag: Flag) {
  if (typeof window === "undefined") return;
  (window as TvWindow)[memoryKey] = flag ?? "";
  storageSet(browserStorage("localStorage"), storageKey, flag);
  storageSet(browserStorage("sessionStorage"), storageKey, flag);
}

/** TV markers other than VIDAA. VIDAA is applied separately so ?vidaa=0 can opt out. */
function matchesNonVidaaTv(userAgent: string): boolean {
  const ua = userAgent || "";
  if (AFT_UA.test(ua)) return true;
  if (TIZEN_UA.test(ua) && MOBILE_UA.test(ua) && !TIZEN_TV_UA.test(ua)) return false;
  if (SMART_TV_UA.test(ua)) return true;
  if (PHILIPS_UA.test(ua) && !MOBILE_UA.test(ua)) return true;
  return false;
}

/**
 * True for a smart-TV browser user agent.
 * Tizen phones include "Tizen" and "Mobile" and are excluded.
 * A Philips device name without "Mobile" is a TV webview; Philips phones send Mobile.
 */
export function isSmartTvUserAgent(userAgent: string): boolean {
  const ua = userAgent || "";
  return matchesNonVidaaTv(ua) || VIDAA_UA.test(ua);
}

/**
 * Philips (and some other) TV browsers impersonate desktop Chrome on Linux and
 * omit every TV token. A remote has no hover and a coarse or missing pointer,
 * and the viewport is 16:9. Phones, tablets, and Windows/Mac desktops are excluded.
 */
export function isTvShapedDisplay(
  userAgent: string,
  signals: TvDisplaySignals | null | undefined,
): boolean {
  if (!signals?.coarsePointer || !signals.hoverNone) return false;
  const ua = userAgent || "";
  if (DISPLAY_BLOCK_UA.test(ua)) return false;
  if (!DISPLAY_LINUX_UA.test(ua)) return false;
  const longSide = Math.max(signals.width, signals.height);
  const shortSide = Math.min(signals.width, signals.height);
  if (longSide < TV_LONG_MIN || shortSide < TV_SHORT_MIN) return false;
  const ratio = longSide / shortSide;
  return ratio >= TV_RATIO_MIN && ratio <= TV_RATIO_MAX;
}

export function readTvDisplaySignals(): TvDisplaySignals | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  try {
    const coarsePointer = window.matchMedia(POINTER_QUERY).matches;
    const hoverNone =
      window.matchMedia(HOVER_QUERY).matches && window.matchMedia(ANY_HOVER_QUERY).matches;
    return {
      width: window.innerWidth || 0,
      height: window.innerHeight || 0,
      coarsePointer,
      hoverNone,
    };
  } catch {
    return null;
  }
}

/** Hisense VIDAA (and other VIDAA sets) get the TV layout plus their own remote map. */
export function resolveVidaaMode(
  search: string,
  userAgent: string,
  stored: Flag = null,
): boolean {
  const query = queryFlag(search, "vidaa");
  if (query === "1") return true;
  if (query === "0") return false;
  if (stored === "1") return true;
  if (stored === "0") return false;
  return VIDAA_UA.test(userAgent);
}

export function resolveTvMode(
  search: string,
  userAgent: string,
  stored: Flag = null,
  storedVidaa: Flag = null,
  signals: TvDisplaySignals | null = null,
): boolean {
  const tv = queryFlag(search, "tv");
  const vidaa = queryFlag(search, "vidaa");
  if (tv === "1") return true;
  if (tv === "0") return false;
  if (vidaa === "1") return true;
  if (vidaa === "0") return false;
  if (stored === "1") return true;
  if (stored === "0") return false;
  if (storedVidaa === "1") return true;
  if (matchesNonVidaaTv(userAgent)) return true;
  if (storedVidaa === "0") return false;
  if (VIDAA_UA.test(userAgent)) return true;
  return isTvShapedDisplay(userAgent, signals);
}

/** Apply the TV / VIDAA classes. Only an explicit ?tv= / ?vidaa= choice is stored. */
export function applyTvMode(
  search: string,
  userAgent: string,
  signals?: TvDisplaySignals | null,
): boolean {
  const stored = readTvFlag();
  const storedVidaa = readVidaaFlag();
  const display = signals === undefined ? readTvDisplaySignals() : signals;
  const tvQuery = queryFlag(search, "tv");
  const vidaaQuery = queryFlag(search, "vidaa");
  const vidaaOn = resolveVidaaMode(search, userAgent, storedVidaa);
  const on = resolveTvMode(search, userAgent, stored, storedVidaa, display);

  const nextTv: Flag = tvQuery
    ? tvQuery
    : vidaaQuery === "1"
      ? "1"
      : vidaaQuery === "0"
        ? "0"
        : stored === "1" || stored === "0"
          ? stored
          : null;
  if (nextTv) remember(TV_STORAGE_KEY, TV_MEMORY_KEY, nextTv);

  const nextVidaa: Flag = vidaaQuery
    ? vidaaQuery
    : storedVidaa === "1" || storedVidaa === "0"
      ? storedVidaa
      : null;
  if (nextVidaa) remember(VIDAA_STORAGE_KEY, VIDAA_MEMORY_KEY, nextVidaa);

  document.documentElement.classList.toggle("tv-mode", on);
  document.documentElement.classList.toggle("vidaa-mode", on && vidaaOn);
  window.dispatchEvent(new Event(TV_CHANGE_EVENT));
  return on;
}

export function isTvBackKey(event: KeyboardEvent): boolean {
  return (
    event.keyCode === 461 ||
    event.key === "Back" ||
    event.key === "XF86Back" ||
    event.key === "GoBack" ||
    event.key === "BrowserBack"
  );
}

/** VIDAA Back is Backspace (8). Some sets also send the webOS-style 461 code. */
export function isVidaaBackKey(event: KeyboardEvent): boolean {
  return event.keyCode === 8 || event.key === "Backspace" || isTvBackKey(event);
}

export type VidaaMediaAction = "play" | "pause" | "toggle";

export function vidaaMediaAction(event: KeyboardEvent): VidaaMediaAction | null {
  if (event.key === "MediaPlay" || event.keyCode === 415) return "play";
  if (event.key === "MediaPause" || event.keyCode === 19) return "pause";
  if (event.key === "MediaPlayPause" || event.keyCode === 179) return "toggle";
  return null;
}

/**
 * Runs from `<head>` before first paint. Keep this in sync with
 * `resolveTvMode` / `resolveVidaaMode` / `applyTvMode` — it cannot import them.
 * The script is ES5 on purpose: older TV browsers never run the Next.js bundle,
 * but they can still receive the `tv-mode` class from this block.
 */
export const TV_BOOT_SCRIPT = `(function(){try{var tvKey=${JSON.stringify(TV_STORAGE_KEY)};var vidaaKey=${JSON.stringify(VIDAA_STORAGE_KEY)};function flag(name){var search=location.search||"";var match=new RegExp("[?&]"+name+"=([^&#]*)").exec(search);if(!match)return "";var value=match[1]||"";try{value=decodeURIComponent(value.replace(/\\+/g," "))}catch(err){}if(value==="1"||value==="true")return "1";if(value==="0"||value==="false")return "0";return ""}function readStore(store,key){if(!store)return "";try{var value=store.getItem(key)||"";return value==="1"||value==="0"?value:""}catch(err){return ""}}function writeStore(store,key,value){if(!store)return;try{if(value==="1"||value==="0")store.setItem(key,value);else store.removeItem(key)}catch(err){}}var local=null;var session=null;try{local=window.localStorage}catch(err){}try{session=window.sessionStorage}catch(err){}var tv=flag("tv");var vidaa=flag("vidaa");var localTv=readStore(local,tvKey);var sessionTv=readStore(session,tvKey);var storedTv=localTv||sessionTv;var localVidaa=readStore(local,vidaaKey);var sessionVidaa=readStore(session,vidaaKey);var storedVidaa=localVidaa||sessionVidaa;var ua=navigator.userAgent||"";var smartRe=new RegExp(${JSON.stringify(SMART_TV_UA_SOURCE)},"i");var blockRe=new RegExp(${JSON.stringify(DISPLAY_BLOCK_UA_SOURCE)},"i");var linuxRe=new RegExp(${JSON.stringify(DISPLAY_LINUX_UA_SOURCE)},"i");function smartTv(agent){if(/\\bAFT[B-Z0-9][A-Z0-9]*\\b/.test(agent))return true;if(/Tizen/i.test(agent)&&/Mobile/i.test(agent)&&!/Smart-?TV/i.test(agent))return false;if(smartRe.test(agent))return true;if(/Philips/i.test(agent)&&!/Mobile/i.test(agent))return true;return false}function tvDisplay(agent){try{if(blockRe.test(agent))return false;if(!linuxRe.test(agent))return false;if(!window.matchMedia)return false;var coarse=window.matchMedia(${JSON.stringify(POINTER_QUERY)}).matches;if(!coarse)return false;var hoverNone=window.matchMedia(${JSON.stringify(HOVER_QUERY)}).matches&&window.matchMedia(${JSON.stringify(ANY_HOVER_QUERY)}).matches;if(!hoverNone)return false;var w=window.innerWidth||0;var h=window.innerHeight||0;var longSide=w>h?w:h;var shortSide=w>h?h:w;if(longSide<${TV_LONG_MIN}||shortSide<${TV_SHORT_MIN})return false;var ratio=longSide/shortSide;return ratio>=${TV_RATIO_MIN}&&ratio<=${TV_RATIO_MAX}}catch(err){return false}}var vidaaUa=/VIDAA/i.test(ua);var vidaaOn=vidaa==="1"||(!vidaa&&(storedVidaa==="1"||(!storedVidaa&&vidaaUa)));if(vidaa==="0")vidaaOn=false;var on;if(tv==="1")on=true;else if(tv==="0"||vidaa==="0")on=false;else if(vidaa==="1")on=true;else if(storedTv==="1")on=true;else if(storedTv==="0")on=false;else if(storedVidaa==="1")on=true;else if(smartTv(ua))on=true;else if(storedVidaa==="0")on=false;else if(vidaaUa)on=true;else on=tvDisplay(ua);var explicitTv=tv||(vidaa==="1"?"1":vidaa==="0"?"0":"");var nextTv=explicitTv||storedTv;if(nextTv==="1"||nextTv==="0"){if(explicitTv||localTv!==nextTv)writeStore(local,tvKey,nextTv);if(explicitTv||sessionTv!==nextTv)writeStore(session,tvKey,nextTv);window.${TV_MEMORY_KEY}=nextTv}var nextVidaa=vidaa||storedVidaa;if(nextVidaa==="1"||nextVidaa==="0"){if(vidaa||localVidaa!==nextVidaa)writeStore(local,vidaaKey,nextVidaa);if(vidaa||sessionVidaa!==nextVidaa)writeStore(session,vidaaKey,nextVidaa);window.${VIDAA_MEMORY_KEY}=nextVidaa}document.documentElement.classList.toggle("tv-mode",on);document.documentElement.classList.toggle("vidaa-mode",on&&vidaaOn);if(on){try{window.focus()}catch(err){}}}catch(err){}})();`;
