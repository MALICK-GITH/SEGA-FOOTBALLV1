import type { ReactElement } from "react";

// The Telegram channel promoted on the site: change the link or the wording here only.
export const TELEGRAM_CHANNEL_URL = "https://t.me/SOLITAIREHACKGENIUS";
export const TELEGRAM_BANNER_TITLE = "KEV TECH × SOLITAIRE";

// Terminal-style promo block for the Telegram channel; compact strips it down to one line.
export function TelegramBanner({ compact = false }: { compact?: boolean }): ReactElement {
  if (compact) {
    return (
      <a
        href={TELEGRAM_CHANNEL_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-4 block rounded-2xl border bg-card px-4 py-3 text-center text-xs font-semibold text-foreground"
      >
        📢 {TELEGRAM_BANNER_TITLE} — rejoins le canal Telegram
      </a>
    );
  }
  return (
    <section className="mt-4 rounded-2xl border bg-card p-4">
      <p className="font-mono text-xs text-hack">&gt; canal_telegram</p>
      <p className="mt-1 text-sm font-bold">📢 {TELEGRAM_BANNER_TITLE}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Pronostics, codes coupon et astuces en direct sur le canal Telegram.
      </p>
      <a
        href={TELEGRAM_CHANNEL_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-3 block rounded-md bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground"
      >
        ✈️ Rejoindre le canal
      </a>
    </section>
  );
}
