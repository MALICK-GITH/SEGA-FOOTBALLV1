import type { ReactElement } from "react";
import { TELEGRAM_BANNER_TITLE, TELEGRAM_CHANNEL_URL } from "./telegram-banner";
import { VIDEO_THUMBNAIL, VIDEO_TITLE, VIDEO_URL } from "./video-promo";

// One card for the channel and its video: two separate promo blocks stacked before the matches
// read as clutter, and the video is the channel's own content anyway.
export function ChannelPromo(): ReactElement {
  const videoLabel = `Regarder ${VIDEO_TITLE} sur YouTube`;
  return (
    <section
      aria-label="Canal Telegram et vidéo"
      className="overflow-hidden rounded-2xl border bg-card"
    >
      <a
        href={VIDEO_URL}
        target="_blank"
        rel="noreferrer"
        aria-label={videoLabel}
        className="group relative block"
      >
        <img
          src={VIDEO_THUMBNAIL}
          alt=""
          width={640}
          height={360}
          loading="lazy"
          className="aspect-video w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <span
          aria-hidden
          className="absolute inset-0 grid place-items-center bg-black/15 transition-colors group-hover:bg-black/30"
        >
          <span className="grid size-11 place-items-center rounded-full bg-background/90 text-sm text-foreground shadow-lg">
            ▶
          </span>
        </span>
        <span className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-hack">
          YouTube
        </span>
      </a>
      <div className="p-4">
        <p className="font-mono text-[10px] uppercase tracking-widest text-hack">
          &gt; canal_telegram
        </p>
        <p className="mt-1 text-sm font-bold">📢 {TELEGRAM_BANNER_TITLE}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Pronostics, codes coupon et le test du système IA ORACXPRED en vidéo.
        </p>
        <div className="mt-3 grid gap-2">
          <a
            href={TELEGRAM_CHANNEL_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-primary px-3 py-2 text-center text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            ✈️ Rejoindre
          </a>
          <a
            href={VIDEO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label={videoLabel}
            className="rounded-md border border-input px-3 py-2 text-center text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary"
          >
            ▶ Voir la vidéo
          </a>
        </div>
      </div>
    </section>
  );
}
