<script lang="ts">
  import { renderSVG } from 'uqr'
  import { joinUrl } from './linked/linked-game'

  let { joinCode }: { joinCode: string } = $props()

  const url = $derived(joinUrl(new URL(import.meta.env.BASE_URL, location.origin).toString(), joinCode))
  const qr = $derived(renderSVG(url, { border: 2 }))
</script>

<div class="join-code">
  <p class="label">Código para unirse</p>
  <p class="code" aria-label="Código {joinCode.split('').join(' ')}">{joinCode}</p>
  <div class="qr" role="img" aria-label="QR para unirse a la partida">{@html qr}</div>
</div>

<style>
  .join-code {
    display: grid;
    gap: 8px;
    justify-items: center;
  }

  .label {
    margin: 0;
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    opacity: 0.7;
  }

  .code {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(3rem, 16vw, 4.5rem);
    letter-spacing: 0.15em;
    line-height: 1;
  }

  .qr {
    width: min(60vw, 220px);
    border-radius: var(--radius-button);
    overflow: hidden;
    background: #ffffff;
  }

  .qr :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }
</style>
