# Temazo

A private, Hitster-style music guessing party game: the app plays a short Snippet of a Song without revealing it, players guess, then the phone reveals the Song as a Card. See `GLOSSARY.md` for the domain language and `docs/adr/` for decisions.

## Development

Requires Node 24 (see `.node-version`).

```sh
npm install
npm run dev         # http://localhost:5173/tune-timeline/
npm test            # Game tests (Vitest)
npm run typecheck   # Type checking (svelte-check)
npm run check       # typecheck + tests + build, as CI runs it
npm run build       # Production build in dist/
```

## Testing on a phone over the LAN

1. Connect the phone and the computer to the same Wi-Fi network.
2. Run `npm run dev -- --host`. Vite prints a `Network:` URL such as `http://192.168.1.20:5173/tune-timeline/`.
3. Open that URL on the phone (Safari on iPhone, Chrome on Android).

If the phone cannot reach it, check that the computer's firewall allows incoming connections to Node on port 5173.

## Deployment

Every pull request to `main` runs `.github/workflows/ci.yml` (typecheck, tests and build), and changes reach `main` only through a pull request with a green CI.

Every push to `main` runs `.github/workflows/deploy.yml`, which type-checks, tests, builds and publishes `dist/` to GitHub Pages. The app is served at `https://moruno21.github.io/tune-timeline/`; the Vite `base` in `vite.config.ts` must match the repository name.

One-time setup: in the repository settings, under **Pages**, set **Source** to **GitHub Actions**.

## Installing and offline use

The app is an installable PWA: `public/manifest.webmanifest` and the icons in `public/icons/` let players add it to the home screen. The production build emits `sw.js` (see `src/pwa/`), which precaches the app shell and the Default Deck so the installed app opens without network; Snippet lookups always go to the network. A build that changes any precached file gets a new cache version, so a deploy is picked up the next time the app opens online. Files added to `public/` must be listed in the `serviceWorker` plugin options in `vite.config.ts` to be available offline. The service worker only runs in production builds (`npm run build && npm run preview`).
