import { useState, type PointerEvent } from "react";
import type { DatingPhotoDto } from "@bunny/shared";
import { AuthImage } from "./AuthImage";

function initialsFor(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function DatingPhotoCarousel({
  photos,
  alt,
  name = "",
  tall = false,
}: {
  photos: DatingPhotoDto[];
  alt: string;
  name?: string;
  tall?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const current = photos[index] || photos[0];

  function show(next: number) {
    if (!photos.length) return;
    setIndex((next + photos.length) % photos.length);
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = Number(event.currentTarget.dataset.startX || 0);
    const delta = event.clientX - start;
    if (Math.abs(delta) > 18) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const tapX = event.clientX - bounds.left;
    show(tapX < bounds.width / 2 ? index - 1 : index + 1);
  }

  if (!current) {
    return (
      <div className={`dating-photo empty mesh ${tall ? "tall" : ""}`}>
        <span>{initialsFor(name || alt) || "B"}</span>
      </div>
    );
  }

  return (
    <div
      className={`dating-photo ${tall ? "tall" : ""}`}
      onPointerDown={(event) => {
        event.currentTarget.dataset.startX = String(event.clientX);
      }}
      onPointerUp={onPointerUp}
    >
      <div className="dating-photo-progress">
        {photos.map((photo, photoIndex) => (
          <span key={photo.id} className={photoIndex === index ? "active" : photoIndex < index ? "seen" : ""} />
        ))}
      </div>
      <AuthImage src={current.url} alt={alt} />
      {photos.length > 1 && (
        <>
          <button
            type="button"
            className="dating-photo-nav prev"
            onClick={(event) => {
              event.stopPropagation();
              show(index - 1);
            }}
            aria-label="Previous photo"
          >
            ‹
          </button>
          <button
            type="button"
            className="dating-photo-nav next"
            onClick={(event) => {
              event.stopPropagation();
              show(index + 1);
            }}
            aria-label="Next photo"
          >
            ›
          </button>
        </>
      )}
    </div>
  );
}
