# Linked Games sync through Firebase Realtime Database

A Linked Game lets Guests join the Host's Game with a Join code and follow its Turn on their own phones, so the static site needs a real-time channel between phones without paying for or running a server. We chose Firebase Realtime Database on the free Spark plan (100 simultaneous connections, 1 GB stored, 10 GB downloaded per month), used only from the client: the Host writes the Game's state under its Join code and every phone subscribes to it. Because the state lives in the database, a phone whose screen locked or that reloaded reads it again and catches up, including Guests who join mid-Game. We considered WebRTC between phones (PeerJS, Trystero), which drops when a screen locks and is blocked on some mobile networks; Cloudflare Durable Objects or PartyKit, which mean deploying and maintaining server code; and Supabase Realtime, whose free projects pause after a week without activity and whose Broadcast keeps no state for phones that reconnect.

## Consequences

- The Host is the only writer of the Game and Turn state; each player writes only their own node (name, Guess, verdict). Anonymous authentication and security rules enforce this.
- Guesses stay hidden from other phones until the Reveal; before it, phones only see who has handed one in. After it, every phone shows each player's Guess in large type with the player's own accept or reject verdict. Judging stays in person and each player still accepts only their own Guess (ADR 0005); networked voting is left for a later iteration, as a Game setting.
- Boards still belong to the device (ADR 0004). A Guest marks under the same rule as the Host, one square of the Turn's Category colour after the Reveal and an accepted Guess, and a Bingo is announced to every phone.
- Linking is chosen before a Game starts and cannot change while it lasts. A Game that is not linked never touches Firebase and keeps every rule of ADRs 0003, 0004 and 0005, so play without a network still works.
- When the Host leaves, the Linked Game ends for everyone and the Host deletes its data; a new Game also deletes Games older than 24 hours. `onDisconnect` is not used, since it would end a Game whenever the Host's screen locked.
- The Firebase web config is committed to the repo; it is public by design and access is guarded by the security rules.
- The `LinkedGameStore` port stays path-based, and the database schema (paths, stored shapes, parsers and encoders) lives in one internal file, `linked-game-database.ts`, that a test checks against `database.rules.json`.
