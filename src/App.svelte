<script lang="ts">
  import { onDestroy } from 'svelte'
  import { onNewBingo } from './board/bingo-celebration'
  import BingoAnnouncement from './BingoAnnouncement.svelte'
  import type { Guess, Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'
  import {
    connectLinkedGameStore,
    fetchTransport,
    localStorageStorage,
    mathRandom,
    realClock,
  } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY } from './game/categories'
  import { startGame as startSessionGame, type Game } from './game/game'
  import { snapshotSettings, type GameSettings } from './game/game-settings'
  import { INCLUDED_DECKS } from './game/included-decks'
  import { summarizeGameSettings } from './game-summary'
  import GuessField, { type GuessActions } from './GuessField.svelte'
  import GuessList from './GuessList.svelte'
  import HomeScreen from './HomeScreen.svelte'
  import HostLobby from './HostLobby.svelte'
  import JoinScreen from './JoinScreen.svelte'
  import LeaveGame from './LeaveGame.svelte'
  import {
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
  import { createPhone, turnMarkingOf, type PhoneState, type PhoneTurnMarking } from './phone/phone'
  import { markTurnOnBoard, phoneTurnOfGame, type PhoneTurn } from './phone/phone-turn'
  import SettingsScreen from './SettingsScreen.svelte'
  import ShowJoinCode from './ShowJoinCode.svelte'
  import TurnBoard, { type TurnBoardMarking } from './TurnBoard.svelte'
  import TurnLayout, { type TurnActionBar } from './TurnLayout.svelte'
  import type { TurnStageView } from './TurnStage.svelte'

  const SILENT_SOURCE = `${import.meta.env.BASE_URL}silent.wav`

  const phone = createPhone({
    includedDecks: INCLUDED_DECKS,
    transport: fetchTransport,
    storage: localStorageStorage,
    random: mathRandom,
    clock: realClock,
    connect: connectLinkedGameStore,
    now: Date.now,
  })
  const { drawPile, preferences, board } = phone

  let audio: HTMLAudioElement
  let phoneState = $state<PhoneState>(phone.state)
  let game = $state<Game>()
  let hostTurn = $state<PhoneTurn>()
  let shownTurn: PhoneTurn | undefined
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
  let boardTurnMarking = $state<PhoneTurnMarking | undefined>()

  onDestroy(() => stopFollowingGame?.())
  onDestroy(
    phone.subscribe((next) => {
      phoneState = next
      if (next.kind === 'playing') showLocalTurn(next.turn)
    }),
  )
  onDestroy(
    board.subscribe((current) => {
      boardSquares = current.squares
      bingoLines = current.bingoLines
      startingNewBoardLosesMarks = current.startingNewLosesMarks
      guess = current.guess
      guessLocked = current.writingGuessLocked
      markedThisTurn = current.turnMark !== undefined
      boardTurnMarking = turnMarkingOf(current)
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
    unlockAudio()
    const hosted = await phone.start()
    if (hosted !== undefined) hostedLinkedGame(hosted.host, hosted.settings)
  }

  function followGame(settings: GameSettings) {
    stopFollowingGame?.()
    game = startSessionGame(settings, drawPile, { random: mathRandom, clock: realClock })
    stopFollowingGame = game?.subscribe((next) => {
      const turn = phoneTurnOfGame(next, settings.difficulty)
      markTurnOnBoard(board, turn)
      hostTurn = turn
      showLocalTurn(turn)
    })
  }

  function showLocalTurn(next: PhoneTurn) {
    if (next === shownTurn) return
    if (startsNewTurn(shownTurn?.stage ?? 'waiting', next.stage)) scrollToTop()
    shownTurn = next
    hideSongFromSystem()
    syncAudio(next)
  }

  function turnCommands() {
    return game ?? phone
  }

  function dropGame() {
    game?.leave()
    stopFollowingGame?.()
    stopFollowingGame = undefined
    game = undefined
    hostTurn = undefined
    shownTurn = undefined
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
    phone.leave()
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
    boardTurnMarking = turnMarkingOf(board)
    if (session === undefined) {
      stopFollowingTurn = undefined
      return
    }
    const stops = [
      session.subscribeTurn((current) => {
        if (startsNewTurn(linkedTurn.phase, current.phase)) scrollToTop()
        linkedTurn = current
      }),
      session.followTurnMarking(board, () => (boardTurnMarking = turnMarkingOf(board))),
    ]
    stopFollowingTurn = () => stops.forEach((stop) => stop())
  }

  const turnMarkingView = $derived(
    toTurnBoardMarking(phoneState.kind === 'playing' ? phoneState.turnMarking : boardTurnMarking),
  )

  function toTurnBoardMarking(marking: PhoneTurnMarking | undefined): TurnBoardMarking | undefined {
    if (marking === undefined) return undefined
    return {
      ...marking,
      onmark: (index) => board.turnMarking?.mark(index),
      onundo: () => board.turnMarking?.undo(),
    }
  }

  function syncAudio(next: PhoneTurn) {
    if (next.stage !== 'snippet' || next.snippet === undefined) {
      startedTake = undefined
      if (next.stage === 'card') audio?.pause()
      return
    }
    const { url, playback, take } = next.snippet
    if (playback === 'paused') {
      audio.pause()
      return
    }
    if (playback === 'ended') return
    if (startedTake?.snippetUrl === url && startedTake.take === take) {
      void audio.play()
      return
    }
    startedTake = { snippetUrl: url, take }
    if (audio.src !== url) audio.src = url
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

  const localTurn = $derived(phoneState.kind === 'playing' ? phoneState.turn : hostTurn)
  const inLocalGame = $derived(phoneState.kind === 'playing' || game !== undefined)
  const playingTurn = $derived(localTurn !== undefined && localTurn.stage !== 'waiting')
  const hasTopBar = $derived(guest !== undefined || playingTurn || (host !== undefined && !joinOpen))
  const hasBackLink = $derived(
    guest === undefined && !joinOpen && host === undefined && !inLocalGame && (settingsOpen || boardOpen),
  )

  const turnStage = $derived(localTurn === undefined ? undefined : localTurnStage(localTurn))
  const guestStage = $derived(guestTurnStage(linkedTurn))

  function localTurnStage(current: PhoneTurn): TurnStageView | undefined {
    switch (current.stage) {
      case 'roulette':
        return { phase: 'roulette', categories: current.categories, category: current.category }
      case 'countdown':
        return { phase: 'countdown', category: current.category }
      case 'snippet':
        return {
          phase: 'snippet',
          category: current.category,
          playing: current.snippet?.playback === 'running',
          controls: current.snippet && {
            playback: current.snippet.playback,
            onreplay: () => turnCommands().replay(),
            onpause: () => turnCommands().pause(),
            onresume: () => turnCommands().resume(),
          },
        }
      case 'card':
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

  const turnActionBar = $derived(localTurn === undefined ? {} : localTurnActionBar(localTurn))

  function localTurnActionBar(current: PhoneTurn): TurnActionBar {
    if (current.stage === 'snippet') return { action: { label: 'Ver carta', onclick: () => turnCommands().reveal() } }
    if (current.stage === 'card') return { action: { label: 'Siguiente canción', onclick: startTurn } }
    return {}
  }

  function scrollToTop() {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  function startTurn() {
    unlockAudio()
    void turnCommands().nextSong()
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
  {:else if !inLocalGame && settingsOpen}
    <SettingsScreen {drawPile} {preferences} onclose={() => (settingsOpen = false)} />
  {:else if !inLocalGame && boardOpen}
    <BoardScreen
      squares={boardSquares}
      {bingoLines}
      celebrations={bingoCelebrations}
      onremove={removeMark}
      newBoard={{ confirm: startingNewBoardLosesMarks, onstartnew: () => board.startNew() }}
      onclose={() => (boardOpen = false)}
    />
  {:else if !inLocalGame}
    <HomeScreen
      {drawPile}
      {preferences}
      onstart={startGame}
      onopensettings={() => (settingsOpen = true)}
      onopenboard={openBoard}
      onjoin={() => (joinOpen = true)}
    />
    {#if phoneState.kind === 'home' && phoneState.hostingFailed}
      <p class="notice" role="alert">No se pudo crear la partida conectada. Inténtalo de nuevo.</p>
    {/if}
  {:else if localTurn?.stage === 'exhausted'}
    <section class="exhausted">
      <p class="status">¡Se acabaron los temazos!</p>
      <div class="controls">
        <button class="button primary" onclick={() => turnCommands().reshuffle()}>Barajar de nuevo</button>
      </div>
    </section>
  {:else if localTurn?.stage === 'offline'}
    <section class="offline">
      <p class="status">Necesitas conexión para escuchar los temazos</p>
      <div class="controls">
        <button class="button primary" onclick={startTurn}>Reintentar</button>
      </div>
    </section>
  {:else if turnStage !== undefined}
    <TurnLayout stage={turnStage} actionBar={turnActionBar}>
      {@render turnBody(localTurn?.stage === 'card', host !== undefined)}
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
        <LeaveGame confirm={localTurn?.stage !== 'exhausted' && localTurn?.stage !== 'offline'} onleave={leaveGame} />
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
  <audio bind:this={audio} preload="auto" onended={() => turnCommands().snippetEnded()}></audio>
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
