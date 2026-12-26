import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { api } from "./api";

export function useDatingEnabled() {
  const [datingEnabled, setDatingEnabled] = useState(true);

  useEffect(() => {
    const refresh = () => {
      void api<{ datingEnabled?: boolean }>("/api/meta")
        .then((data) => setDatingEnabled(data.datingEnabled !== false))
        .catch(() => setDatingEnabled(true));
    };
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, []);

  return datingEnabled;
}

export function useDatingActive() {
  const [datingActive, setDatingActive] = useState(true);

  useEffect(() => {
    const refresh = () => {
      void api<{ datingActive?: boolean }>("/api/meta")
        .then((data) => setDatingActive(data.datingActive !== false))
        .catch(() => setDatingActive(true));
    };
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, []);

  return datingActive;
}
