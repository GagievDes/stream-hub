"use client";

import { useEffect, useRef, useState } from "react";
import {
  REGION_EVENT,
  WATCH_COUNTRIES,
  countryName,
  saveRegion,
  watchRegion,
} from "@/lib/categories";

export function RegionPicker() {
  const [region, setRegion] = useState("US");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setRegion(watchRegion());
    sync();
    window.addEventListener(REGION_EVENT, sync);
    return () => window.removeEventListener(REGION_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="region-picker" ref={rootRef}>
      <button
        type="button"
        className="region-picker-button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((value) => !value)}
      >
        {countryName(region)}
      </button>
      {open ? (
        <div className="region-picker-menu" role="listbox" aria-label="Streaming country">
          {WATCH_COUNTRIES.map((country) => (
            <button
              key={country.code}
              type="button"
              role="option"
              aria-selected={country.code === region}
              className={country.code === region ? "on" : undefined}
              onClick={() => {
                saveRegion(country.code);
                setRegion(country.code);
                setOpen(false);
              }}
            >
              {country.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
