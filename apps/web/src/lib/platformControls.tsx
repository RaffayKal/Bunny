import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import { BUNNY_DATA_EVENT, BUNNY_META_EVENT, type BunnyMetaDetail } from "./liveSync";

export type PlatformControls = {
  datingEnabled: boolean;
  datingActive: boolean;
  jobsEnabled: boolean;
  marketplaceEnabled: boolean;
  maintenanceMode: boolean;
  loaded: boolean;
};

const DEFAULT_CONTROLS: PlatformControls = {
  datingEnabled: false,
  datingActive: false,
  jobsEnabled: true,
  marketplaceEnabled: true,
  maintenanceMode: false,
  loaded: false,
};

const PlatformControlsContext = createContext<PlatformControls>(DEFAULT_CONTROLS);

function controlsFromMeta(data: BunnyMetaDetail): Omit<PlatformControls, "loaded"> {
  return {
    datingEnabled: data.datingEnabled !== false,
    datingActive: data.datingActive !== false,
    jobsEnabled: data.jobsEnabled !== false,
    marketplaceEnabled: data.marketplaceEnabled !== false,
    maintenanceMode: Boolean(data.maintenanceMode),
  };
}

export function PlatformControlsProvider({ children }: { children: ReactNode }) {
  const [controls, setControls] = useState<PlatformControls>(DEFAULT_CONTROLS);

  useEffect(() => {
    const refresh = () => {
      void api<{
        datingEnabled?: boolean;
        datingActive?: boolean;
        jobsEnabled?: boolean;
        marketplaceEnabled?: boolean;
        maintenanceMode?: boolean;
      }>("/api/meta")
        .then((data) => {
          setControls({
            ...controlsFromMeta(data),
            loaded: true,
          });
        })
        .catch(() => {
          setControls({ ...DEFAULT_CONTROLS, loaded: true });
        });
    };
    const onMeta = (event: Event) => {
      const detail = (event as CustomEvent<BunnyMetaDetail>).detail;
      if (detail && typeof detail === "object") {
        setControls((current) => ({
          ...current,
          datingEnabled: detail.datingEnabled ?? current.datingEnabled,
          datingActive: detail.datingActive ?? current.datingActive,
          jobsEnabled: detail.jobsEnabled ?? current.jobsEnabled,
          marketplaceEnabled: detail.marketplaceEnabled ?? current.marketplaceEnabled,
          maintenanceMode: detail.maintenanceMode ?? current.maintenanceMode,
          loaded: true,
        }));
      }
      refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "hidden") return;
      refresh();
    };
    refresh();
    window.addEventListener(BUNNY_META_EVENT, onMeta);
    window.addEventListener(BUNNY_DATA_EVENT, refresh);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener(BUNNY_META_EVENT, onMeta);
      window.removeEventListener(BUNNY_DATA_EVENT, refresh);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const value = useMemo(() => controls, [controls]);
  return <PlatformControlsContext.Provider value={value}>{children}</PlatformControlsContext.Provider>;
}

export function usePlatformControls() {
  return useContext(PlatformControlsContext);
}
