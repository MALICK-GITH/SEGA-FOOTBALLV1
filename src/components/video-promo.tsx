import type { ReactElement } from "react";

// The YouTube video promoted on the site: change the id or the wording here only.
export const VIDEO_ID = "Nmt-EtL77k4";
export const VIDEO_URL = `https://youtu.be/${VIDEO_ID}`;
export const VIDEO_THUMBNAIL = `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`;
export const VIDEO_TITLE = "ORACXPRED IA : test en direct sur FIFA";
export const VIDEO_DESCRIPTION =
  "Le système IA ORACXPRED mis à l'épreuve sur les matchs FIFA virtuels, en conditions réelles.";

// YouTube promo block; the thumbnail links out, so no third-party player script runs on the page.
// The compact variant is the one-line version used under the coupon.
export function VideoPromo({ compact = false }: { compact?: boolean }): ReactElement {
  if (compact) {
    return (
      <a
        href={VIDEO_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-4 block rounded-2xl border bg-card px-4 py-3 text-center text-xs font-semibold text-foreground"
      >
        ▶️ {VIDEO_TITLE} — voir la vidéo YouTube
      </a>
    );
  }
  return (
    <section aria-label="Vidéo YouTube" className="mt-4 overflow-hidden rounded-2xl border bg-card">
      <a href={VIDEO_URL} target="_blank" rel="noreferrer" className="block">
        <span className="relative block">
          <img
            src={VIDEO_THUMBNAIL}
            alt={`Miniature de la vidéo ${VIDEO_TITLE}`}
            width={480}
            height={360}
            loading="lazy"
            className="aspect-video w-full object-cover"
          />
          <span
            aria-hidden
            className="absolute inset-0 grid place-items-center bg-black/10 transition-colors hover:bg-black/25"
          >
            <span className="grid size-14 place-items-center rounded-full bg-background/90 text-xl text-foreground shadow-lg">
              ▶
            </span>
          </span>
        </span>
      </a>
      <div className="p-4">
        <p className="font-mono text-xs text-hack">&gt; video_youtube</p>
        <p className="mt-1 text-sm font-bold">{VIDEO_TITLE}</p>
        <p className="mt-1 text-xs text-muted-foreground">{VIDEO_DESCRIPTION}</p>
        <a
          href={VIDEO_URL}
          target="_blank"
          rel="noreferrer"
          className="mt-3 block rounded-md bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground"
        >
          ▶️ Regarder la vidéo
        </a>
      </div>
    </section>
  );
}
