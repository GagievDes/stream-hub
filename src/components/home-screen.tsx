"use client";

import { useLayoutEffect, useState } from "react";
import { TvHome } from "@/components/tv-home";
import { useTvMode } from "@/components/use-tv-mode";

export function HomeScreen() {
  const tv = useTvMode();
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    setReady(true);
  }, []);

  if (tv) return <TvHome />;

  /* Hold the desktop shell until mode is known so a TV boot never mounts it. */
  if (!ready) return <div className="tv-boot-placeholder" aria-hidden="true" />;

  return (
    <div className="desktop-browse">
      <TvHome />
    </div>
  );
}
