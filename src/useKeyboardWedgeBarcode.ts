import { useEffect, useState } from "react";

const STORAGE_KEY = "wellness.barcodeWedge";
const WEDGE_GAP_MS = 85;
const MIN_LEN = 8;
const MAX_LEN = 14;

function readWedgeEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function persistBarcodeWedge(enabled: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore */
  }
}

function isTextLikeInput(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type.toLowerCase();
    const textLike = new Set([
      "text",
      "search",
      "url",
      "tel",
      "email",
      "number",
      "password",
      "date",
      "time",
      "datetime-local",
      "month",
      "week",
    ]);
    return textLike.has(type) || type === "";
  }
  return false;
}

/**
 * Listens for rapid digit bursts + Enter/Tab (USB "keyboard wedge" scanners).
 * Ignores events when focus is in a normal text field so journaling and search stay safe.
 */
export function useKeyboardWedgeBarcode(onCode: (digits: string) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    let buf = "";
    let lastTs = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTextLikeInput(e.target)) return;

      const now = performance.now();
      if (now - lastTs > WEDGE_GAP_MS) buf = "";
      lastTs = now;

      if (e.key >= "0" && e.key <= "9") {
        buf += e.key;
        if (buf.length > MAX_LEN) buf = buf.slice(-MAX_LEN);
        e.preventDefault();
        return;
      }

      if (e.key === "Enter" || e.key === "Tab") {
        const digits = buf.replace(/\D/g, "");
        buf = "";
        if (digits.length >= MIN_LEN && digits.length <= MAX_LEN) {
          e.preventDefault();
          e.stopPropagation();
          onCode(digits);
        }
        return;
      }

      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") {
        buf = "";
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [enabled, onCode]);
}

export function useBarcodeWedgePreference() {
  const [wedgeEnabled, setWedgeEnabled] = useState(() => readWedgeEnabled());

  const setWedge = (v: boolean) => {
    persistBarcodeWedge(v);
    setWedgeEnabled(v);
  };

  return { wedgeEnabled, setWedge };
}
