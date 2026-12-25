import { useEffect, useState } from "react";
import { apiUrl, getToken } from "../lib/api";

export function MarketplacePhoto({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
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

  if (!url) return <div className={`marketplace-photo-fallback ${className || ""}`.trim()} aria-hidden="true" />;
  return <img className={className} src={url} alt={alt} />;
}
