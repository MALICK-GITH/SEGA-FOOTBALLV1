<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Linting

The `lint` script runs ESLint, then Oxlint with the strict rule set in
`tools/oxlint/strict.ts`, which `oxlint.config.ts` loads. Run it after
changing code and fix each finding in the code: do not disable a rule, add an
ignore, or add a cast to make it pass. The set is stricter than a usual React
setup: no `as` casts, `any` or `console`; named imports, not `import * as`;
return types on exports; braces on every `if`; explicit conditions
(`value !== null`, not `value`). Some rules read types, so fix type errors
first. `oxlint.config.ts` turns off the rules the starter files and
`src/components/ui/` break as shipped: add nothing to those lists. Oxlint
skips the files Lovable Cloud and Lovable Auth generate under
`src/integrations/`. Both tools skip the Lovable Emails files
(`src/routes/lovable/email/`, `src/routes/email/unsubscribe.ts`,
`src/lib/email-templates/`), companion apps (`expo/`, `mobile/`, `desktop/`),
`.lovable/`, agent tooling folders, and `public/sw.js` — a classic service
worker runs in the worker global scope that the DOM lib does not describe, so
its type-aware findings say nothing about the code. The script reports ESLint errors only;
formatting is a warning, which `bunx eslint .` shows and `bunx eslint --fix .`
applies. Oxlint runs only after ESLint passes. When Lovable reports a `lint`
build error, that is this script failing after your last edit. The rules
belong to this project, so change one only when the user asks for a different
standard. Only Oxlint loads `tools/oxlint/`, `@cloudflare/oxlint-config`,
`@oxlint/plugins` and `oxlint-tsgolint`, so keep them even when a tool reports
them unused.

