# Temazo

A private, Hitster-style music guessing party game: the app plays a short piece of a song without revealing it, players guess, then the phone reveals the song as a card.

## Language

**Song**:
One entry players have to guess, identified by its artist and title and described by its original release year; it may also carry a Spotify link.
_Avoid_: Track, tune, row

**Deck**:
A themed set of Songs, usually one music genre; one CSV file is one Deck. Players select one or more Decks and a game draws from all of them, each Song at most once.
_Avoid_: Playlist, list, catalogue

**Included Deck**:
A Deck shipped with the app, curated around one genre or theme. An imported Deck sits alongside the Included Decks and is selected the same way.
_Avoid_: Default Deck, built-in list

**Decade filter**:
The decades players allow in a game; only Songs released in an allowed decade are drawn from the selected Decks.
_Avoid_: Era, period

**Draw pile**:
The Songs from the selected Decks, in the allowed decades, that have not been drawn yet, in the order they will be drawn. It is kept on the Phone across Games and only starts over when players reshuffle it; Silent Songs never reach it.
_Avoid_: Queue, pool, draw order

**Game**:
One session of play, from starting it on the home screen until players leave it to return there; it plays with the Difficulty, Decks and Decade filter chosen before it started, which cannot change while it lasts. A Song drawn in one Game is not drawn again in the next until the Draw pile is reshuffled.
_Avoid_: Partida, session, round, match

**Phone**:
The device a player plays on. It keeps the player's Board and takes part in at most one Game at a time: as its Host, as a Guest, or as the only phone in a Game that is not linked.
_Avoid_: Device, client, app, session

**Linked Game**:
A Game the Host chooses to link before it starts, so other phones can join it with its Join code and every player follows the same Turn on their own phone; after the Reveal every phone shows each player's handed-in Guess. A Linked Game starts when the Host opens it with its Join code, before its first Turn, so its settings are fixed from then on. Whether a Game is linked cannot change while it lasts, and a Game that is not linked is played exactly as before.
_Avoid_: Online game, room, lobby, sala

**Host**:
The phone that starts and runs a Linked Game: it plays the Snippet, spins the Roulette and triggers the Reveal. Its player plays like everyone else. When the Host leaves, the Linked Game ends for everyone.
_Avoid_: Admin, master, anfitrión

**Guest**:
A phone that has joined a Linked Game under its player's name; it follows the Host's Turn and hands in its Guesses, but cannot drive the Game.
_Avoid_: Client, follower, invitado

**Join code**:
The short code, also shown as a QR, that the Host shares so Guests can join its Linked Game.
_Avoid_: Room code, PIN, código de sala

**Turn**:
One Song's passage through a Game: the Roulette, the Snippet and the Reveal. A Song only counts as drawn once its Card has been revealed.
_Avoid_: Round, play

**Snippet**:
The short audio excerpt of a Song (usually 30 seconds) that plays during a turn.
_Avoid_: Preview, fragment, clip

**Card**:
The revealed face of a Song, showing artist, year and title.
_Avoid_: Answer, result

**Card colour**:
The colour of a Card, set by its Song's decade: one colour per decade, with every Song before 1960 sharing one. Decks have no colour of their own.
_Avoid_: Decade colour, Deck colour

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

**Category colour**:
The colour with which Hitster Bingo identifies a Category; a Category keeps the same colour in both Difficulties.
_Avoid_: Sector colour, wheel colour

**Difficulty**:
The set of five Categories the Roulette spins over: Beginners or Experts, mirroring the two sides of the official Hitster Bingo disco ball.
_Avoid_: Side, level

**Board**:
A player's bingo grid on their own phone: 5×5 squares painted with the Category colours, five of each, with at most two squares of the same colour in any row, column or diagonal. It belongs to the device, not to a Game, and lasts until the player starts a new one.
_Avoid_: Card, scorecard, tablero

**Guess**:
What a player writes on their own phone for the Turn's Category before the Reveal; once handed in it cannot be changed, and after the Reveal the other players judge it aloud against the Card.
_Avoid_: Answer, response, respuesta

**Mark**:
A crossed square on a Board, in the colour of a Turn's Category, remembering that Turn's Guess. A player places it after the Reveal when the table accepted their handed-in Guess, and placing it is how they claim that acceptance; it can be placed until the next Reveal, and only the latest Turn's Mark can be undone.
_Avoid_: Cross, tick, point

**Bingo**:
A full row, column or diagonal of Marks on a Board; the first player to call one wins.
_Avoid_: Line, win
