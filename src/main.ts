import { mount } from 'svelte'
import App from './App.svelte'
import './app.css'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
}

export default mount(App, { target: document.getElementById('app') as HTMLElement })
