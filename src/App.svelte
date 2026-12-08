<script lang="ts">
  import { onDestroy } from 'svelte'
  import { fetchTransport, localStorageStorage, mathRandom, realClock } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY, categoryColour, type Difficulty } from './game/categories'
  import { createGame, type Turn } from './game/game'
  import { INCLUDED_DECKS } from './game/included-decks'
  import Equalizer from './Equalizer.svelte'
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

  let audio: HTMLAudioElement
  let turn = $state<Turn>(game.turn)
  let settingsOpen = $state(false)
  let difficulty = $state<Difficulty>(game.difficulty)
  let allowedSongCount = $state(game.allowedSongCount)
  let decks = $state(game.decks)
  let decades = $state(game.decades)
  let startedTake: { snippetUrl: string; take: number } | undefined

  const unsubscribe = game.subscribe((next) => {
    turn = next
    hideSongFromSystem()
    syncAudio(next)
  })
  onDestroy(unsubscribe)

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

  function startTurn() {
    unlockAudio()
    void game.nextSong()
  }
</script>

<main>
  {#if turn.phase === 'idle' && settingsOpen}
    <SettingsScreen {game} onclose={closeSettings} />
  {:else if turn.phase === 'idle'}
    <HomeScreen
      {difficulty}
      {decks}
      {decades}
      {allowedSongCount}
      onstart={startTurn}
      onopensettings={() => (settingsOpen = true)}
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
      <button class="button primary next" onclick={startTurn}>Siguiente canción</button>
    </section>
  {/if}
  {#if turn.phase === 'playing' || turn.phase === 'revealed' || turn.phase === 'exhausted' || turn.phase === 'offline'}
    <LeaveGame confirm={turn.phase === 'playing' || turn.phase === 'revealed'} onleave={() => game.leave()} />
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game.snippetEnded()}></audio>
</main>
