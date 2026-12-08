import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VIDEO_THUMBNAIL, VIDEO_TITLE, VIDEO_URL, VideoPromo } from "@/components/video-promo";

describe("VideoPromo", () => {
  it("opens the video from the strip", () => {
    render(<VideoPromo />);
    const link = screen.getByRole("link", { name: new RegExp(VIDEO_TITLE, "u") });
    expect(link).toHaveAttribute("href", VIDEO_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText(VIDEO_TITLE)).toBeInTheDocument();
  });

  it("uses a lazy thumbnail without stealing the link name", () => {
    render(<VideoPromo />);
    const thumb = screen.getByRole("img", { name: "Miniature de la vidéo" });
    expect(thumb).toHaveAttribute("src", VIDEO_THUMBNAIL);
    expect(thumb).toHaveAttribute("loading", "lazy");
  });

  it("shows a one-line compact link with the same destination", () => {
    render(<VideoPromo compact />);
    const link = screen.getByRole("link", { name: new RegExp(VIDEO_TITLE, "u") });
    expect(link).toHaveAttribute("href", VIDEO_URL);
    expect(link).toHaveAttribute("target", "_blank");
  });
});
