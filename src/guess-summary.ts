export function summarizeHandedIn(guesses: readonly { handedIn: boolean }[]): string {
  const handedIn = guesses.filter((guess) => guess.handedIn).length
  return `${handedIn}/${guesses.length} entregadas`
}
