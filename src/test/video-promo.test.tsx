import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { VIDEO_TITLE, VIDEO_URL, VideoPromo } from "@/components/video-promo";

describe("VideoPromo", () => {
  it("shows a one-line link under the coupon", () => {
    render(<VideoPromo />);
    const link = screen.getByRole("link", { name: new RegExp(VIDEO_TITLE, "u") });
    expect(link).toHaveAttribute("href", VIDEO_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText(VIDEO_TITLE)).toBeInTheDocument();
  });
});
