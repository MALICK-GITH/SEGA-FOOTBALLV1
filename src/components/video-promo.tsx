import type { ReactElement } from "react";

// The YouTube video promoted on the site: change the id or the wording here only.
export const VIDEO_ID = "Nmt-EtL77k4";
export const VIDEO_URL = `https://youtu.be/${VIDEO_ID}`;
export const VIDEO_THUMBNAIL = `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`;
export const VIDEO_TITLE = "ORACXPRED IA : test en direct sur FIFA";

// The one-line link used under the coupon; the home page shows the video inside the channel card.
// A click opens YouTube in a new tab, so no third-party player script runs on the page.
export function VideoPromo(): ReactElement {
  return (
    <a
      href={VIDEO_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={`Regarder ${VIDEO_TITLE} sur YouTube`}
      className="mt-4 flex items-center justify-center gap-2 rounded-xl border bg-card px-4 py-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
    >
      <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-hack">
        YouTube
      </span>
      <span className="truncate font-medium text-foreground">{VIDEO_TITLE}</span>
    </a>
  );
}
