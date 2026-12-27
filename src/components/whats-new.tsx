"use client";

import { useEffect, useState } from "react";

const WHATS_NEW_KEY = "strain-stream-whats-new";
const WHATS_NEW_VERSION = "2026-12-27-catalog";

const NOTES = [
  "Choose the country for Netflix, HBO Max, and the other streaming rows.",
  "Filter Home by service, and open See all for a full row.",
  "Title pages show where a movie or series is streaming, and My List saves it on this device.",
  "Search can be limited to one service.",
  "TV libraries can browse by genre.",
];

export function WhatsNew() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(WHATS_NEW_KEY) !== WHATS_NEW_VERSION) setOpen(true);
    } catch {
      setOpen(true);
    }
  }, []);

  function close() {
    try {
      window.localStorage.setItem(WHATS_NEW_KEY, WHATS_NEW_VERSION);
    } catch {
      // Closing still hides the dialog for this visit.
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="whats-new" role="dialog" aria-modal="true" aria-labelledby="whats-new-title">
      <div className="whats-new-card">
        <p className="whats-new-kicker">What’s new</p>
        <h2 id="whats-new-title">Strain Stream update</h2>
        <ul>
          {NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <button type="button" className="tv-btn tv-btn-play" autoFocus onClick={close}>
          Got it
        </button>
      </div>
    </div>
  );
}
