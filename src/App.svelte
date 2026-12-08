<script lang="ts">
  import { onDestroy } from 'svelte'
  import { onNewBingo } from './board/bingo-celebration'
  import BingoAnnouncement from './BingoAnnouncement.svelte'
  import { createBoard, type Guess, type Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'
  import BoardSheet from './BoardSheet.svelte'
  import {
    connectLinkedGameStore,
    fetchTransport,
    localStorageStorage,
    mathRandom,
    realClock,
  } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY, categoryColour, type CategoryColour, type Difficulty } from './game/categories'
  import { createGame, type Turn } from './game/game'
  import { INCLUDED_DECKS } from './game/included-decks'
  import Equalizer from './Equalizer.svelte'
  import SnippetControls from './SnippetControls.svelte'
  import GuessField, { type GuessActions } from './GuessField.svelte'
  import GuessList from './GuessList.svelte'
  import HomeScreen from './HomeScreen.svelte'
  import HostLobby from './HostLobby.svelte'
  import JoinScreen from './JoinScreen.svelte'
  import LeaveGame from './LeaveGame.svelte'
  import {
    hostIfLinked,
    joinCodeFromUrl,
    joinLinkedGame,
    type LinkedGuest,
    type LinkedHost,
    type LinkedPlayer,
    type PlayerGuess,
  } from './linked/linked-game'
  import { forgetLinkedSession, rememberLinkedSession, resumeLinkedGame } from './linked/linked-resume'
  import type { LinkedTurn } from './linked/linked-turn'
  import PlayerList from './PlayerList.svelte'
  import { hideSongFromSystem } from './no-spoilers'
  import Roulette from './Roulette.svelte'
  import SettingsScreen from './SettingsScreen.svelte'
  import ShowJoinCode from './ShowJoinCode.svelte'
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
  let markedThisTurn = $state(board.turnMark !== undefined)
  let bingoCelebrations = $state(0)
  let difficulty = $state<Difficulty>(game.difficulty)
  let allowedSongCount = $state(game.allowedSongCount)
  let decks = $state(game.decks)
  let decades = $state(game.decades)
  let linked = $state(game.linked)
  let host = $state<LinkedHost>()
  let hostStarted = $state(false)
  let startingGame = false
  let hostingFailed = $state(false)
  let guest = $state<LinkedGuest>()
  let linkedPlayers = $state<LinkedPlayer[]>([])
  let bingoCaller = $state<string>()
  let linkedConnected = $state(true)
  let playerGuesses = $state<PlayerGuess[]>([])
  let stopFollowingPlayers: (() => void) | undefined
  let stopWatchingEnd: (() => void) | undefined
  let linkedTurn = $state<LinkedTurn>({ phase: 'waiting' })
  let stopFollowingTurn: (() => void) | undefined
  let stopMirroring: (() => void) | undefined
  const sharedJoinCode = takeJoinCodeFromUrl()
  let joinOpen = $state(sharedJoinCode !== undefined)
  let startedTake: { snippetUrl: string; take: number } | undefined
  let turnMarkingView = $state<
    | {
        colour: CategoryColour
        fromPreviousTurn: boolean
        awaitingGuess: boolean
        markedIndex: number | undefined
        hasFreeSquare: boolean
      }
    | undefined
  >()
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
      markedThisTurn = current.turnMark !== undefined
      readTurnMarking()
    }),
  )
  onDestroy(onNewBingo(board, () => bingoCelebrations++))
  onDestroy(() => stopFollowingPlayers?.())
  onDestroy(() => stopWatchingEnd?.())
  onDestroy(() => stopFollowingTurn?.())
  onDestroy(() => stopMirroring?.())

  void resumeLinkedGame({ storage: localStorageStorage, connect: connectLinkedGameStore })
    .then((resumed) => {
      if (host !== undefined || guest !== undefined) return
      if (resumed?.role === 'host') hostedLinkedGame(resumed.session, resumed.started)
      if (resumed?.role === 'guest') joinedAsGuest(resumed.session)
    })
    .catch(() => {})

  function takeJoinCodeFromUrl(): string | undefined {
    const joinCode = joinCodeFromUrl(location.href)
    if (joinCode !== undefined) history.replaceState(history.state, '', import.meta.env.BASE_URL)
    return joinCode
  }

  function followPlayers(session: LinkedHost | LinkedGuest | undefined) {
    stopFollowingPlayers?.()
    linkedPlayers = []
    bingoCaller = undefined
    linkedConnected = true
    playerGuesses = []
    if (session === undefined) {
      stopFollowingPlayers = undefined
      return
    }
    const stops = [
      session.subscribePlayers((players) => (linkedPlayers = players)),
      session.subscribeBingo((caller) => (bingoCaller = caller)),
      session.subscribeConnection((connected) => (linkedConnected = connected)),
      session.callBingos(board),
      session.subscribeGuesses((guesses) => (playerGuesses = guesses)),
      session.shareGuess(board),
    ]
    stopFollowingPlayers = () => stops.forEach((stop) => stop())
  }

  async function startGame() {
    if (startingGame) return
    startingGame = true
    hostingFailed = false
    unlockAudio()
    try {
      const linkedHost = await hostIfLinked({ game, connect: connectLinkedGameStore, random: mathRandom, now: Date.now })
      if (linkedHost === undefined) {
        void game.nextSong()
        return
      }
      hostedLinkedGame(linkedHost)
    } catch {
      hostingFailed = true
    } finally {
      startingGame = false
    }
  }

  function hostedLinkedGame(linkedHost: LinkedHost, started = false) {
    host = linkedHost
    hostStarted = started
    rememberLinkedSession(localStorageStorage, linkedHost)
    followPlayers(linkedHost)
  }

  function startHostedGame() {
    hostStarted = true
    stopMirroring?.()
    stopMirroring = host?.mirror(game)
    startTurn()
  }

  function leaveGame() {
    board.turnMarking?.close()
    game.leave()
    stopMirroring?.()
    stopMirroring = undefined
    if (host !== undefined) forgetLinkedSession(localStorageStorage)
    followPlayers(undefined)
    void host?.leave().catch(() => {})
    host = undefined
  }

  function joinedAsGuest(joined: LinkedGuest) {
    guest = joined
    joinOpen = false
    rememberLinkedSession(localStorageStorage, joined)
    followPlayers(joined)
    stopWatchingEnd = joined.onEnded(returnGuestHome)
    followTurn(joined)
  }

  function leaveAsGuest() {
    const leaving = guest
    returnGuestHome()
    void leaving?.leave().catch(() => {})
  }

  function returnGuestHome() {
    stopWatchingEnd?.()
    stopWatchingEnd = undefined
    guest = undefined
    forgetLinkedSession(localStorageStorage)
    followPlayers(undefined)
    followTurn(undefined)
  }

  function followTurn(session: LinkedGuest | undefined) {
    stopFollowingTurn?.()
    linkedTurn = { phase: 'waiting' }
    readTurnMarking()
    if (session === undefined) {
      stopFollowingTurn = undefined
      return
    }
    const stops = [
      session.subscribeTurn((current) => (linkedTurn = current)),
      session.followTurnMarking(board, readTurnMarking),
    ]
    stopFollowingTurn = () => stops.forEach((stop) => stop())
  }

  function syncTurnMarking(next: Turn) {
    if (guest !== undefined) return
    if (next.phase === 'revealed' && board.exists) board.openTurnMarking(categoryColour(next.category.id))
    if (next.phase === 'spinning' || next.phase === 'countdown' || next.phase === 'playing') board.startTurn()
    readTurnMarking()
  }

  function readTurnMarking() {
    const marking = board.turnMarking
    turnMarkingView =
      marking === undefined
        ? undefined
        : {
            colour: marking.colour,
            fromPreviousTurn: marking.fromPreviousTurn,
            awaitingGuess: marking.awaitingGuess !== undefined,
            markedIndex: marking.markedIndex,
            hasFreeSquare: marking.hasFreeSquare,
          }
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
    linked = game.linked
    settingsOpen = false
  }

  function openBoard() {
    if (!board.exists) board.startNew()
    boardOpen = true
  }

  function removeMark(index: number) {
    board.unmark(index)
  }

  const guessActions: GuessActions = {
    onwrite: (text) => board.writeGuess(text),
    onhandin: () => board.handInGuess(),
  }

  const hasTopBar = $derived(guest !== undefined || turn.phase !== 'idle' || (host !== undefined && !joinOpen))

  function startTurn() {
    unlockAudio()
    void game.nextSong()
  }
