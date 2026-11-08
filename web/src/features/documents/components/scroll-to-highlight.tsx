"use client";

import { useEffect } from "react";

/** Scrolls the first highlighted citation into view (F03). */
export function ScrollToHighlight() {
  useEffect(() => {
    document.querySelector("[data-testid='highlight']")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  return null;
}

