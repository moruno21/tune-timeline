<script lang="ts">
  import { onDestroy } from 'svelte'
  import { onNewBingo } from './board/bingo-celebration'
  import { createBoard, type Guess, type Square, type TurnMarking } from './board/board'
  import BoardScreen from './BoardScreen.svelte'
  import BoardSheet from './BoardSheet.svelte'
  import { fetchTransport, localStorageStorage, mathRandom, realClock } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY, categoryColour, type Difficulty } from './game/categories'
  import { createGame, type Turn } from './game/game'
  import { INCLUDED_DECKS } from './game/included-decks'
  import Equalizer from './Equalizer.svelte'
  import type { GuessActions } from './GuessField.svelte'
  import HomeScreen from './HomeScreen.svelte'
  import LeaveGame from './LeaveGame.svelte'
  import { hideSongFromSystem } from './no-spoilers'
  import Roulette from './Roulette.svelte'
  import SettingsScreen from './SettingsScreen.svelte'
  import SongCard from './SongCard.svelte'

  const SILENT_SOURCE = `${import.meta.env.BASE_URL}silent.wav`

  const game = createGame({
    includedDecks: INCLUDED_DECKS,
    transport: fetchTransport,
    storage: localStorageStorage,
    random: mathRandom,
    clock: realClock,
  })

  const board = createBoard({ storage: localStorageStorage, random: mathRandom })

  let audio: HTMLAudioElement
  let turn = $state<Turn>(game.turn)
  let settingsOpen = $state(false)
  let boardOpen = $state(false)
  let boardSquares = $state<Square[]>(board.squares)
  let bingoLines = $state<number[][]>(board.bingoLines)
  let startingNewBoardLosesMarks = $state(board.startingNewLosesMarks)
  let guess = $state<Guess>(board.guess)
  let guessLocked = $state(board.writingGuessLocked)
  let bingoCelebrations = $state(0)
  let difficulty = $state<Difficulty>(game.difficulty)
  let allowedSongCount = $state(game.allowedSongCount)
  let decks = $state(game.decks)
  let decades = $state(game.decades)
  let startedTake: { snippetUrl: string; take: number } | undefined
  let turnMarking: TurnMarking | undefined
  let turnMarkingView = $state<{ markedIndex: number | undefined; hasFreeSquare: boolean } | undefined>()
  let boardSheet = $state<ReturnType<typeof BoardSheet>>()

  const unsubscribe = game.subscribe((next) => {
    turn = next
    hideSongFromSystem()
    syncAudio(next)
    syncTurnMarking(next)
  })
  onDestroy(unsubscribe)
  onDestroy(
    board.subscribe((current) => {
      boardSquares = current.squares
      bingoLines = current.bingoLines
      startingNewBoardLosesMarks = current.startingNewLosesMarks
      guess = current.guess
      guessLocked = current.writingGuessLocked
      readTurnMarking()
    }),
  )
  onDestroy(onNewBingo(board, () => bingoCelebrations++))

  function syncTurnMarking(next: Turn) {
    if (next.phase === 'revealed') {
      if (turnMarking === undefined && board.exists) turnMarking = board.openTurnMarking(categoryColour(next.category.id))
    } else {
      turnMarking?.close()
      turnMarking = undefined
    }
    readTurnMarking()
  }

  function readTurnMarking() {
    turnMarkingView =
      turnMarking === undefined
        ? undefined
        : { markedIndex: turnMarking.markedIndex, hasFreeSquare: turnMarking.hasFreeSquare }
  }

  function syncAudio(next: Turn) {
    if (next.phase !== 'playing') {
      startedTake = undefined
      if (next.phase === 'revealed' || next.phase === 'idle') audio?.pause()
      return
    }
    if (next.playback === 'paused') {
      audio.pause()
      return
    }
    if (next.playback === 'ended') return
    if (startedTake?.snippetUrl === next.snippetUrl && startedTake.take === next.take) {
      void audio.play()
      return
    }
    startedTake = { snippetUrl: next.snippetUrl, take: next.take }
    if (audio.src !== next.snippetUrl) audio.src = next.snippetUrl
    audio.currentTime = 0
    void audio.play()
  }

  function unlockAudio() {
    audio.src = SILENT_SOURCE
    void audio.play().catch(() => {})
  }

  function closeSettings() {
    difficulty = game.difficulty
    allowedSongCount = game.allowedSongCount
    decks = game.decks
    decades = game.decades
    settingsOpen = false
  }

  function openBoard() {
    if (!board.exists) board.startNew()
    boardOpen = true
  }

  function toggleMark(index: number) {
    if (boardSquares[index]?.marked) board.unmark(index)
    else board.mark(index)
  }

  const guessActions: GuessActions = {
    onwrite: (text) => board.writeGuess(text),
    onhandin: () => board.handInGuess(),
    onaccept: () => board.acceptGuess(),
    onreject: () => board.rejectGuess(),
  }

  function startTurn() {
    unlockAudio()
    void game.nextSong()
  }
