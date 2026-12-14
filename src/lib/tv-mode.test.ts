import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  TV_BOOT_SCRIPT,
  TV_STORAGE_KEY,
  applyTvMode,
  isSmartTvUserAgent,
  resolveTvMode,
  type TvDisplaySignals,
} from "./tv-mode.ts";

const PHILIPS_SAPHI =
  "Mozilla/5.0 (Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/84.0.4147.140 Safari/537.36 OPR/46.0.2207.0 OMI/4.21.0.273.Driver.22, HbbTV/1.5.1 (+DRM; Philips; 43PUS8505/12; TPM191E_R.101.001.234.001; ; _TV_MT5806;) FVC/5.0 (Philips; com.tpv-tech.TPM191E;)";

const PHILIPS_NETTV =
  "Opera/9.80 (Linux mips; U; HbbTV/1.2.1 (; Philips; ; ; ; ) CE-HTML/1.0 NETTV/4.4.1 SmartTvA/3.0.0 Firmware/010.003.086.128 (PhilipsTV, 3.1.1,) en) Presto/2.12.407 Version/12.50";

const PHILIPS_ANDROID_TV =
  "Mozilla/5.0 (Linux; Android 11; Philips Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.4606.71 Safari/537.36";

const PHILIPS_ANDROID_MODEL =
  "Mozilla/5.0 (Linux; Android 9; Philips 55PUS7304/12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/71.0.3578.99 Mobile Safari/537.36";

const PHILIPS_DESKTOP_SPOOF =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.4606.71 Safari/537.36";

const TIZEN =
  "Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36";

const TIZEN_PHONE =
  "Mozilla/5.0 (Linux; Tizen 3.0; SAMSUNG SM-Z400) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/1.0 Mobile Safari/537.36";

const WEBOS =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/79.0.3945.79 Safari/537.36 WebAppManager";

const FIRE_TV =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7285.2877N) AppleWebKit/537.36 (KHTML, like Gecko) Silk/84.2.5 like Chrome/84.0.4147.125 Safari/537.36";

const FIRE_TABLET =
  "Mozilla/5.0 (Linux; Android 9; KFMAWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/84.2.5 like Chrome/84.0.4147.125 Safari/537.36";

const DESKTOP_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const DESKTOP_OPERA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";

const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.230 Mobile Safari/537.36";

const PHILIPS_PHONE =
  "Mozilla/5.0 (Linux; Android 8.1.0; Philips X586) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.110 Mobile Safari/537.36";

const VIDAA =
  "Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/111.0.5563.146 Safari/537.36 Model/VIDAA-TV";

const GOOGLE_TV =
  "Mozilla/5.0 (Linux; Android 14; Google TV Streamer Build/UTTK.250305.003) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.6943.137 Mobile Safari/537.36";

const TV_SCREEN: TvDisplaySignals = {
  width: 1280,
  height: 720,
  coarsePointer: true,
  hoverNone: true,
};

const MOUSE_SCREEN: TvDisplaySignals = {
  width: 1920,
  height: 1080,
  coarsePointer: false,
  hoverNone: false,
};

test("smart-TV user agents", () => {
  assert.equal(isSmartTvUserAgent(PHILIPS_SAPHI), true);
  assert.equal(isSmartTvUserAgent(PHILIPS_NETTV), true);
  assert.equal(isSmartTvUserAgent(PHILIPS_ANDROID_TV), true);
  assert.equal(isSmartTvUserAgent(PHILIPS_ANDROID_MODEL), true);
  assert.equal(isSmartTvUserAgent(TIZEN), true);
  assert.equal(isSmartTvUserAgent(WEBOS), true);
  assert.equal(isSmartTvUserAgent(FIRE_TV), true);
  assert.equal(isSmartTvUserAgent(GOOGLE_TV), true);
  assert.equal(isSmartTvUserAgent(VIDAA), true);
  assert.equal(isSmartTvUserAgent("Mozilla/5.0 HbbTV/1.5.1"), true);
  assert.equal(
    isSmartTvUserAgent("Opera/9.80 (Linux armv7l; Opera TV Store/5581) Presto/2.12.407 Version/12.50"),
    true,
  );

  assert.equal(isSmartTvUserAgent(DESKTOP_CHROME), false);
  assert.equal(isSmartTvUserAgent(DESKTOP_OPERA), false);
  assert.equal(isSmartTvUserAgent(IPHONE), false);
  assert.equal(isSmartTvUserAgent(ANDROID_PHONE), false);
  assert.equal(isSmartTvUserAgent(PHILIPS_PHONE), false);
  assert.equal(isSmartTvUserAgent(PHILIPS_DESKTOP_SPOOF), false);
  assert.equal(isSmartTvUserAgent(FIRE_TABLET), false);
  assert.equal(isSmartTvUserAgent(TIZEN_PHONE), false);
  assert.equal(isSmartTvUserAgent("Mozilla/5.0 after Chrome"), false);
});

