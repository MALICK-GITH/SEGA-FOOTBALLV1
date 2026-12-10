import { Link, createFileRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";

// The screen the service worker serves when the network is gone. It is precached at install, so it
// must stay dependency-free: no data, no query, nothing that needs the feed.

export const Route = createFileRoute("/offline")({
  head: () => ({
    meta: [
      { title: "Hors ligne — Foot TV" },
      { name: "robots", content: "noindex" },
      { name: "theme-color", content: "#070b08" },
    ],
  }),
  component: Offline,
});

function Offline(): ReactElement {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-hack">hors ligne</p>
      <h1 className="text-2xl font-bold">Pas de réseau</h1>
      <p className="text-sm text-muted-foreground">
        Foot TV a besoin du flux pour afficher les matchs. Vérifiez la connexion, puis relancez.
      </p>
      <button
        type="button"
        onClick={() => {
          window.location.reload();
        }}
        className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
      >
        Réessayer
      </button>
      <Link to="/" className="text-xs text-muted-foreground underline underline-offset-4">
        Accueil
      </Link>
    </main>
  );
}
