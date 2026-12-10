import { useEffect, useState } from "react";

const KEY = "x3-install-hint-dismissed";

/** Android: native install button. iPhone: "Share → Add to Home Screen" guide. */
export default function InstallHint() {
  const [deferred, setDeferred] = useState<any>(null);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
  });
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setDeferred(e); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  if (standalone || dismissed || (!deferred && !ios)) return null;
  const close = () => { setDismissed(true); try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } };

  return (
    <div className="banner">
      {deferred ? (
        <>
          <span>Install X3 Padel on your phone for quick access.</span>
          <button className="btn primary sm" onClick={async () => { deferred.prompt(); await deferred.userChoice; setDeferred(null); }}>Install</button>
        </>
      ) : (
        <span>Install on iPhone: tap <b>Share</b>, then <b>Add to Home Screen</b>.</span>
      )}
      <button className="btn ghost sm" onClick={close} style={{ marginLeft: "auto" }}>Not now</button>
    </div>
  );
}