</script>

<main>
  {#if turn.phase === 'idle' && settingsOpen}
    <SettingsScreen {game} onclose={closeSettings} />
  {:else if turn.phase === 'idle' && boardOpen}
    <BoardScreen
      squares={boardSquares}
      {bingoLines}
      celebrations={bingoCelebrations}
      {guess}
      {guessActions}
      ontoggle={toggleMark}
      confirmStartNew={startingNewBoardLosesMarks}
      onstartnew={() => board.startNew()}
      onclose={() => (boardOpen = false)}
    />
  {:else if turn.phase === 'idle'}
    <HomeScreen
      {difficulty}
      {decks}
      {decades}
      {allowedSongCount}
      onstart={startTurn}
      onopensettings={() => (settingsOpen = true)}
      onopenboard={openBoard}
    />
  {:else if turn.phase === 'exhausted'}
    <section class="exhausted">
      <p class="status">¡Se acabaron los temazos!</p>
      <div class="controls">
        <button class="button primary" onclick={() => game.reshuffle()}>Barajar de nuevo</button>
      </div>
    </section>
  {:else if turn.phase === 'offline'}
    <section class="offline">
      <p class="status">Necesitas conexión para escuchar los temazos</p>
      <div class="controls">
        <button class="button primary" onclick={startTurn}>Reintentar</button>
      </div>
    </section>
  {:else if turn.phase === 'spinning'}
    <section class="spinning">
      <Roulette categories={CATEGORIES_BY_DIFFICULTY[difficulty]} category={turn.category} />
    </section>
  {:else if turn.phase === 'countdown'}
    <section class="countdown">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <p class="status">Prepárate…</p>
    </section>
  {:else if turn.phase === 'playing'}
    <section class="playing">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <Equalizer active={turn.playback === 'running'} />
      <p class="status">{turn.playback === 'ended' ? 'Fin del fragmento' : turn.playback === 'paused' ? 'En pausa' : 'Sonando'}</p>
      <div class="controls">
        <button class="button secondary" onclick={() => game.replay()}>Repetir</button>
        {#if turn.playback === 'running'}
          <button class="button secondary" onclick={() => game.pause()}>Parar</button>
        {:else if turn.playback === 'paused'}
          <button class="button secondary" onclick={() => game.resume()}>Seguir</button>
        {/if}
        <button class="button primary" onclick={() => game.reveal()}>Ver carta</button>
      </div>
    </section>
  {:else}
    <section class="card">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <SongCard card={turn.card} />
      {#if turnMarkingView !== undefined}
        <button
          class="button primary mark-turn"
          style:background="var(--sector-{categoryColour(turn.category.id)})"
          onclick={() => boardSheet?.openForTurn()}>Marcar en mi cartón</button
        >
      {/if}
      <button class="button primary next" onclick={startTurn}>Siguiente canción</button>
    </section>
  {/if}
  {#if turn.phase !== 'idle'}
    <LeaveGame confirm={turn.phase !== 'exhausted' && turn.phase !== 'offline'} onleave={() => game.leave()} />
    {#if boardSquares.length > 0}
      <BoardSheet
        bind:this={boardSheet}
        squares={boardSquares}
        {bingoLines}
        celebrations={bingoCelebrations}
        {guess}
        {guessLocked}
        {guessActions}
        onunmark={(index) => board.unmark(index)}
        turnMarking={turnMarkingView && {
          ...turnMarkingView,
          onmark: (index) => turnMarking?.mark(index),
          onundo: () => turnMarking?.undo(),
        }}
        confirmStartNew={startingNewBoardLosesMarks}
        onstartnew={() => board.startNew()}
      />
    {/if}
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game.snippetEnded()}></audio>
</main>