</script>

{#snippet previousTurnMarking()}
  {#if turnMarkingView?.fromPreviousTurn && turnMarkingView.awaitingGuess && turnMarkingView.hasFreeSquare}
    <button
      class="button primary mark-turn"
      style:background="var(--sector-{turnMarkingView.colour})"
      onclick={() => boardSheet?.openForTurn()}>Marcar el turno anterior</button
    >
  {/if}
{/snippet}

<main class:with-top-bar={hasTopBar}>
  {#if guest !== undefined}
    <section class="guest">
      <p class="pill">Partida {guest.joinCode}</p>
      {#if linkedTurn.phase === 'roulette'}
        <Roulette categories={CATEGORIES_BY_DIFFICULTY[linkedTurn.difficulty]} category={linkedTurn.category} />
        <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
        {@render previousTurnMarking()}
        <GuessList guesses={playerGuesses} revealed={false} />
      {:else if linkedTurn.phase === 'snippet'}
        <p class="pill category" style:background="var(--sector-{categoryColour(linkedTurn.category.id)})">
          {linkedTurn.category.label}
        </p>
        <Equalizer active />
        <p class="status">Sonando en el móvil del anfitrión</p>
        <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
        {@render previousTurnMarking()}
        <GuessList guesses={playerGuesses} revealed={false} />
      {:else if linkedTurn.phase === 'reveal'}
        <p class="pill category" style:background="var(--sector-{categoryColour(linkedTurn.category.id)})">
          {linkedTurn.category.label}
        </p>
        <SongCard card={linkedTurn.card} />
        <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
        <GuessList guesses={playerGuesses} revealed />
        {#if turnMarkingView !== undefined}
          <button
            class="button primary mark-turn"
            style:background="var(--sector-{categoryColour(linkedTurn.category.id)})"
            onclick={() => boardSheet?.openForTurn()}>Marcar en mi cartón</button
          >
        {/if}
      {:else}
        <p class="status">Esperando al anfitrión…</p>
        <PlayerList players={linkedPlayers} />
      {/if}
    </section>
  {:else if joinOpen}
    <JoinScreen
      initialJoinCode={sharedJoinCode ?? ''}
      join={async (joinCode, name) => joinLinkedGame({ store: await connectLinkedGameStore(), board, joinCode, name })}
      oncreateboard={() => board.startNew()}
      onjoined={joinedAsGuest}
      onclose={() => (joinOpen = false)}
    />
  {:else if host !== undefined && !hostStarted}
    <HostLobby {host} players={linkedPlayers} onstart={startHostedGame} />
  {:else if host !== undefined && turn.phase === 'idle'}
    <section class="guest">
      <p class="pill">Partida {host.joinCode}</p>
      <p class="status">Partida recuperada</p>
      <button class="button primary" onclick={startHostedGame}>Siguiente canción</button>
    </section>
  {:else if turn.phase === 'idle' && settingsOpen}
    <SettingsScreen {game} onclose={closeSettings} />
  {:else if turn.phase === 'idle' && boardOpen}
    <BoardScreen
      squares={boardSquares}
      {bingoLines}
      celebrations={bingoCelebrations}
      ontoggle={removeMark}
      newBoard={{ confirm: startingNewBoardLosesMarks, onstartnew: () => board.startNew() }}
      onclose={() => (boardOpen = false)}
    />
  {:else if turn.phase === 'idle'}
    <HomeScreen
      {difficulty}
      {decks}
      {decades}
      {allowedSongCount}
      {linked}
      onstart={startGame}
      onopensettings={() => (settingsOpen = true)}
      onopenboard={openBoard}
      onjoin={() => (joinOpen = true)}
    />
    {#if hostingFailed}
      <p class="notice" role="alert">No se pudo crear la partida conectada. Inténtalo de nuevo.</p>
    {/if}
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
      <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
      {#if host !== undefined}
        <GuessList guesses={playerGuesses} revealed={false} />
      {/if}
      {@render previousTurnMarking()}
    </section>
  {:else if turn.phase === 'countdown'}
    <section class="countdown">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <p class="status">Prepárate…</p>
      <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
      {#if host !== undefined}
        <GuessList guesses={playerGuesses} revealed={false} />
      {/if}
      {@render previousTurnMarking()}
    </section>
  {:else if turn.phase === 'playing'}
    <section class="playing">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <Equalizer active={turn.playback === 'running'} />
      <SnippetControls
        playback={turn.playback}
        onreplay={() => game.replay()}
        onpause={() => game.pause()}
        onresume={() => game.resume()}
      />
      <p class="status">{turn.playback === 'ended' ? 'Fin del fragmento' : turn.playback === 'paused' ? 'En pausa' : 'Sonando'}</p>
      <div class="controls">
        <button class="button primary" onclick={() => game.reveal()}>Ver carta</button>
      </div>
      <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
      {#if host !== undefined}
        <GuessList guesses={playerGuesses} revealed={false} />
      {/if}
      {@render previousTurnMarking()}
    </section>
  {:else}
    <section class="card">
      <p class="pill category" style:background="var(--sector-{categoryColour(turn.category.id)})">{turn.category.label}</p>
      <SongCard card={turn.card} />
      <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
      {#if host !== undefined}
        <GuessList guesses={playerGuesses} revealed />
      {/if}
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
  {#if !linkedConnected && (guest !== undefined || host !== undefined)}
    <p class="notice connection" role="status">Sin conexión. Reconectando…</p>
  {/if}
  {#if bingoCaller !== undefined && (guest !== undefined || (host !== undefined && hostStarted))}
    <BingoAnnouncement caller={bingoCaller} />
  {/if}
  {#if hasTopBar}
    <div class="top-bar">
      {#if guest !== undefined}
        <button class="link" onclick={leaveAsGuest}>← Salir</button>
      {:else if turn.phase !== 'idle'}
        <LeaveGame confirm={turn.phase !== 'exhausted' && turn.phase !== 'offline'} onleave={leaveGame} />
      {:else}
        <button class="link" onclick={leaveGame}>← Salir</button>
      {/if}
      <div class="top-bar-end">
        {#if host !== undefined && turn.phase !== 'idle'}
          <ShowJoinCode joinCode={host.joinCode} players={linkedPlayers} />
        {/if}
        {#if (turn.phase !== 'idle' || guest !== undefined) && boardSquares.length > 0}
          <BoardSheet
            bind:this={boardSheet}
            squares={boardSquares}
            {bingoLines}
            celebrations={bingoCelebrations}
            turnMarking={turnMarkingView && {
              ...turnMarkingView,
              onmark: (index) => board.turnMarking?.mark(index),
              onundo: () => board.turnMarking?.undo(),
            }}
          />
        {/if}
      </div>
    </div>
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game.snippetEnded()}></audio>
</main>

<style>
  .with-top-bar {
    padding-top: calc(max(16px, env(safe-area-inset-top)) + 48px);
  }

  .top-bar {
    position: absolute;
    top: env(safe-area-inset-top);
    right: max(8px, env(safe-area-inset-right));
    left: max(8px, env(safe-area-inset-left));
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 16px;
  }

  .top-bar-end {
    display: flex;
    gap: 4px;
  }

  .top-bar :global(.link) {
    white-space: nowrap;
    text-decoration: none;
  }

  .connection {
    position: fixed;
    bottom: calc(env(safe-area-inset-bottom) + 16px);
    left: 50%;
    transform: translateX(-50%);
    margin: 0;
  }

  .guest {
    display: grid;
    gap: 24px;
    justify-items: center;
    width: min(100%, 420px);
    text-align: center;
  }
</style>
