import type { ReactElement } from "react";

// The YouTube video promoted on the site: change the id or the wording here only.
export const VIDEO_ID = "Nmt-EtL77k4";
export const VIDEO_URL = `https://youtu.be/${VIDEO_ID}`;
export const VIDEO_THUMBNAIL = `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`;
export const VIDEO_TITLE = "ORACXPRED IA : test en direct sur FIFA";
export const VIDEO_KICKER = "YouTube · ORACXPRED";
export const VIDEO_SUMMARY = "Le système IA analysé sur les matchs FIFA virtuels";

// A thin strip, not a billboard: the promo must not push the matches down.
// The thumbnail links out, so no third-party player script runs on the page.
export function VideoPromo({ compact = false }: { compact?: boolean }): ReactElement {
  if (compact) {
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
  return (
    <a
      href={VIDEO_URL}
      target="_blank"
      rel="noreferrer"
      aria-label={`Regarder ${VIDEO_TITLE} sur YouTube`}
      className="mt-4 flex items-center gap-3 rounded-2xl border bg-card p-2.5 pr-4 transition-colors hover:border-primary/40"
    >
      <span className="relative shrink-0 overflow-hidden rounded-xl">
        <img
          src={VIDEO_THUMBNAIL}
          alt="Miniature de la vidéo"
          width={128}
          height={72}
          loading="lazy"
          className="h-16 w-28 object-cover"
        />
        <span aria-hidden className="absolute inset-0 grid place-items-center bg-black/10">
          <span className="grid size-8 place-items-center rounded-full bg-background/90 text-[11px] text-foreground shadow">
            ▶
          </span>
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-[10px] font-semibold uppercase tracking-widest text-hack">
          {VIDEO_KICKER}
        </span>
        <span className="mt-0.5 block truncate text-sm font-semibold text-foreground">
          {VIDEO_TITLE}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {VIDEO_SUMMARY}
        </span>
      </span>
      <span aria-hidden className="hidden shrink-0 text-xs font-semibold text-primary sm:block">
        Regarder
      </span>
    </a>
  );
}
