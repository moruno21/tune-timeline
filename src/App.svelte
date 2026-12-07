<script lang="ts">
  import { onDestroy } from 'svelte'
  import { fetchTransport, localStorageStorage, mathRandom, realClock } from './browser-dependencies'
  import defaultDeckCsv from './game/default-deck.csv?raw'
  import { createGame, type Turn } from './game/game'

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

  const unsubscribe = game.subscribe((next) => {
    turn = next
    if (next.phase === 'playing') {
      audio.src = next.snippetUrl
      void audio.play()
    }
  })
  onDestroy(unsubscribe)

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
  {:else}
    <p class="status">Sonando</p>
  {/if}
  <audio bind:this={audio} preload="auto"></audio>
</main>
