import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/dm-sans/latin-700.css";
import App from "./App";
import { ToastProvider } from "./toast";

if (import.meta.env.VITE_PWA === "1") {
  void import("virtual:pwa-register").then((m) => {
    if (typeof m.registerSW === "function") {
      m.registerSW({ immediate: true });
    }
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>,
);
