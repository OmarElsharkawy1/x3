import { useEffect } from "react";

/** The browser tab and history title: "Padel Night · X3 Padel". Back to "X3 Padel" when the screen closes. */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · X3 Padel` : "X3 Padel";
    return () => { document.title = "X3 Padel"; };
  }, [title]);
}
