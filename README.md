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

## Included Decks

The Included Decks live in `src/game/decks/`, one CSV per Deck in the print format `type,url,top,center,bottom` (`top` title, `center` year, `bottom` artist, `url` an optional Spotify track link). `src/game/included-decks.ts` names each Deck by its file; a Deck appears in settings once its CSV exists. `src/game/included-decks.test.ts` checks in CI that every Included Deck parses with no rejected rows and has years between 1950 and the current year.

## Checking a Deck's Snippets

`check-songs` runs the app's own Deck parsing and Snippet lookup (iTunes, then Deezer) against the real providers and prints, for each Song, the recording it matched or `none`:

```sh
npm run check-songs -- src/game/decks/rock.csv   # an Included Deck
npm run check-songs -- path/to/deck.csv          # any CSV in the same format
```

```text
Queen - Bohemian Rhapsody (1975) -> itunes: Queen - Bohemian Rhapsody, released 1975-10-31
Tool - Sober (1993) -> deezer: TOOL - Sober, release date unknown
Garth Brooks - Friends in Low Places (1990) -> none
```

Songs reported as `none` would be Silent Songs in the app. Deezer search results carry no release date. A `lookup failed` line means a network or provider error, not a missing Snippet; iTunes allows roughly 20 requests per minute, so a large Deck may need to be checked in parts.

## Testing on a phone over the LAN

1. Connect the phone and the computer to the same Wi-Fi network.
2. Run `npm run dev -- --host`. Vite prints a `Network:` URL such as `http://192.168.1.20:5173/tune-timeline/`.
3. Open that URL on the phone (Safari on iPhone, Chrome on Android).

If the phone cannot reach it, check that the computer's firewall allows incoming connections to Node on port 5173.

## Deployment

Every pull request to `main` runs `.github/workflows/ci.yml` (typecheck, tests and build), and changes reach `main` only through a pull request with a green CI.

Every push to `main` runs `.github/workflows/deploy.yml`, which type-checks, tests, builds and publishes `dist/` to GitHub Pages. The app is served at `https://moruno21.github.io/tune-timeline/`; the Vite `base` in `vite.config.ts` must match the repository name.

One-time setup: in the repository settings, under **Pages**, set **Source** to **GitHub Actions**.

### Linked Games database

Linked Games sync through the Firebase project `temazo-4bf60` (ADR 0006). Its web config lives in `src/linked/firebase-config.ts`; the Firebase SDK is loaded only when a Linked Game is started, joined or resumed. The security rules live in `database.rules.json` and are not deployed by CI; deploy them by hand after changing them:

```sh
npx firebase-tools login
npx firebase-tools deploy --only database
```

## Installing and offline use

The app is an installable PWA: `public/manifest.webmanifest` and the icons in `public/icons/` let players add it to the home screen. The production build emits `sw.js` (see `src/pwa/`), which precaches the app shell and the Included Decks (bundled into the app's JavaScript) so the installed app opens without network; Snippet lookups always go to the network. A build that changes any precached file gets a new cache version, so a deploy is picked up the next time the app opens online. Files added to `public/` must be listed in the `serviceWorker` plugin options in `vite.config.ts` to be available offline. The service worker only runs in production builds (`npm run build && npm run preview`).
