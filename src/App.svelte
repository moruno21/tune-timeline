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
    type LinkedPlayer,
    type PlayerGuess,
  } from './linked/linked-game'
  import { forgetLinkedSession, rememberLinkedSession, resumeLinkedGame } from './linked/linked-resume'
  import type { LinkedTurn } from './linked/linked-turn'
  import PlayerList from './PlayerList.svelte'
  import { startsNewTurn } from './new-turn'
  import { hideSongFromSystem } from './no-spoilers'
  import { createPhone, turnMarkingOf, type PhoneState, type PhoneTurnMarking } from './phone/phone'
  import type { PhoneTurn } from './phone/phone-turn'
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
  let shownTurn: PhoneTurn | undefined
  let settingsOpen = $state(false)
  let boardOpen = $state(false)
  let boardSquares = $state<Square[]>(board.squares)
  let bingoLines = $state<number[][]>(board.bingoLines)
  let startingNewBoardLosesMarks = $state(board.startingNewLosesMarks)
  let guess = $state<Guess>(board.guess)
  let guessLocked = $state(board.writingGuessLocked)
  let markedThisTurn = $state(board.turnMark !== undefined)
  let bingoCelebrations = $state(0)
  let guest = $state<LinkedGuest>()
  let linkedPlayers = $state<LinkedPlayer[]>([])
  let bingoCaller = $state<string>()
  let linkedConnected = $state(true)
  let playerGuesses = $state<PlayerGuess[]>([])
  let stopFollowingPlayers: (() => void) | undefined
  let stopWatchingEnd: (() => void) | undefined
  let linkedTurn = $state<LinkedTurn>({ phase: 'waiting' })
  let stopFollowingTurn: (() => void) | undefined
  const sharedJoinCode = takeJoinCodeFromUrl()
  let joinOpen = $state(sharedJoinCode !== undefined)
  let startedTake: { snippetUrl: string; take: number } | undefined
  let boardTurnMarking = $state<PhoneTurnMarking | undefined>()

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

  void resumeLinkedGame({ storage: localStorageStorage, connect: connectLinkedGameStore })
    .then((resumed) => {
      if (guest !== undefined) return
      if (resumed?.role === 'host') phone.resumeHosting(resumed.session, resumed.started)
      if (resumed?.role === 'guest') joinedAsGuest(resumed.session)
    })
    .catch(() => {})

  function takeJoinCodeFromUrl(): string | undefined {
    const joinCode = joinCodeFromUrl(location.href)
    if (joinCode !== undefined) history.replaceState(history.state, '', import.meta.env.BASE_URL)
    return joinCode
  }

  function followGuestPlayers(session: LinkedGuest | undefined) {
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
    await phone.start()
  }

  function showLocalTurn(next: PhoneTurn) {
    if (next === shownTurn) return
    if (startsNewTurn(shownTurn?.stage ?? 'waiting', next.stage)) scrollToTop()
    shownTurn = next
    hideSongFromSystem()
    syncAudio(next)
  }

  function startHostedGame(name?: string) {
    unlockAudio()
    phone.startHostedGame(name)
  }

  function leaveGame() {
    phone.leave()
    shownTurn = undefined
    startedTake = undefined
    audio?.pause()
  }

  function joinedAsGuest(joined: LinkedGuest) {
    guest = joined
    joinOpen = false
    rememberLinkedSession(localStorageStorage, joined)
    followGuestPlayers(joined)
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
    followGuestPlayers(undefined)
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

  const hosted = $derived(
    phoneState.kind === 'lobby' || (phoneState.kind === 'playing' && phoneState.role === 'host')
      ? phoneState
      : undefined,
  )
  const hostPlaying = $derived(phoneState.kind === 'playing' && phoneState.role === 'host' ? phoneState : undefined)
  const localTurn = $derived(phoneState.kind === 'playing' ? phoneState.turn : undefined)
  const inLocalGame = $derived(phoneState.kind !== 'home')
  const playingTurn = $derived(localTurn !== undefined && localTurn.stage !== 'waiting')
  const hasTopBar = $derived(guest !== undefined || playingTurn || (hosted !== undefined && !joinOpen))
  const hasBackLink = $derived(guest === undefined && !joinOpen && !inLocalGame && (settingsOpen || boardOpen))
  const connected = $derived(guest !== undefined ? linkedConnected : (hosted?.connected ?? true))
  const shownBingoCaller = $derived(guest !== undefined ? bingoCaller : hostPlaying?.bingoCaller)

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
            onreplay: () => phone.replay(),
            onpause: () => phone.pause(),
            onresume: () => phone.resume(),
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
    if (current.stage === 'snippet') return { action: { label: 'Ver carta', onclick: () => phone.reveal() } }
    if (current.stage === 'card') return { action: { label: 'Siguiente canción', onclick: startTurn } }
    return {}
  }

  function scrollToTop() {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  function startTurn() {
    unlockAudio()
    void phone.nextSong()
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
    <GuessList guesses={hostPlaying?.guesses ?? playerGuesses} {revealed} />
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
  {:else if phoneState.kind === 'lobby'}
    <HostLobby
      joinCode={phoneState.joinCode}
      players={phoneState.players}
      settings={summarizeGameSettings(phoneState.settings, $drawPile.decks)}
      onname={(name) => phone.nameHost(name)}
      onstart={startHostedGame}
    />
  {:else if hostPlaying !== undefined && !playingTurn}
    <section class="guest">
      <p class="pill">Partida {hostPlaying.joinCode}</p>
      <p class="status">Partida recuperada</p>
      <button class="button primary" onclick={() => startHostedGame()}>Siguiente canción</button>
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
        <button class="button primary" onclick={() => phone.reshuffle()}>Barajar de nuevo</button>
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
      {@render turnBody(localTurn?.stage === 'card', hostPlaying !== undefined)}
    </TurnLayout>
  {/if}
  {#if !connected}
    <p class="notice connection" role="status">Sin conexión. Reconectando…</p>
  {/if}
  {#if shownBingoCaller !== undefined}
    <BingoAnnouncement caller={shownBingoCaller} />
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
        {#if hostPlaying !== undefined && playingTurn}
          <ShowJoinCode joinCode={hostPlaying.joinCode} players={hostPlaying.players} />
        {/if}
      </div>
    </div>
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => phone.snippetEnded()}></audio>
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
