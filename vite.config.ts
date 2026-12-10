// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Outside Lovable, DEPLOY_TARGET pins the Nitro preset so any platform can build
// a runnable bundle (see docs/deployment.md). Known presets: node-server (Docker,
// VPS, Railway, Render, Fly.io…), vercel, netlify, cloudflare-module. Aliases
// keep the common names short. Inside a Lovable build this override is ignored
// (LOVABLE_NITRO_PRESET pins cloudflare-module there), so Lovable is unaffected.
const DEPLOY_PRESET_ALIASES = new Map([
  ["node", "node-server"],
  ["docker", "node-server"],
  ["cloudflare", "cloudflare-module"],
]);

function resolveDeployPreset(): string | undefined {
  const target = process.env["DEPLOY_TARGET"];
  if (target === undefined || target === "") {
    return undefined;
  }
  return DEPLOY_PRESET_ALIASES.get(target) ?? target;
}

const deployPreset = resolveDeployPreset();

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  // Explicit preset only when the deployer asks for one; otherwise Nitro keeps
  // auto-detecting (Vercel/Netlify/Cloudflare Pages) and falls back to
  // cloudflare-module, which is what Lovable expects.
  nitro: deployPreset === undefined ? true : { preset: deployPreset },
});