test("resolveTvMode follows the user agent unless an override is set", () => {
  assert.equal(resolveTvMode("", PHILIPS_SAPHI), true);
  assert.equal(resolveTvMode("", PHILIPS_NETTV), true);
  assert.equal(resolveTvMode("", PHILIPS_ANDROID_TV), true);
  assert.equal(resolveTvMode("", PHILIPS_ANDROID_MODEL), true);
  assert.equal(resolveTvMode("", TIZEN), true);
  assert.equal(resolveTvMode("", WEBOS), true);
  assert.equal(resolveTvMode("", FIRE_TV), true);
  assert.equal(resolveTvMode("", DESKTOP_CHROME), false);
  assert.equal(resolveTvMode("", IPHONE), false);
  assert.equal(resolveTvMode("", ANDROID_PHONE), false);
  assert.equal(resolveTvMode("", PHILIPS_PHONE), false);
  assert.equal(resolveTvMode("", PHILIPS_DESKTOP_SPOOF), false);

  assert.equal(resolveTvMode("?tv=1", DESKTOP_CHROME), true);
  assert.equal(resolveTvMode("?tv=1", IPHONE), true);
  assert.equal(resolveTvMode("?tv=true", ANDROID_PHONE), true);
  assert.equal(resolveTvMode("?tv=0", TIZEN), false);
  assert.equal(resolveTvMode("?tv=0", PHILIPS_SAPHI), false);
  assert.equal(resolveTvMode("?tv=false", WEBOS), false);
  assert.equal(resolveTvMode("?tv=yes", TIZEN), true);
  assert.equal(resolveTvMode("?tv=yes", DESKTOP_CHROME), false);

  assert.equal(resolveTvMode("", DESKTOP_CHROME, "1"), true);
  assert.equal(resolveTvMode("", PHILIPS_ANDROID_TV, "0"), false);
  assert.equal(resolveTvMode("", VIDAA), true);
  assert.equal(resolveTvMode("", VIDAA, null, "0"), false);
  assert.equal(resolveTvMode("", WEBOS, null, "0"), true);
  assert.equal(resolveTvMode("?vidaa=0", WEBOS), false);
});

test("a desktop-like Linux TV viewport is TV mode, a normal desktop is not", () => {
  assert.equal(resolveTvMode("", PHILIPS_DESKTOP_SPOOF, null, null, TV_SCREEN), true);
  assert.equal(
    resolveTvMode("", PHILIPS_DESKTOP_SPOOF, null, null, { ...TV_SCREEN, width: 960, height: 540 }),
    true,
  );
  assert.equal(resolveTvMode("", PHILIPS_DESKTOP_SPOOF, null, null, MOUSE_SCREEN), false);
  assert.equal(
    resolveTvMode("", DESKTOP_CHROME, null, null, { ...TV_SCREEN, width: 1920, height: 1080 }),
    false,
  );
  assert.equal(resolveTvMode("", IPHONE, null, null, TV_SCREEN), false);
  assert.equal(resolveTvMode("", ANDROID_PHONE, null, null, TV_SCREEN), false);
  assert.equal(
    resolveTvMode("", PHILIPS_DESKTOP_SPOOF, null, null, {
      width: 1280,
      height: 800,
      coarsePointer: true,
      hoverNone: true,
    }),
    false,
  );
  assert.equal(resolveTvMode("", TIZEN, null, null, null), true);
  assert.equal(resolveTvMode("?tv=0", PHILIPS_DESKTOP_SPOOF, null, null, TV_SCREEN), false);
});

