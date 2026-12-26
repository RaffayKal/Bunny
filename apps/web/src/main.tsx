import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { LocationProvider } from "./lib/location";
import { PlatformControlsProvider } from "./lib/platformControls";
import { ToastProvider } from "./lib/toast";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <LocationProvider>
          <PlatformControlsProvider>
            <ToastProvider>
              <App />
            </ToastProvider>
          </PlatformControlsProvider>
        </LocationProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
