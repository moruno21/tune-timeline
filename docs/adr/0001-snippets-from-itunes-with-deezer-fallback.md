# Snippets come from iTunes, with Deezer as fallback, matched by artist and title

The Deck stores Spotify links, but Spotify no longer exposes 30-second previews to new apps (removed November 2024) and its Web Playback SDK needs Premium and OAuth. We look up each Song's Snippet at runtime: first the iTunes Search API (plain `fetch`, it sends `Access-Control-Allow-Origin: *`), then Deezer via JSONP (it sends no CORS origin header). We cache the matched provider id, never the audio URL, because Deezer preview URLs are signed and expire.

## Consequences

- Matching by artist and title can pick a live version, remix or cover, so matching is strict (artist must match; live/remix/karaoke/unplugged titles are rejected) and a `check-songs` script reports what each Song matched.
- The CSV keeps its print format (`type,url,top,center,bottom`, where `top` is the title and `bottom` the artist), even though the Card shows the artist on top.
