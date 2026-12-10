// The model's pick as a reader sees it. Shared by the match page and the share image so the two
// cannot drift apart.

export function pickLabel(pick: string, home: string, away: string): string {
  if (pick === "1") {
    return `Victoire ${home}`;
  }
  if (pick === "2") {
    return `Victoire ${away}`;
  }
  return "Match nul";
}
