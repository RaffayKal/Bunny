import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";

export type PlatformControls = {
  datingEnabled: boolean;
  datingActive: boolean;
  jobsEnabled: boolean;
  marketplaceEnabled: boolean;
  maintenanceMode: boolean;
  loaded: boolean;
};

const DEFAULT_CONTROLS: PlatformControls = {
  datingEnabled: true,
  datingActive: true,
  jobsEnabled: true,
  marketplaceEnabled: true,
  maintenanceMode: false,
  loaded: false,
};

const PlatformControlsContext = createContext<PlatformControls>(DEFAULT_CONTROLS);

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
            datingEnabled: data.datingEnabled !== false,
            datingActive: data.datingActive !== false,
            jobsEnabled: data.jobsEnabled !== false,
            marketplaceEnabled: data.marketplaceEnabled !== false,
            maintenanceMode: Boolean(data.maintenanceMode),
            loaded: true,
          });
        })
        .catch(() => {
          setControls({ ...DEFAULT_CONTROLS, loaded: true });
        });
    };
    refresh();
    window.addEventListener("bunny-meta", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("bunny-meta", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const value = useMemo(() => controls, [controls]);
  return <PlatformControlsContext.Provider value={value}>{children}</PlatformControlsContext.Provider>;
}

export function usePlatformControls() {
  return useContext(PlatformControlsContext);
}
