# Included Decks are curated CSVs, and a Song is identified by artist and title

The app ships several Included Decks, one per genre or theme, curated from public charts (Billboard, UK, Promusicae, Los40) and checked with `check-songs` so none of their Songs is Silent. We do not read Spotify playlists: since November 2024 Spotify hides editorial and algorithmic playlists and 30-second previews from new apps, and reading any playlist needs OAuth. Since the Snippet is already matched by artist and title (ADR 0001), the Spotify link carries nothing the game needs. A Song is therefore identified by its artist and title, and the Spotify link becomes optional.

## Consequences

- The draw order and the Silent Songs stored on the device were keyed by Spotify id; they are reset once, without a migration.
- Two Decks can contain the same Song; when both are selected it is drawn only once.
- Release years are curated by hand, since no free source gives the original release year reliably.
