import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChannelPromo } from "@/components/channel-promo";
import { TELEGRAM_BANNER_TITLE, TELEGRAM_CHANNEL_URL } from "@/components/telegram-banner";
import { VIDEO_THUMBNAIL, VIDEO_URL } from "@/components/video-promo";

describe("ChannelPromo", () => {
  it("keeps the Telegram channel as the primary action", () => {
    render(<ChannelPromo />);
    expect(screen.getByText(new RegExp(TELEGRAM_BANNER_TITLE, "u"))).toBeInTheDocument();
    const channel = screen.getByRole("link", { name: /Rejoindre/u });
    expect(channel).toHaveAttribute("href", TELEGRAM_CHANNEL_URL);
    expect(channel).toHaveAttribute("target", "_blank");
  });

  it("links the video from the thumbnail and from the button", () => {
    render(<ChannelPromo />);
    const videoLinks = screen.getAllByRole("link", { name: /YouTube/u });
    expect(videoLinks).toHaveLength(2);
    for (const link of videoLinks) {
      expect(link).toHaveAttribute("href", VIDEO_URL);
      expect(link).toHaveAttribute("target", "_blank");
    }
  });

  it("loads the thumbnail lazily", () => {
    const { container } = render(<ChannelPromo />);
    const thumb = container.querySelector("img");
    expect(thumb).not.toBeNull();
    expect(thumb).toHaveAttribute("src", VIDEO_THUMBNAIL);
    expect(thumb).toHaveAttribute("loading", "lazy");
  });
});
