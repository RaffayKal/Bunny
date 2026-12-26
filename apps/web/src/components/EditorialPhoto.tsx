import { useEffect, useState } from "react";
import { apiUrl, getToken } from "../lib/api";

function looksLikePlaceholder(data: Uint8ClampedArray, width: number, height: number) {
  let delta = 0;
  let samples = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const i = (y * width + x) * 4;
      const j = i + 4;
      delta += Math.abs(data[i] - data[j]) + Math.abs(data[i + 1] - data[j + 1]) + Math.abs(data[i + 2] - data[j + 2]);
      samples += 1;
    }
  }
  const avgNeighborDelta = samples ? delta / samples : 0;
  return avgNeighborDelta < 7.5;
}

async function blobIsPlaceholder(blob: Blob) {
  if (blob.type.includes("svg") || blob.size < 80) return true;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.drawImage(bitmap, 0, 0, 32, 32);
  bitmap.close();
  return looksLikePlaceholder(ctx.getImageData(0, 0, 32, 32).data, 32, 32);
}

export async function photoLooksReal(src: string) {
  if (!src || src.endsWith(".svg") || src.includes("placeholder")) return false;
  if (src.startsWith("/editorial/")) return true;
  try {
    const token = getToken();
    const res = await fetch(apiUrl(src), { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
    if (!res.ok) return false;
    return !(await blobIsPlaceholder(await res.blob()));
  } catch {
    return false;
  }
}

function matchEditorialKeywords(text: string) {
  if (!text) return "";
  if (/\b(camera|lens|electronics?|laptop|phones?|computers?|tech|pos|photography|photograph|photo)\b/.test(text)) {
    return "/editorial/camera-tech.jpg";
  }
  if (/\b(coffee|date|dating|companion)\b/.test(text) || text.includes("dinner date")) {
    return "/editorial/dating.jpg";
  }
  if (/\b(grocery|groceries|delivery|courier|errands?|shopping|pickup|car|auto|rides?)\b/.test(text)) {
    return "/editorial/groceries-errands.jpg";
  }
  if (
    /\b(yard|lawn|garden|outdoor|outdoors|patio|dining|snow)\b/.test(text) ||
    text.includes("oak dining table") ||
    text.includes("pressure washing")
  ) {
    return "/editorial/outdoor.jpg";
  }
  if (/\b(pets?|dog|cat|babysitting|childcare|senior|tutoring|fitness|care)\b/.test(text) || text.includes("meal prep")) {
    return "/editorial/care-lifestyle.jpg";
  }
  if (/\b(events?|picnic|party|wedding|music|beauty|hair|makeup|creative|catering|florals?)\b/.test(text)) {
    return "/editorial/events-creative.jpg";
  }
  if (
    /\b(cleaning|cleanup|home|repairs?|handyman|plumbing|electrical|painting|assembly|assemble|moving|move)\b/.test(text) ||
    text.includes("airbnb turnover")
  ) {
    return "/editorial/home-services.jpg";
  }
  if (/\b(chairs?|sofa|couch|armchair|lamp|furniture)\b/.test(text) || text.includes("furniture for sale")) {
    return "/editorial/marketplace.jpg";
  }
  return "";
}

export function editorialForKind(kind: "job" | "listing" | "dating", category = "", title = "") {
  if (kind === "dating") return "/editorial/dating.jpg";
  return (
    matchEditorialKeywords(title.toLowerCase()) ||
    matchEditorialKeywords(category.toLowerCase()) ||
    (kind === "listing" ? "/editorial/marketplace.jpg" : "/editorial/home-services.jpg")
  );
}

export function EditorialPhoto({
  src,
  fallback,
  alt,
}: {
  src?: string;
  fallback: string;
  alt: string;
}) {
  const [url, setUrl] = useState(fallback);

  useEffect(() => {
    let objectUrl = "";
    let cancelled = false;
    setUrl(fallback);
    if (!src || src.endsWith(".svg") || src.includes("placeholder")) return;

    if (src.startsWith("/editorial/")) {
      setUrl(src);
      return;
    }

    const token = getToken();
    fetch(apiUrl(src), { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      .then((res) => {
        if (!res.ok) throw new Error("Could not load photo");
        return res.blob();
      })
      .then(async (blob) => {
        if (cancelled) return;
        if (await blobIsPlaceholder(blob)) {
          setUrl(fallback);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setUrl(fallback);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fallback, src]);

  return <img src={url} alt={alt} />;
}
