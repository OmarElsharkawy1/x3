import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { usingEmulators } from "./firebase";
import { mayReloadForChunk } from "./lib/staleChunk";
import "./styles.css";

if (usingEmulators) import("./devAuth").then((m) => ((window as any).x3DevSignIn = m.devSignIn));

// After a release, an open page may ask for a part of the old version: get the new one.
window.addEventListener("vite:preloadError", (e) => {
  if (navigator.onLine && mayReloadForChunk(Date.now())) { e.preventDefault(); location.reload(); }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
