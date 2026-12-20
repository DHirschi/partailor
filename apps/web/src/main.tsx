import "./legacy";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AuthGate } from "./components/AuthGate";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { watchForLogout } from "./system/api";
import { initTheme } from "./theme";
import { STATIC } from "./mode";
// Catches the browser's install offer early, so the settings can show an "Install app" button.
import "./system/device";
import "./i18n";
// IBM Plex, bundled so the look does not depend on the device or the network (latin covers German).
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./styles.css";
import { registerServiceWorker } from "./system/swUpdate";

initTheme();
watchForLogout();

// Partailor Online keeps itself on the device for offline use (sw.js is written by the build).
if (STATIC && import.meta.env.PROD) registerServiceWorker();

// boot.js already explained that this browser cannot run Partailor.
if (!window.__partailorUnsupported) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <AuthGate>
          <App />
        </AuthGate>
      </ErrorBoundary>
    </StrictMode>,
  );
  // From here on the error boundary handles failures; boot.js only catches those before this point.
  window.__partailorStarted = true;
}
