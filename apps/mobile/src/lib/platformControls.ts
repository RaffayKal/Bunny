import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { api } from "./api";

export function useDatingEnabled() {
  const [datingEnabled, setDatingEnabled] = useState(false);

  useEffect(() => {
    const refresh = () => {
      void api<{ datingEnabled?: boolean }>("/api/meta")
        .then((data) => setDatingEnabled(data.datingEnabled === true))
        .catch(() => setDatingEnabled(false));
    };
    refresh();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => sub.remove();
  }, []);

  return datingEnabled;
}
