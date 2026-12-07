# Temazo

A private, Hitster-style music guessing party game: the app plays a short piece of a song without revealing it, players guess, then the phone reveals the song as a card.

## Language

**Song**:
One entry players have to guess, identified by its Spotify track id and described by its title, release year and artist.
_Avoid_: Track, tune, row

**Deck**:
The full set of Songs the app draws from; one CSV file is one Deck.
_Avoid_: Playlist, list, catalogue

**Default Deck**:
The Deck shipped with the app; an imported Deck replaces it until the players switch back.
_Avoid_: Built-in list

**Snippet**:
The short audio excerpt of a Song (usually 30 seconds) that plays during a turn.
_Avoid_: Preview, fragment, clip

**Card**:
The revealed face of a Song, showing artist, year and title.
_Avoid_: Answer, result

**Reveal**:
The moment the Card is shown after the players finish guessing.
_Avoid_: Flip, show answer

**Silent Song**:
A Song for which no Snippet could be found; it is skipped and listed in settings.
_Avoid_: Broken song, missing song

**Roulette**:
The spin at the start of every turn that picks the Category players must guess for that Song.
_Avoid_: Wheel, disco ball, spinner

**Category**:
What players must guess about the current Song, such as its decade, its exact year or its title; one Category is picked per turn.
_Avoid_: Question, challenge, mode

**Difficulty**:
The set of five Categories the Roulette spins over: Beginners or Experts, mirroring the two sides of the official Hitster Bingo disco ball.
_Avoid_: Side, level
