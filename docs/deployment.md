# Déploiement multi-plateformes

Ce projet est une application **SSR (TanStack Start)** dont les données passent par des
**fonctions serveur** (flux 1xBet, prédictions, codes Coldbet/1xBet). Un build produit donc
un **bundle serveur** dont la cible (le « preset » Nitro) dépend de la plateforme de
déploiement — pas un simple site statique.

**Aucune variable d'environnement ni secret n'est requis** : toutes les API appelées sont
publiques et le serveur fait les requêtes lui-même.

## Comment ça marche

La cible de build se choisit avec la variable d'environnement `DEPLOY_TARGET`
([vite.config.ts](../vite.config.ts)). Ordre de résolution :

1. `DEPLOY_TARGET` (notre surcharge explicite, alias inclus) ;
2. `NITRO_PRESET` / `SERVER_PRESET` (env standard Nitro) ;
3. **auto-détection** de la plateforme par Nitro (Vercel, Netlify, Cloudflare Pages…) ;
4. défaut : `cloudflare-module` — ce que Lovable attend dans son environnement de build.

À l'intérieur de Lovable, la surcharge est ignorée par construction : **Lovable n'est pas
affecté** et continue de déployer sur Cloudflare Workers comme avant.

### Valeurs de `DEPLOY_TARGET`

| Valeur                                   | Cible                                                             | Sortie                                        |
| ---------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------- |
| `node-server` (alias `node`, `docker`)   | Serveur Node — Docker, VPS, Railway, Render, Fly.io, Heroku, K8s… | `.output/server/index.mjs` + `.output/public` |
| `vercel`                                 | Vercel (Build Output API)                                         | `.vercel/output`                              |
| `netlify`                                | Netlify (fonctions)                                               | `dist` + `.netlify/functions-internal`        |
| `cloudflare-module` (alias `cloudflare`) | Cloudflare Workers                                                | `.output`                                     |

Le preset Nitro étant passé tel quel, **toutes** les cibles Nitro v3 marchent aussi :
`cloudflare_pages`, `aws-lambda`, `deno`, `bun`, `zeabur`, `edgeone`, `stormkit`, etc.

Scripts npm fournis : `build:node`, `build:vercel`, `build:netlify`, `build:cloudflare`,
et `start` (lance le bundle Node : `node .output/server/index.mjs`).

> ⚠️ **Hébergeurs 100 % statiques non supportés** (GitHub Pages, hébergement de fichiers
> sans serveur) : les fonctions serveur n'auraient nulle part où s'exécuter, la page
> resterait vide de données.

> Node **22 LTS** (>= 22.12) est requis pour le build (Vite 8) — voir `.nvmrc`.

## Par plateforme

### Vercel — zéro configuration

Connecte le dépôt sur [vercel.com/new](https://vercel.com/new) : Nitro est auto-détecté
(dep `nitro` + env `VERCEL`), [vercel.json](../vercel.json) force seulement la commande de
build. Rien d'autre à faire.

### Netlify — zéro configuration

Connecte le dépôt sur [app.netlify.com](https://app.netlify.com) :
[netlify.toml](../netlify.toml) fournit la commande de build (`npm run build`), le
répertoire publié (`dist`) et `NITRO_PRESET=netlify`. Les fonctions serveur sont déployées
automatiquement.

### Cloudflare Workers (hors Lovable)

Le défaut (`cloudflare-module`) produit déjà le bon bundle dans `.output`. Nitro ne génère
son `wrangler.json` que dans l'environnement Lovable ; hors Lovable, crée un
`wrangler.jsonc` à la racine :

```jsonc
{
  "name": "foot-tv",
  "main": ".output/server/index.mjs",
  "compatibility_date": "2026-01-01",
  "compatibility_flags": ["nodejs_compat"],
  "no_bundle": true,
  "assets": { "binding": "ASSETS", "directory": ".output/public" },
  "rules": [{ "type": "ESModule", "globs": ["**/*.mjs", "**/*.js"] }],
}
```

Puis :

```sh
npm run build:cloudflare
npx wrangler deploy
```

### Docker (et tout hébergeur Docker : Railway, Fly.io, Coolify, K8s…)

```sh
docker build -t foot-tv .
docker run -p 3000:3000 foot-tv
```

Le [Dockerfile](../Dockerfile) build avec `DEPLOY_TARGET=node-server` et lance le serveur
sur `0.0.0.0:3000` (variables `PORT`/`HOST` respectées).

### Railway

Connecte le dépôt : [railway.json](../railway.json) définit build (`npm run build:node`)
et démarrage (`npm start`). Le `PORT` injecté par Railway est utilisé automatiquement.

### Render

Connecte le dépôt : [render.yaml](../render.yaml) (blueprint) définit build et démarrage.

### Fly.io

```sh
fly launch        # détecte le Dockerfile
fly deploy
```

### Heroku

Buildpack Node.js : build `npm run build:node` (ou `heroku buildpacks:set heroku/nodejs`
puis push — le [Procfile](../Procfile) déclare `web: npm start`). Alternative : stack
**Container** qui utilise le Dockerfile.

### VPS / serveur dédié

```sh
npm install
npm run build:node
PORT=3000 HOST=0.0.0.0 npm start   # ou pm2 start npm --name foot-tv -- start
```

Reverse-proxy (Nginx/Caddy) vers `http://127.0.0.1:3000`.

### Lovable — inchangé

Aucune action : le défaut reste `cloudflare-module` et l'option de surcharge est ignorée
dans l'environnement Lovable (garanti par `@lovable.dev/vite-tanstack-config`).