type BootResult = {
  tv: boolean;
  vidaa: boolean;
  local: Record<string, string>;
  session: Record<string, string>;
  memory: string;
};

function runBoot(options: {
  ua?: string;
  search?: string;
  local?: Record<string, string>;
  session?: Record<string, string>;
  width?: number;
  height?: number;
  coarse?: boolean;
  hoverNone?: boolean;
  matchMedia?: boolean;
  blockLocal?: boolean;
}): BootResult {
  const classes = new Set<string>();
  const local = new Map(Object.entries(options.local ?? {}));
  const session = new Map(Object.entries(options.session ?? {}));
  const api = (map: Map<string, string>) => ({
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  });
  const windowObj: Record<string, unknown> = {
    innerWidth: options.width ?? 1280,
    innerHeight: options.height ?? 720,
    focus() {},
  };
  if (options.matchMedia !== false) {
    windowObj.matchMedia = (query: string) => {
      if (query.indexOf("pointer") !== -1) return { matches: Boolean(options.coarse) };
      if (query.indexOf("hover") !== -1) return { matches: Boolean(options.hoverNone) };
      return { matches: false };
    };
  }
  if (options.blockLocal) {
    Object.defineProperty(windowObj, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  } else {
    windowObj.localStorage = api(local);
  }
  windowObj.sessionStorage = api(session);
  const context: Record<string, unknown> = {
    location: { search: options.search ?? "" },
    navigator: { userAgent: options.ua ?? "" },
    document: {
      documentElement: {
        classList: {
          toggle(name: string, force: boolean) {
            if (force) classes.add(name);
            else classes.delete(name);
          },
        },
      },
    },
    window: windowObj,
  };
  vm.createContext(context);
  vm.runInContext(TV_BOOT_SCRIPT, context);
  return {
    tv: classes.has("tv-mode"),
    vidaa: classes.has("vidaa-mode"),
    local: Object.fromEntries(local),
    session: Object.fromEntries(session),
    memory: String(windowObj.__STRAIN_TV__ ?? ""),
  };
}

function signalsOf(options: {
  width?: number;
  height?: number;
  coarse?: boolean;
  hoverNone?: boolean;
  matchMedia?: boolean;
}): TvDisplaySignals | null {
  if (options.matchMedia === false) return null;
  if (!options.coarse && !options.hoverNone && options.width === undefined) return null;
  return {
    width: options.width ?? 1280,
    height: options.height ?? 720,
    coarsePointer: Boolean(options.coarse),
    hoverNone: Boolean(options.hoverNone),
  };
}

test("boot script stays in ES5 and agrees with resolveTvMode", () => {
  assert.match(TV_BOOT_SCRIPT, /localStorage/);
  assert.doesNotMatch(TV_BOOT_SCRIPT, /URLSearchParams/);
  assert.doesNotMatch(TV_BOOT_SCRIPT, /=>|\bconst\b|\blet\b|\?\?|\?\./);
  new vm.Script(TV_BOOT_SCRIPT);

  const cases: Array<{ ua: string; search?: string; stored?: "1" | "0"; screen?: boolean }> = [
    { ua: PHILIPS_SAPHI },
    { ua: PHILIPS_NETTV },
    { ua: PHILIPS_ANDROID_TV },
    { ua: PHILIPS_ANDROID_MODEL },
    { ua: TIZEN },
    { ua: WEBOS },
    { ua: FIRE_TV },
    { ua: DESKTOP_CHROME },
    { ua: IPHONE },
    { ua: ANDROID_PHONE },
    { ua: PHILIPS_PHONE },
    { ua: PHILIPS_DESKTOP_SPOOF },
    { ua: PHILIPS_DESKTOP_SPOOF, screen: true },
    { ua: DESKTOP_CHROME, screen: true },
    { ua: VIDAA },
    { ua: DESKTOP_CHROME, search: "?tv=1" },
    { ua: TIZEN, search: "?tv=0" },
    { ua: IPHONE, search: "?tv=true" },
    { ua: WEBOS, search: "?tv=false" },
    { ua: DESKTOP_CHROME, stored: "1" },
    { ua: PHILIPS_SAPHI, stored: "0" },
  ];

  for (const item of cases) {
    const booted = runBoot({
      ua: item.ua,
      search: item.search ?? "",
      local: item.stored ? { [TV_STORAGE_KEY]: item.stored } : undefined,
      coarse: Boolean(item.screen),
      hoverNone: Boolean(item.screen),
      width: item.screen ? 960 : 1440,
      height: item.screen ? 540 : 900,
    });
    const expected = resolveTvMode(
      item.search ?? "",
      item.ua,
      item.stored ?? null,
      null,
      item.screen
        ? { width: 960, height: 540, coarsePointer: true, hoverNone: true }
        : { width: 1440, height: 900, coarsePointer: false, hoverNone: false },
    );
    assert.equal(booted.tv, expected, item.ua.slice(0, 80));
  }
});

test("?tv=1 sticks in localStorage and ?tv=0 sticks off", () => {
  const forced = runBoot({ ua: DESKTOP_CHROME, search: "?tv=1" });
  assert.equal(forced.tv, true);
  assert.equal(forced.local[TV_STORAGE_KEY], "1");
  assert.equal(forced.memory, "1");

  const again = runBoot({ ua: DESKTOP_CHROME, local: forced.local });
  assert.equal(again.tv, true);

  const off = runBoot({ ua: PHILIPS_SAPHI, search: "?tv=0" });
  assert.equal(off.tv, false);
  assert.equal(off.local[TV_STORAGE_KEY], "0");

  const stillOff = runBoot({ ua: PHILIPS_SAPHI, local: off.local });
  assert.equal(stillOff.tv, false);
});

test("automatic detection is not written to storage", () => {
  const detected = runBoot({ ua: TIZEN });
  assert.equal(detected.tv, true);
  assert.equal(detected.local[TV_STORAGE_KEY], undefined);
  assert.equal(detected.memory, "");
});

test("a sessionStorage override is promoted to localStorage", () => {
  const booted = runBoot({
    ua: DESKTOP_CHROME,
    session: { [TV_STORAGE_KEY]: "1" },
  });
  assert.equal(booted.tv, true);
  assert.equal(booted.local[TV_STORAGE_KEY], "1");
});

test("detection still runs when localStorage throws", () => {
  const booted = runBoot({ ua: PHILIPS_NETTV, blockLocal: true });
  assert.equal(booted.tv, true);
});

test("missing matchMedia does not throw and still honors the user agent", () => {
  assert.equal(runBoot({ ua: WEBOS, matchMedia: false }).tv, true);
  assert.equal(
    runBoot({ ua: PHILIPS_DESKTOP_SPOOF, matchMedia: false, coarse: true, hoverNone: true }).tv,
    false,
  );
  assert.equal(signalsOf({ matchMedia: false }), null);
});

test("applyTvMode stores an explicit override and not an automatic match", () => {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const classes = new Set<string>();
  const api = (map: Map<string, string>) => ({
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  });
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
  };
  Object.assign(globalThis, {
    window: {
      localStorage: api(local),
      sessionStorage: api(session),
      dispatchEvent() {},
      matchMedia() {
        return { matches: false };
      },
      innerWidth: 1280,
      innerHeight: 720,
    },
    document: {
      documentElement: {
        classList: {
          toggle(name: string, force: boolean) {
            if (force) classes.add(name);
            else classes.delete(name);
          },
        },
      },
    },
  });

  try {
    assert.equal(applyTvMode("", TIZEN), true);
    assert.equal(classes.has("tv-mode"), true);
    assert.equal(local.has(TV_STORAGE_KEY), false);

    classes.clear();
    assert.equal(applyTvMode("?tv=1", DESKTOP_CHROME), true);
    assert.equal(local.get(TV_STORAGE_KEY), "1");
    assert.equal(session.get(TV_STORAGE_KEY), "1");

    classes.clear();
    assert.equal(applyTvMode("", DESKTOP_CHROME), true);
    assert.equal(applyTvMode("?tv=0", PHILIPS_SAPHI), false);
    assert.equal(classes.has("tv-mode"), false);
    assert.equal(local.get(TV_STORAGE_KEY), "0");
  } finally {
    Object.assign(globalThis, previous);
  }
});
