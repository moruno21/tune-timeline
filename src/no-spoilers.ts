const APP_NAME = 'Temazo'

export function hideSongFromSystem(): void {
  document.title = APP_NAME
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: APP_NAME })
  }
}
