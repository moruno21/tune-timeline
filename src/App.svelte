<script lang="ts">
  import { onDestroy } from 'svelte'
  import { fetchTransport, localStorageStorage, mathRandom, realClock } from './browser-dependencies'
  import defaultDeckCsv from './game/default-deck.csv?raw'
  import { createGame, type Turn } from './game/game'
  import { hideSongFromSystem } from './no-spoilers'

  const SILENT_SOURCE = `${import.meta.env.BASE_URL}silent.wav`

  const game = createGame({
    deckCsv: defaultDeckCsv,
    transport: fetchTransport,
    storage: localStorageStorage,
    random: mathRandom,
    clock: realClock,
  })

  let audio: HTMLAudioElement
  let turn = $state<Turn>(game.turn)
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
      if (next.phase === 'revealed') audio.pause()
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

  function startTurn() {
    unlockAudio()
    void game.nextSong()
  }
</script>

<main>
  {#if turn.phase === 'idle'}
    <button class="next" onclick={startTurn}>Siguiente canción</button>
  {:else if turn.phase === 'countdown'}
    <p class="status">Prepárate…</p>
  {:else if turn.phase === 'playing'}
    <section class="playing">
      <p class="status">{turn.playback === 'ended' ? 'Fin del fragmento' : 'Sonando'}</p>
      <div class="controls">
        <button onclick={() => game.replay()}>Repetir</button>
        {#if turn.playback === 'running'}
          <button onclick={() => game.pause()}>Parar</button>
        {:else if turn.playback === 'paused'}
          <button onclick={() => game.resume()}>Seguir</button>
        {/if}
        <button class="reveal" onclick={() => game.reveal()}>Ver carta</button>
      </div>
    </section>
  {:else}
    <section class="card">
      <p class="artist">{turn.card.artist}</p>
      <p class="year">{turn.card.year}</p>
      <p class="title">{turn.card.title}</p>
      <button class="next" onclick={startTurn}>Siguiente canción</button>
    </section>
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game.snippetEnded()}></audio>
</main>
