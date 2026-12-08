import type { Board } from './board'

export function onNewBingo(board: Board, celebrate: (newLines: number[][]) => void): () => void {
  let previous: Set<string> | undefined
  return board.subscribe((current) => {
    const lines = current.bingoLines
    const newLines = previous === undefined ? [] : lines.filter((line) => !previous?.has(lineKey(line)))
    previous = new Set(lines.map(lineKey))
    if (newLines.length > 0) celebrate(newLines)
  })
}

function lineKey(line: number[]): string {
  return line.join(',')
}
