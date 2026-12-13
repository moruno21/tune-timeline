# Domain modules persist through KeyValueStorage, not repositories

The Draw pile, the Board, the remembered Linked Game session, preferences and the Snippet cache are stored through the generic `KeyValueStorage` port, and each module owns its storage keys, its JSON format and its migrations (such as the dropped Spotify-id keys, or a stored `accepted` Guess read back as handed in). We considered giving each of them a domain-shaped repository and rejected it: every repository would have a single adapter, localStorage, so the seam would be hypothetical, while `KeyValueStorage` already has two real adapters (`localStorageStorage` and `InMemoryStorage`) that let tests exercise persistence and migrations through the real interface. Where the encoding is large enough to blur the domain rules, it moves into an internal storage file of the same module instead of behind a new port.

## Consequences

- Revisit this when one of these needs a second store, for example a Board kept in the Linked Game's database: that is when a repository gains a second adapter.
