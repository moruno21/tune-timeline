import { initializeApp } from 'firebase/app'
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, signInAnonymously } from 'firebase/auth'
import { get, getDatabase, onValue, ref, runTransaction, serverTimestamp, set } from 'firebase/database'
import { FIREBASE_CONFIG } from './firebase-config'
import type { LinkedGameStore } from './linked-game-store'

const app = initializeApp(FIREBASE_CONFIG)
const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
const database = getDatabase(app)

export async function connectFirebaseLinkedGameStore(): Promise<LinkedGameStore> {
  return {
    uid: await signedInUid(),
    read: async (path) => (await get(ref(database, path))).val(),
    write: (path, value) => set(ref(database, path), value),
    writeServerTime: (path) => set(ref(database, path), serverTimestamp()),
    claim: async (path, value) => {
      const claimed = await runTransaction(ref(database, path), (current) => (current === null ? value : undefined), {
        applyLocally: false,
      })
      return claimed.committed
    },
    subscribe: (path, listener) => onValue(ref(database, path), (snapshot) => listener(snapshot.val())),
    subscribeConnection: (listener) =>
      onValue(ref(database, '.info/connected'), (snapshot) => listener(snapshot.val() === true)),
  }
}

async function signedInUid(): Promise<string> {
  await auth.authStateReady()
  return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid
}
