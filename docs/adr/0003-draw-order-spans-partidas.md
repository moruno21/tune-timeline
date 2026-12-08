# The draw order spans Partidas

A Partida ends when players leave it to return to the home screen, but the order in which Songs are drawn is kept on the device across Partidas and only restarts when the Decks are reshuffled. The same group plays several Partidas in a night, and the Included Decks are small enough that restarting the draw on every Partida would bring back Songs the players just heard. A Song counts as drawn only once its Card is revealed, so a Song left behind by leaving a Partida mid-Turn goes back to the remaining draw.

## Consequences

- Bingo boards, planned for a later iteration, will give a Partida its own state (players, boards, marked squares) without owning the draw order.
- When Partidas hold state worth keeping, leaving one will suspend it instead of ending it, and the home screen will offer to continue it.
