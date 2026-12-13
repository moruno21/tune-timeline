export type MarkingNoticeState = {
  markedIndex: number | undefined
  awaitingGuess: boolean
  hasFreeSquare: boolean
  fromPreviousTurn: boolean
}

export function markingNotice(marking: MarkingNoticeState | undefined): string | undefined {
  if (marking === undefined || marking.markedIndex !== undefined) return undefined
  if (!marking.awaitingGuess) return 'No entregaste respuesta en este turno'
  if (!marking.hasFreeSquare) return 'No te quedan casillas de este color'
  if (marking.fromPreviousTurn) return 'Aún puedes marcar el turno anterior'
  return 'Si la mesa la acepta, marca este color'
}
