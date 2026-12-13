<script lang="ts">
  import { onDestroy } from 'svelte'
  import { onNewBingo } from './board/bingo-celebration'
  import BingoAnnouncement from './BingoAnnouncement.svelte'
  import { createBoard, type Guess, type Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'
  import {
    connectLinkedGameStore,
    fetchTransport,
    localStorageStorage,
    mathRandom,
    realClock,
  } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY, categoryColour } from './game/categories'
  import { createDrawPile } from './game/draw-pile'
  import { startGame as startSessionGame, type Game, type Turn } from './game/game'
  import { snapshotSettings, type GameSettings } from './game/game-settings'
  import { INCLUDED_DECKS } from './game/included-decks'
  import { createPreferences } from './game/preferences'
  import { summarizeGameSettings } from './game-summary'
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
  import { startsNewTurn } from './new-turn'
  import { hideSongFromSystem } from './no-spoilers'
  import SettingsScreen from './SettingsScreen.svelte'
  import ShowJoinCode from './ShowJoinCode.svelte'
  import TurnBoard, { type TurnBoardMarking } from './TurnBoard.svelte'
  import TurnLayout, { type TurnActionBar } from './TurnLayout.svelte'
  import type { TurnStageView } from './TurnStage.svelte'

  const SILENT_SOURCE = `${import.meta.env.BASE_URL}silent.wav`

  const phoneDependencies = {
    includedDecks: INCLUDED_DECKS,
    transport: fetchTransport,
    storage: localStorageStorage,
    random: mathRandom,
  }
  const drawPile = createDrawPile(phoneDependencies)
  const preferences = createPreferences({ storage: localStorageStorage })

  const board = createBoard({ storage: localStorageStorage, random: mathRandom })

  let audio: HTMLAudioElement
  let game = $state<Game>()
  let turn = $state<Turn>()
  let stopFollowingGame: (() => void) | undefined
  let settingsOpen = $state(false)
  let boardOpen = $state(false)
  let boardSquares = $state<Square[]>(board.squares)
  let bingoLines = $state<number[][]>(board.bingoLines)
  let startingNewBoardLosesMarks = $state(board.startingNewLosesMarks)
  let guess = $state<Guess>(board.guess)
  let guessLocked = $state(board.writingGuessLocked)
  let markedThisTurn = $state(board.turnMark !== undefined)
  let bingoCelebrations = $state(0)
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
  let turnMarkingView = $state<TurnBoardMarking | undefined>()

  onDestroy(() => stopFollowingGame?.())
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
      if (resumed?.role === 'host')
        hostedLinkedGame(resumed.session, { ...snapshotSettings(preferences, drawPile), linked: true }, resumed.started)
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
      const settings = snapshotSettings(preferences, drawPile)
      const linkedHost = await hostIfLinked({ settings, connect: connectLinkedGameStore, random: mathRandom, now: Date.now })
      if (linkedHost !== undefined) hostedLinkedGame(linkedHost, settings)
      else followGame(settings)
    } catch {
      hostingFailed = true
    } finally {
      startingGame = false
    }
  }

  function followGame(settings: GameSettings) {
    stopFollowingGame?.()
    game = startSessionGame(settings, drawPile, { random: mathRandom, clock: realClock })
    stopFollowingGame = game?.subscribe((next) => {
      if (startsNewTurn(turn?.phase ?? 'lobby', next.phase)) scrollToTop()
      turn = next
      hideSongFromSystem()
      syncAudio(next)
      syncTurnMarking(next)
    })
  }

  function dropGame() {
    game?.leave()
    stopFollowingGame?.()
    stopFollowingGame = undefined
    game = undefined
    turn = undefined
    startedTake = undefined
    audio?.pause()
  }

  function hostedLinkedGame(linkedHost: LinkedHost, settings: GameSettings, started = false) {
    host = linkedHost
    hostStarted = started
    rememberLinkedSession(localStorageStorage, linkedHost)
    followPlayers(linkedHost)
    followGame(settings)
  }

  function startHostedGame() {
    if (game === undefined) return
    hostStarted = true
    stopMirroring?.()
    stopMirroring = host?.mirror(game)
    unlockAudio()
    void game.nextSong()
  }

  function leaveGame() {
    board.turnMarking?.close()
    dropGame()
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
      session.subscribeTurn((current) => {
        if (startsNewTurn(linkedTurn.phase, current.phase)) scrollToTop()
        linkedTurn = current
      }),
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
      marking === undefined || (marking.fromPreviousTurn && marking.markableIndices.length === 0)
        ? undefined
        : {
            fromPreviousTurn: marking.fromPreviousTurn,
            awaitingGuess: marking.awaitingGuess !== undefined,
            markable: marking.markableIndices,
            markedIndex: marking.markedIndex,
            hasFreeSquare: marking.hasFreeSquare,
            onmark: (index) => board.turnMarking?.mark(index),
            onundo: () => board.turnMarking?.undo(),
          }
  }

  function syncAudio(next: Turn) {
    if (next.phase !== 'playing') {
      startedTake = undefined
      if (next.phase === 'revealed') audio?.pause()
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

  const playingTurn = $derived(turn !== undefined && turn.phase !== 'lobby')
  const hasTopBar = $derived(guest !== undefined || playingTurn || (host !== undefined && !joinOpen))
  const hasBackLink = $derived(
    guest === undefined && !joinOpen && host === undefined && game === undefined && (settingsOpen || boardOpen),
  )

  const turnStage = $derived(turn === undefined ? undefined : localTurnStage(turn))
  const guestStage = $derived(guestTurnStage(linkedTurn))

  function localTurnStage(current: Turn): TurnStageView | undefined {
    switch (current.phase) {
      case 'spinning':
        return {
          phase: 'roulette',
          categories: CATEGORIES_BY_DIFFICULTY[game?.settings.difficulty ?? 'beginners'],
          category: current.category,
        }
      case 'countdown':
        return { phase: 'countdown', category: current.category }
      case 'playing':
        return {
          phase: 'snippet',
          category: current.category,
          playing: current.playback === 'running',
          controls: {
            playback: current.playback,
            onreplay: () => game?.replay(),
            onpause: () => game?.pause(),
            onresume: () => game?.resume(),
          },
        }
      case 'revealed':
        return { phase: 'card', category: current.category, card: current.card }
      default:
        return undefined
    }
  }

  function guestTurnStage(current: LinkedTurn): TurnStageView | undefined {
    switch (current.phase) {
      case 'roulette':
        return { phase: 'roulette', categories: CATEGORIES_BY_DIFFICULTY[current.difficulty], category: current.category }
      case 'snippet':
        return { phase: 'snippet', category: current.category, playing: true }
      case 'reveal':
        return { phase: 'card', category: current.category, card: current.card }
      default:
        return undefined
    }
  }

  const turnActionBar = $derived(turn === undefined ? {} : localTurnActionBar(turn))

  function localTurnActionBar(current: Turn): TurnActionBar {
    if (current.phase === 'playing') return { action: { label: 'Ver carta', onclick: () => game?.reveal() } }
    if (current.phase === 'revealed') return { action: { label: 'Siguiente canción', onclick: startTurn } }
    return {}
  }

  function scrollToTop() {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  function startTurn() {
    unlockAudio()
    void game?.nextSong()
  }
</script>

{#snippet turnBoard()}
  <TurnBoard
    squares={boardSquares}
    {bingoLines}
    celebrations={bingoCelebrations}
    marking={turnMarkingView}
  />
{/snippet}

{#snippet turnBody(revealed: boolean, showsGuesses: boolean)}
  <GuessField {guess} locked={guessLocked} marked={markedThisTurn} {...guessActions} />
  {@render turnBoard()}
  {#if showsGuesses}
    <GuessList guesses={playerGuesses} {revealed} />
  {/if}
{/snippet}

<main class:with-top-bar={hasTopBar || hasBackLink}>
  {#if guest !== undefined}
    {#if guestStage !== undefined}
      <TurnLayout stage={guestStage}>
        {@render turnBody(linkedTurn.phase === 'reveal', true)}
      </TurnLayout>
    {:else}
      <section class="guest">
        <p class="pill">Partida {guest.joinCode}</p>
        <p class="status">Esperando al anfitrión…</p>
        <PlayerList players={linkedPlayers} />
        {@render turnBoard()}
      </section>
    {/if}
  {:else if joinOpen}
    <JoinScreen
      initialJoinCode={sharedJoinCode ?? ''}
      join={async (joinCode, name) => joinLinkedGame({ store: await connectLinkedGameStore(), board, joinCode, name })}
      oncreateboard={() => board.startNew()}
      onjoined={joinedAsGuest}
      onclose={() => (joinOpen = false)}
    />
  {:else if host !== undefined && !hostStarted}
    <HostLobby
      {host}
      players={linkedPlayers}
      settings={game && summarizeGameSettings(game.settings, $drawPile.decks)}
      onstart={startHostedGame}
    />
  {:else if host !== undefined && !playingTurn}
    <section class="guest">
      <p class="pill">Partida {host.joinCode}</p>
      <p class="status">Partida recuperada</p>
      <button class="button primary" onclick={startHostedGame}>Siguiente canción</button>
    </section>
  {:else if game === undefined && settingsOpen}
    <SettingsScreen {drawPile} {preferences} onclose={() => (settingsOpen = false)} />
  {:else if game === undefined && boardOpen}
    <BoardScreen
      squares={boardSquares}
      {bingoLines}
      celebrations={bingoCelebrations}
      onremove={removeMark}
      newBoard={{ confirm: startingNewBoardLosesMarks, onstartnew: () => board.startNew() }}
      onclose={() => (boardOpen = false)}
    />
  {:else if game === undefined}
    <HomeScreen
      {drawPile}
      {preferences}
      onstart={startGame}
      onopensettings={() => (settingsOpen = true)}
      onopenboard={openBoard}
      onjoin={() => (joinOpen = true)}
    />
    {#if hostingFailed}
      <p class="notice" role="alert">No se pudo crear la partida conectada. Inténtalo de nuevo.</p>
    {/if}
  {:else if turn?.phase === 'exhausted'}
    <section class="exhausted">
      <p class="status">¡Se acabaron los temazos!</p>
      <div class="controls">
        <button class="button primary" onclick={() => game?.reshuffle()}>Barajar de nuevo</button>
      </div>
    </section>
  {:else if turn?.phase === 'offline'}
    <section class="offline">
      <p class="status">Necesitas conexión para escuchar los temazos</p>
      <div class="controls">
        <button class="button primary" onclick={startTurn}>Reintentar</button>
      </div>
    </section>
  {:else if turnStage !== undefined}
    <TurnLayout stage={turnStage} actionBar={turnActionBar}>
      {@render turnBody(turn?.phase === 'revealed', host !== undefined)}
    </TurnLayout>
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
      {:else if playingTurn}
        <LeaveGame confirm={turn?.phase !== 'exhausted' && turn?.phase !== 'offline'} onleave={leaveGame} />
      {:else}
        <button class="link" onclick={leaveGame}>← Salir</button>
      {/if}
      <div class="top-bar-end">
        {#if host !== undefined && playingTurn}
          <ShowJoinCode joinCode={host.joinCode} players={linkedPlayers} />
        {/if}
      </div>
    </div>
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game?.snippetEnded()}></audio>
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

  main:has(:global(.action-bar)) .connection {
    bottom: calc(env(safe-area-inset-bottom) + var(--action-bar-height) + 8px);
  }

  .guest {
    display: grid;
    gap: 24px;
    justify-items: center;
    width: min(100%, 420px);
    text-align: center;
  }
</style>
