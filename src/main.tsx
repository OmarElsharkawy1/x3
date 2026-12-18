import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { usingEmulators } from "./firebase";
import "./styles.css";

if (usingEmulators) import("./devAuth").then((m) => ((window as any).x3DevSignIn = m.devSignIn));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
