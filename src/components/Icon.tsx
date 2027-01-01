/**
 * The app's icons: one 24px grid, 2px round strokes, in the text's own colour. They sit beside a label, never instead
 * of one (✕, ‹, the zoom and "i" are the exceptions, and carry a name for screen readers).
 */
const PATHS = {
  back: "M15 5l-7 7 7 7",
  down: "m6 9 6 6 6-6",
  next: "m9 6 6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  share: "M12 15V4M8 8l4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6",
  image: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8.5 11.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM21 15.5l-4.5-4.5L8.5 19",
  trophy: "M7 4h10v5a5 5 0 0 1-10 0V4ZM7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3M12 14v4M8.5 20h7",
  ranking: "M9 20V6h6v14M3 20v-8h6M15 10h6v10M2.5 20h19",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z",
  trash: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6",
  wallet: "M4 7a2 2 0 0 1 2-2h11v3M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a1 1 0 0 1-1-1ZM16 13.5h.01",
  shuffle: "M3 7h3c5 0 5 10 10 10h5M3 17h3c1.8 0 2.9-1.2 3.8-2.8M13.2 9.7C14 8 14.8 7 16 7h5M18 4l3 3-3 3M18 14l3 3-3 3",
  paste: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 6.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.5H9ZM9 12h6M9 16h4",
  search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.4-4.4",
  zoomin: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.4-4.4M11 8.5v5M8.5 11h5",
  zoomout: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM20 20l-4.4-4.4M8.5 11h5",
  person: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-3.9 3.6-6 7.5-6s6.9 2.1 7.5 6",
  alert: "M12 4 2.8 19.5h18.4L12 4ZM12 10v4M12 16.8h.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.5h.01",
  refresh: "M20 11a8 8 0 0 0-14.2-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.2 4L20 15M20 20v-5h-5",
  signout: "M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z",
  system: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM11 18h2",
  download: "M12 4v11M8 11l4 4 4-4M5 20h14",
  /* A padel racket: a round head with holes, a short handle. */
  racket: "M11 15.5a6.5 6.5 0 1 0-2.7-2.3M11 15.5 8.3 13.2M9.6 14.4 4 20.5M10.5 7.5h.01M13.5 7.5h.01M12 10.3h.01M15 10.3h.01",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className ? `icon ${className}` : "icon"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
  );
}
