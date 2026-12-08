# Guesses are judged in person, not by networked voting

Players write their Guess on their own phone before the Reveal so nobody can change it after seeing the Card, but the app does not decide whether a Guess is right: Titles and Artists are judged loosely (a typo or a missing "feat." still counts) and Songs carry no data on whether the Artist is a soloist or a group, so judgement stays with the players. We considered sending every Guess to every phone and letting the other players vote unanimously, but that needs a linked Game and a real-time service the static site does not have, and with unanimity a single phone whose screen locked would block every vote. For now each player shows their locked Guess, the table judges it aloud and the player accepts it on their own phone; networked voting may come in a future iteration together with the linked Game from ADR 0004.

## Consequences

- ADR 0004 stands: phones stay unlinked and guest phones still have no Game.
- A Mark can only follow an accepted Guess, so the Guess is what makes a Mark trustworthy rather than an automatic check.
