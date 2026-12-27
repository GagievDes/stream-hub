import type { Metadata } from "next";
import { Suspense } from "react";
import { ShelfPage } from "@/components/shelf-page";

export const metadata: Metadata = {
  title: "See all",
};

export default function ShelfRoute() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
          <div className="h-12 animate-pulse rounded-md bg-[var(--surface)]" />
        </div>
      }
    >
      <ShelfPage />
    </Suspense>
  );
}