- Match predictions come from the external sega-match-oracle public API via src/lib/prediction.functions.ts; the per-match page is /match/$id. The whole answer is read, not just 1X2: model metadata and backtest, double chance, team totals, parity, half-goal handicaps, the full score grid, and the signature (kept in the schema). Why: keeps the model separate from the feed, and the page can show every market the API actually covers.
- Shared query options (feed, per-match prediction) live in src/lib/queries.ts; coupon maths (model chance per outcome, combined odd/chance, value edge, model pick) live in src/lib/coupon.ts with tests in src/test/coupon.test.ts. Every market the API covers is mapped to its outcome type there, so a coupon can price handicap, parity, team totals and exact score, not only 1X2 and over/under. Why: one cache key per query and testable betting rules.
- The coupon page (/coupon) is automatic by default: settings (auto mode, match count, markets), then slip cards with the model's chance per pick, the combined chance, a value verdict, Coldbet code creation and a PNG download. While auto is on, the page shows the model's current coupon derived from the feed and the model's own accuracy; turned off, it freezes that coupon, flags a settings change as stale, and prunes legs whose game left the feed, whose market was unticked or whose bet is blocked or gone. A frozen coupon can lose a leg (×) and be completed again with the model's next best matches, always one game at a time. The stale key counts what the user asked for (match count, markets), not the feed size, so matches appearing or leaving do not fake a settings change; predictions load without suspending, so a new match or a score change never blanks the slip. Picks live in page state or in the render, never stored. Why: a bet slip is temporary and a frozen coupon must not silently change under the user, while the auto coupon must not blink every time the feed moves.
- The model coupon takes the most likely pick per match within the markets the user ticks (none ticked = all), then keeps the N most likely matches the user chose; a match whose prediction failed stays in the slip with its shortest open odd and an unknown chance, so the requested number of matches is still displayed. Why: user asked to choose match count and markets, and an empty coupon when one prediction is down hides the whole page.
- Coupon transitions use the tw-animate-css utilities with `motion-safe:`: the slip fades in keyed by `legsKey`, code values zoom in, chips and buttons get short colour/scale transitions. Why: the user asked for transitions, and reduced-motion users must keep a static page.
- The shareable coupon image (PNG, 1080px wide) is drawn by hand on a canvas in src/lib/coupon-image.ts: layout through an injected text measure, drawing through a small brush interface, tested with a recording brush in src/test/coupon-image.test.ts; bookmaker codes are not on the picture. Why: user asked for a downloadable image, with no library to add and the same picture on every device.
- Coldbet coupon codes live in the isolated module src/lib/coldbet-coupon.ts (constants at the top, network through an injected `http`), exposed via src/lib/coldbet.functions.ts and tested with simulated HTTP in src/test/coldbet-coupon.test.ts; usage notes in docs/coldbet-coupon.md. Why: the user's spec requires an isolated module, partner never user-supplied, and no real network in tests.
- First-half exact scores come from src/lib/half-time.ts (Poisson on the prediction API's expected goals × first-half share, nudged by form), tested in src/test/half-time.test.ts. Why: the API gives no half-time data.
- The feed tries several 1xBet mirror domains in order. Why: one domain can be blocked from the server.
- Official 1xBet share codes live in the isolated module src/lib/onexbet-coupon.ts (partner 1, host fallback 1x-bet.com → 1xbet.mobi, up to 3 attempts refreshing odds via an injected `refresh`), exposed via src/lib/onexbet.functions.ts and tested in src/test/onexbet-coupon.test.ts; SEGA games go out as Kind 1. Each created code is read back through GetCoupon and compared with the sent legs (`verified` true / false / null). Why: user's spec; no real network in tests, and a code nobody can read back is not proof it exists.
- The Telegram channel promo (KEV TECH × SOLITAIRE, https://t.me/SOLITAIREHACKGENIUS) lives in src/components/telegram-banner.tsx: full banner on /, compact one-liner at the bottom of /coupon. Why: user asked to promote their channel.
- WinWin coupon codes live in the isolated module src/lib/winwin-coupon.ts (partner 304, stake 500, mirror hosts in WINWIN_HOSTS, network through an injected `http`): `saveCoupon(legs, http)` creates a code, reads it back through GetCoupon and checks every leg, and `loadCoupon(code, http)` reads a shared one back, both tried host by host; exposed via src/lib/winwin.functions.ts and tested with simulated HTTP in src/test/winwin-coupon.test.ts; notes in docs/winwin-coupon.md. Why: WinWin runs the 1xBet engine on a mirror domain that changes, so the host stays a constant and the tests never touch the network.
- Virtual SEGA games take Kind 1 at every bookmaker (they are in play, whatever the feed's `nonStarted` says), and exact score goes out encoded as home + away / 1000 by `legParam` in src/lib/coupon.ts (2:1 → 2.001; param 0 buys 0-0). Why: checked on the live APIs, Kind 3 came back as "événements terminés" and param 0 loaded as "Score exact 0-0".
- Paripesa coupon codes live in src/lib/paripesa-coupon.ts (partner 188, hosts paripesa.ci then paripesa.com, redirects followed by hand so the POST survives, code read back through `GetCoupon` before being shown as verified), exposed via src/lib/paripesa.functions.ts and tested in src/test/paripesa-coupon.test.ts; notes in docs/paripesa-coupon.md. Why: `fetch` turns a 301 POST into a GET and Paripesa only answers the POST, and an unverified code is worse than none.
- Betwinner coupon codes live in the isolated module src/lib/betwinner-coupon.ts (partner 152, site constants Group 2625 / Country 96 / Currency 27, mirror hosts in BETWINNER_HOSTS, network through an injected `http`): `SaveCoupon` sends the events with Kind 1 for these in-play virtual games and an untouched exact-score param, `GetCoupon` reads the code back with `{ Guid, partner }` and every leg is compared by GameId, Type and Param — never by the coefficient Betwinner rewrites on load — exposed via src/lib/betwinner.functions.ts and tested in src/test/betwinner-coupon.test.ts; notes in docs/betwinner-coupon.md. Why: partner is mandatory on the read (without it the API answers "Неверный код"), and a code nobody can read back is not proof it exists.
- The five bookmakers are created from one button: src/components/coupon-codes.tsx runs the five existing server functions in parallel, fills each row as it lands, retries a single row, and clears everything when the legs change; the result → row mapping is pure in src/lib/coupon-codes.ts and tested in src/test/coupon-codes.test.ts. Each code copies through `navigator.clipboard`, and where that API does not exist (a phone opening the site over plain http) the button reads "Sélectionner" and the tap selects the code instead, because the old code called the missing API and the click died without a word. A pliant "Bookmakers" list above the button picks which platforms get a code; the choice is stored under `foot-tv.bookmakers`, unreadable storage falls back to every bookmaker, and the button label and the summary follow the selection. Why: five sequential clicks and five different result shapes were the only reason the page needed five components, and a code nobody can copy is a code nobody can use.
- The shared engine base of the five coupon modules lives in src/lib/bookmaker-kit.ts: market-type sets, `paramFor`, `couponLegsError`, `standardEvent`/`standardCouponBody`, `engineEvent`, `couponReadBody`/`normalizeCode`, `couponCodeSchema`/`saveReplySchema`/`parseSaveReply`, `postJson` (parsed at the boundary, manual redirect hops when `maxHops` is set), `firstReachable`, `hostOrder`, `storedEventsMatch`, and `standardLegsInput`. Each bookmaker module keeps its own hosts, partner, headers and result types; coupon-codes.tsx drives the five mutations from a `Record<BookmakerKey, Runner>`. Unused `src/components/ui/` files and their dependencies were removed, leaving only switch.tsx and sonner.tsx. Why: five copies of the same event shape and Save/Get parsing drifted apart, and an `as` cast was the only way to keep a switch in sync with `BookmakerKey`.
- docs/coupons-api.md is the single reference for every coupon generation endpoint: host, `partner`, exact `SaveCoupon` body, `GetCoupon` verification and error codes for the five platforms, plus the shared market types and the Kind rule. It carries no credential because there is none — coupon creation is public; placing a bet is the authenticated part and stays out of scope. Why: the five modules each document their own quirk, and one page to read them together beats five.
- The home page is a broadcast board: a terminal hero with the live count and the coupon CTA, filter pills (all / live / upcoming), scoreboard cards with the score in a dark mono pill and odds as a segmented row, and a 300px rail holding the channel promo and two shortcuts; the shell is max-w-5xl so header, content and footer share one width. Live cards carry a left accent and a pulsing dot. Why: the old page was a flat stack of identical cards under a giant coupon button.
- The home page carries one promo card, src/components/channel-promo.tsx: a full-width 16:9 video thumbnail on top, then the Telegram channel title, then two actions — channel, video. /coupon keeps the one-line video link. Why: two stacked promo blocks above the matches read as clutter, and the video is the channel's own content; a click opens YouTube in a new tab instead of embedding the player.
- The site is installable: public/manifest.webmanifest declares name, standalone display, theme, lang fr and a /coupon shortcut; the icons in public/icons come from scripts/make-icons.mjs (node:zlib, no dependency); public/sw.js precaches /offline, answers a lost navigation with it, keeps network-first navigations and cache-first /assets, and is registered only in production from src/routes/__root.tsx. The document is lang="fr". Why: the site is meant to stay open, and no network must show a screen instead of the browser's error page.
- Match pages carry a share card: the server route /api/og/$id draws a 1200x630 PNG in src/lib/match-og.ts through src/lib/png.ts (RGBA rows, CompressionStream deflate, no image library) and a built-in 5x7 bitmap font, fed by loadGames and loadPrediction; the match loader also returns siteOrigin (src/lib/site.functions.ts) and head() sets og:title, og:description, og:url, og:image, canonical and keeps noindex. Why: Telegram previews need an absolute image URL, and a link without a card is not clicked. Tests in src/test/png.test.ts, src/test/match-og.test.ts and src/test/pwa.test.ts.
- The match page (/match/$id) is a sheet, not a stack of cards: a scoreboard hero (league and logo, live chip with the minute, crests, dark score pill, 1X2 row), a dark verdict panel (pick, confidence gauge, expected goals), then numbered sections — 01 probabilities with cote and valeur, 02 buts, 03 totaux par équipe grouped per team, 04 handicaps, 05 scores exacts with a heat matrix, 06 mi-temps, 07 forme and confrontations, 08 le modèle — laid out in one column then two from lg. The scoreboard status carries suppressHydrationWarning because the feed advances the minute between the server render and hydration. Why: the page is the product's proof, and it has to read like a printed dossier.
- Every server render hands its query cache to the browser: src/router.tsx returns `dehydrate(queryClient)` from the router's `dehydrate` hook, reads it back in `hydrate`, and declares `DehydratedState` in the router's `SerializableExtensions` so the payload type-checks. Without it the client asked every loader again, the live feed answered with another score or odd, and React hydrated a tree that no longer matched the server — an error on every page carrying live data. Why: the SSR HTML and the first client render have to be the same render. feedQuery and predictionQuery stay fresh for FEED_STALE_MS (30 s), the same beat they refetch on, so a hydrating page keeps the server's numbers and a loader does no work while its answer is fresh. Tests in src/test/queries.test.ts.
