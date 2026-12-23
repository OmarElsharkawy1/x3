import { useEffect, useState } from "react";
import Icon from "./Icon";

const KEY = "x3-install-hint-dismissed";

/** The first time someone opens a link they want their next match, not a tip: true until they come back another time. */
function firstVisit(): boolean {
  try {
    if (sessionStorage.getItem("x3.first")) return true;
    if (localStorage.getItem("x3.seen")) return false;
    localStorage.setItem("x3.seen", "1");
    sessionStorage.setItem("x3.first", "1");
  } catch { /* private mode: every visit is the first */ }
  return true;
}

/** Android: native install button. iPhone: "Share → Add to Home Screen" guide. From the second visit on. */
export default function InstallHint() {
  const [deferred, setDeferred] = useState<any>(null);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
  });
  const [early] = useState(firstVisit);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setDeferred(e); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (standalone || early || dismissed || (!deferred && !ios)) return null;
  const close = () => { setDismissed(true); try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } };

  return (
    <div className="banner tip">
      {deferred ? (
        <>
          <span>Install X3 Padel on your phone for quick access.</span>
          <button className="btn primary" onClick={async () => { deferred.prompt(); await deferred.userChoice; setDeferred(null); }}>Install</button>
        </>
      ) : (
        <span>Install on iPhone: tap <b>Share</b>, then <b>Add to Home Screen</b>.</span>
      )}
      <button className="iconbtn" aria-label="Hide this tip" onClick={close}><Icon name="close" size={18} /></button>
    </div>
  );
}
