/** Opened from the Home Screen, not in a browser. */
export const isInstalled = (): boolean =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

/** An iPhone or iPad. A newer iPad says it's a Mac, but no Mac has a touch screen. */
export const isIOS = (): boolean =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
