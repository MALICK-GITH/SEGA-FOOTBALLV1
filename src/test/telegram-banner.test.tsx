import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TELEGRAM_CHANNEL_URL, TelegramBanner } from "@/components/telegram-banner";

describe("TelegramBanner", () => {
  it("links the channel from the full banner", () => {
    render(<TelegramBanner />);
    const link = screen.getByRole("link", { name: /Rejoindre le canal/u });
    expect(link).toHaveAttribute("href", TELEGRAM_CHANNEL_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText(/KEV TECH × SOLITAIRE/u)).toBeInTheDocument();
  });
  it("shows a one-line compact banner with the same link", () => {
    render(<TelegramBanner compact />);
    const link = screen.getByRole("link", { name: /rejoins le canal Telegram/u });
    expect(link).toHaveAttribute("href", TELEGRAM_CHANNEL_URL);
    expect(link).toHaveAttribute("target", "_blank");
  });
});
