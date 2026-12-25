import { useState, type PointerEvent } from "react";
import type { DatingPhotoDto } from "@bunny/shared";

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
  onSwipe,
}: {
  photos: DatingPhotoDto[];
  alt: string;
  name?: string;
  tall?: boolean;
  onSwipe?: (direction: "left" | "right") => void;
}) {
  const [index, setIndex] = useState(0);
  const [dragX, setDragX] = useState(0);
  const current = photos[index] || photos[0];

  function show(next: number) {
    if (!photos.length) return;
    setIndex((next + photos.length) % photos.length);
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = Number(event.currentTarget.dataset.startX || 0);
    const delta = event.clientX - start;
    setDragX(0);
    if (Math.abs(delta) > 70 && onSwipe) {
      onSwipe(delta < 0 ? "left" : "right");
      return;
    }
    if (Math.abs(delta) < 12) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const tapX = event.clientX - bounds.left;
      show(tapX < bounds.width / 2 ? index - 1 : index + 1);
    }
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
      style={{ transform: dragX ? `translateX(${dragX}px) rotate(${dragX / 40}deg)` : undefined }}
      onPointerDown={(event) => {
        event.currentTarget.dataset.startX = String(event.clientX);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const start = Number(event.currentTarget.dataset.startX || 0);
        setDragX(event.clientX - start);
      }}
      onPointerUp={onPointerUp}
    >
      <div className="dating-photo-progress">
        {photos.map((photo, photoIndex) => (
          <span key={photo.id} className={photoIndex === index ? "active" : photoIndex < index ? "seen" : ""} />
        ))}
      </div>
      <img src={current.url} alt={alt} draggable={false} />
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
