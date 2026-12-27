"use client";

import { STREAMING_SERVICES } from "@/lib/categories";

export function ServiceFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="service-filter" role="toolbar" aria-label="Streaming service">
      <button type="button" className={value === "all" ? "on" : undefined} onClick={() => onChange("all")}>
        All
      </button>
      {STREAMING_SERVICES.map((service) => (
        <button
          key={service.id}
          type="button"
          className={value === service.id ? "on" : undefined}
          onClick={() => onChange(service.id)}
        >
          {service.name}
        </button>
      ))}
    </div>
  );
}
