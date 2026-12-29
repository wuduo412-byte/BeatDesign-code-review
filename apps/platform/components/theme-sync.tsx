"use client";

import { useEffect } from "react";

// Force LIGHT (the only theme now). Keeps data-theme correct after external
// navigations (Stripe checkout/portal) where the back-forward cache restores
// an old DOM that may still carry data-theme="dark".
export function ThemeSync() {
  useEffect(() => {
    function apply() {
      try {
        document.documentElement.setAttribute("data-theme", "light");
      } catch {
        /* ignore */
      }
    }
    apply();
    window.addEventListener("pageshow", apply);
    window.addEventListener("storage", apply);
    document.addEventListener("visibilitychange", apply);
    return () => {
      window.removeEventListener("pageshow", apply);
      window.removeEventListener("storage", apply);
      document.removeEventListener("visibilitychange", apply);
    };
  }, []);
  return null;
}
