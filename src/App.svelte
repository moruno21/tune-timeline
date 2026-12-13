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
  import { INCLUDED_DECKS } from './game/included-decks'
  import { summarizeGameSettings } from './game-summary'
  import GuessField, { type GuessActions } from './GuessField.svelte'
  import GuessList from './GuessList.svelte'
  import HomeScreen from './HomeScreen.svelte'
  import HostLobby from './HostLobby.svelte'
  import JoinScreen from './JoinScreen.svelte'
  import LeaveGame from './LeaveGame.svelte'
  import { joinCodeFromUrl } from './linked/linked-game'
  import { resumeLinkedGame } from './linked/linked-resume'
  import PlayerList from './PlayerList.svelte'
  import { startsNewTurn } from './new-turn'
  import { hideSongFromSystem } from './no-spoilers'
  import { createPhone, type PhoneState, type PhoneTurnMarking } from './phone/phone'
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
  const sharedJoinCode = takeJoinCodeFromUrl()
  let joinOpen = $state(sharedJoinCode !== undefined)
  let startedTake: { snippetUrl: string; take: number } | undefined

  onDestroy(
    phone.subscribe((next) => {
      phoneState = next
      if (next.kind !== 'home') joinOpen = false
      if (next.kind === 'playing') showTurn(next.turn)
      if (next.kind === 'home') stopShowingTurn()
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
    }),
  )
  onDestroy(onNewBingo(board, () => bingoCelebrations++))

  void resumeLinkedGame({ storage: localStorageStorage, connect: connectLinkedGameStore })
    .then((resumed) => {
      if (resumed?.role === 'host') phone.resumeHosting(resumed.session, resumed.started)
      if (resumed?.role === 'guest') phone.resumeFollowing(resumed.session)
    })
    .catch(() => {})

  function takeJoinCodeFromUrl(): string | undefined {
    const joinCode = joinCodeFromUrl(location.href)
    if (joinCode !== undefined) history.replaceState(history.state, '', import.meta.env.BASE_URL)
    return joinCode
  }

  async function startGame() {
    unlockAudio()
    await phone.start()
  }

  function showTurn(next: PhoneTurn) {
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

  function stopShowingTurn() {
    if (shownTurn === undefined) return
    shownTurn = undefined
    startedTake = undefined
    audio?.pause()
  }

  const turnMarkingView = $derived(toTurnBoardMarking(phoneState.kind === 'playing' ? phoneState.turnMarking : undefined))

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
  const guestPlaying = $derived(phoneState.kind === 'playing' && phoneState.role === 'guest' ? phoneState : undefined)
  const linkedPlaying = $derived(phoneState.kind === 'playing' && phoneState.role !== 'alone' ? phoneState : undefined)
  const turn = $derived(phoneState.kind === 'playing' ? phoneState.turn : undefined)
  const inGame = $derived(phoneState.kind !== 'home')
  const playingTurn = $derived(turn !== undefined && turn.stage !== 'waiting')
  const hasTopBar = $derived(guestPlaying !== undefined || playingTurn || (hosted !== undefined && !joinOpen))
  const hasBackLink = $derived(!joinOpen && !inGame && (settingsOpen || boardOpen))
  const connected = $derived(phoneState.kind === 'lobby' ? phoneState.connected : (linkedPlaying?.connected ?? true))

  const turnStage = $derived(turn === undefined ? undefined : turnStageOf(turn))

  function turnStageOf(current: PhoneTurn): TurnStageView | undefined {
    switch (current.stage) {
      case 'roulette':
        return { phase: 'roulette', categories: current.categories, category: current.category }
      case 'countdown':
        return { phase: 'countdown', category: current.category }
      case 'snippet':
        return {
          phase: 'snippet',
          category: current.category,
          playing: current.snippet === undefined || current.snippet.playback === 'running',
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

  const turnActionBar = $derived(turn === undefined || guestPlaying !== undefined ? {} : turnActionBarOf(turn))

  function turnActionBarOf(current: PhoneTurn): TurnActionBar {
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
    <GuessList guesses={linkedPlaying?.guesses ?? []} {revealed} />
  {/if}
{/snippet}

<main class:with-top-bar={hasTopBar || hasBackLink}>
  {#if guestPlaying !== undefined && turnStage === undefined}
    <section class="guest">
      <p class="pill">Partida {guestPlaying.joinCode}</p>
      <p class="status">Esperando al anfitrión…</p>
      <PlayerList players={guestPlaying.players} />
      {@render turnBoard()}
    </section>
  {:else if joinOpen}
    <JoinScreen
      initialJoinCode={sharedJoinCode ?? ''}
      join={(joinCode, name) => phone.join(joinCode, name)}
      oncreateboard={() => board.startNew()}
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
  {:else if !inGame && settingsOpen}
    <SettingsScreen {drawPile} {preferences} onclose={() => (settingsOpen = false)} />
  {:else if !inGame && boardOpen}
    <BoardScreen
      squares={boardSquares}
      {bingoLines}
      celebrations={bingoCelebrations}
      onremove={removeMark}
      newBoard={{ confirm: startingNewBoardLosesMarks, onstartnew: () => board.startNew() }}
      onclose={() => (boardOpen = false)}
    />
  {:else if !inGame}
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
  {:else if turn?.stage === 'exhausted'}
    <section class="exhausted">
      <p class="status">¡Se acabaron los temazos!</p>
      <div class="controls">
        <button class="button primary" onclick={() => phone.reshuffle()}>Barajar de nuevo</button>
      </div>
    </section>
  {:else if turn?.stage === 'offline'}
    <section class="offline">
      <p class="status">Necesitas conexión para escuchar los temazos</p>
      <div class="controls">
        <button class="button primary" onclick={startTurn}>Reintentar</button>
      </div>
    </section>
  {:else if turnStage !== undefined}
    <TurnLayout stage={turnStage} actionBar={turnActionBar}>
      {@render turnBody(turn?.stage === 'card', linkedPlaying !== undefined)}
    </TurnLayout>
  {/if}
  {#if !connected}
    <p class="notice connection" role="status">Sin conexión. Reconectando…</p>
  {/if}
  {#if linkedPlaying?.bingoCaller !== undefined}
    <BingoAnnouncement caller={linkedPlaying.bingoCaller} />
  {/if}
  {#if hasTopBar}
    <div class="top-bar">
      {#if guestPlaying !== undefined}
        <button class="link" onclick={() => phone.leave()}>← Salir</button>
      {:else if playingTurn}
        <LeaveGame confirm={turn?.stage !== 'exhausted' && turn?.stage !== 'offline'} onleave={() => phone.leave()} />
      {:else}
        <button class="link" onclick={() => phone.leave()}>← Salir</button>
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
