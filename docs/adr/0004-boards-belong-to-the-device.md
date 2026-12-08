# Boards belong to the device, not to the Game

Each player keeps a Board on their own phone, and phones are not linked to each other: a Board works like the paper one, and only the phone running the Game knows the Turn's Category. The app is a static site with no backend, so linking phones into a shared Game would need a real-time service or WebRTC signalling, which we postpone until playing with phone Boards has proven worth it. Guest phones have no Game at all, so a Board cannot be part of one; it is stored on the device on its own, survives reloads and leaving a Game, and is only discarded when the player starts a new Board.

## Consequences

- This supersedes the consequences of ADR 0003 about Boards: a Game does not own players, Boards or Marks, and leaving a Game still ends it instead of suspending it.
- On the phone running the Game, marking is restricted to one square of the Turn's Category colour after the Reveal; guest phones mark any square freely.
- Bingo is derived from the Marks rather than stored, so removing a Mark can undo it.
- A linked Game (players joining by QR or code) is a candidate for a later iteration and would revisit where Boards live.
