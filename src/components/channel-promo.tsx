import type { ReactElement } from "react";
import { TELEGRAM_BANNER_TITLE, TELEGRAM_CHANNEL_URL } from "./telegram-banner";
import { VIDEO_THUMBNAIL, VIDEO_TITLE, VIDEO_URL } from "./video-promo";

// One card for the channel and its video: two separate promo blocks stacked before the matches
// read as clutter, and the video is the channel's own content anyway.
export function ChannelPromo(): ReactElement {
  const videoLabel = `Regarder ${VIDEO_TITLE} sur YouTube`;
  return (
    <section aria-label="Canal Telegram et vidéo" className="mt-4 rounded-2xl border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs text-hack">&gt; canal_telegram</p>
          <p className="mt-1 truncate text-sm font-bold">📢 {TELEGRAM_BANNER_TITLE}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Pronostics, codes coupon et le test du système IA ORACXPRED en vidéo.
          </p>
        </div>
        <a
          href={VIDEO_URL}
          target="_blank"
          rel="noreferrer"
          aria-label={videoLabel}
          className="group relative shrink-0 overflow-hidden rounded-lg"
        >
          <img
            src={VIDEO_THUMBNAIL}
            alt=""
            width={96}
            height={54}
            loading="lazy"
            className="h-[54px] w-24 object-cover"
          />
          <span
            aria-hidden
            className="absolute inset-0 grid place-items-center bg-black/15 transition-colors group-hover:bg-black/30"
          >
            <span className="grid size-6 place-items-center rounded-full bg-background/90 text-[9px] text-foreground shadow">
              ▶
            </span>
          </span>
        </a>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={TELEGRAM_CHANNEL_URL}
          target="_blank"
          rel="noreferrer"
          className="rounded-md bg-primary px-3 py-2 text-center text-sm font-semibold text-primary-foreground"
        >
          ✈️ Rejoindre
        </a>
        <a
          href={VIDEO_URL}
          target="_blank"
          rel="noreferrer"
          aria-label={videoLabel}
          className="rounded-md border border-input px-3 py-2 text-center text-sm font-semibold text-foreground"
        >
          ▶ Vidéo ORACXPRED
        </a>
      </div>
    </section>
  );
}
