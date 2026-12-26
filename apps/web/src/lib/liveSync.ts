import { useEffect, useRef, type MutableRefObject } from "react";

export const BUNNY_DATA_EVENT = "bunny-data";
export const BUNNY_META_EVENT = "bunny-meta";

export type BunnyMetaDetail = {
  datingEnabled?: boolean;
  datingActive?: boolean;
  jobsEnabled?: boolean;
  marketplaceEnabled?: boolean;
  maintenanceMode?: boolean;
};

export function notifyLiveData() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(BUNNY_DATA_EVENT));
}

export function notifyPlatformControls(detail?: BunnyMetaDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(BUNNY_META_EVENT, { detail }));
}

export function isCurrentLoad(loadSeqRef: MutableRefObject<number>, seq: number) {
  return seq === loadSeqRef.current;
}

export function useLiveReload(reload: () => void) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    const refresh = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      reloadRef.current();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(BUNNY_DATA_EVENT, refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(BUNNY_DATA_EVENT, refresh);
    };
  }, []);
}
