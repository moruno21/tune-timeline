# Placing a Mark claims the table's acceptance

ADR 0005 had each player accept or reject their own handed-in Guess on their phone before marking, and the Linked Game later showed that verdict to every phone as a tick or a cross. The step could not be checked: a player could accept any Guess to unlock their Board, so it only added a tap and a second mode to the Board. We dropped it. After the Reveal, a player whose handed-in Guess the table accepted aloud simply places a Mark in the colour of the Turn's Category, and the other phones show a tick next to every player who marked. Rejection is never recorded: a player the table rejected just does not mark.

## Consequences

- Replaces the ADR 0005 consequence that a Mark follows an accepted Guess: a Mark now follows a handed-in Guess, and placing it is the acceptance. Judging stays in person, as ADR 0005 decided.
- A Guess is only ever a draft or handed in; there is no accepted or rejected state, and no cross is shown.
- A Mark can be placed until the next Reveal, so a quick Host does not cost anyone their square, and only the latest Turn's Mark can be undone.
