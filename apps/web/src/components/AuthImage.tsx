import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { apiUrl, getToken } from "../lib/api";

export function AuthImage({
  src,
  alt,
  onClick,
}: {
  src: string;
  alt: string;
  onClick?: (objectUrl: string) => void;
}) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let objectUrl = "";
    const token = getToken();
    fetch(apiUrl(src), { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      .then((res) => {
        if (!res.ok) throw new Error("Could not load photo");
        return res.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(""));
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (!url) return <div className="skeleton" style={{ minHeight: 180 }} aria-hidden="true" />;
  return (
    <img
      src={url}
      alt={alt}
      draggable={false}
      onClick={onClick ? () => onClick(url) : undefined}
      style={onClick ? { cursor: "zoom-in" } : undefined}
    />
  );
}

export function PhotoLightbox({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" onClick={onClose}>
      <button className="lightbox-close" type="button" onClick={onClose}>
        Close
      </button>
      <img src={src} alt={alt} onClick={(event) => event.stopPropagation()} />
    </div>,
    document.body,
  );
}

export async function filesToDataUrls(files: FileList | null) {
  if (!files?.length) return [];
  return Promise.all(
    Array.from(files).map(
      (file) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        }),
    ),
  );
}
