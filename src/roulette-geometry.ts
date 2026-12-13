const RADIUS = 96
const LABEL_RADIUS = 58
const FULL_TURNS = 5

export function sectorAngle(sectorCount: number): number {
  return 360 / sectorCount
}

export function landingRotation(sectorCount: number, landingIndex: number): number {
  return FULL_TURNS * 360 - (landingIndex + 0.5) * sectorAngle(sectorCount)
}

function pointAt(angle: number, radius: number): string {
  const radians = (angle * Math.PI) / 180
  return `${radius * Math.sin(radians)} ${-radius * Math.cos(radians)}`
}

export function sectorPath(sectorCount: number, index: number): string {
  const start = index * sectorAngle(sectorCount)
  const end = start + sectorAngle(sectorCount)
  return `M 0 0 L ${pointAt(start, RADIUS)} A ${RADIUS} ${RADIUS} 0 0 1 ${pointAt(end, RADIUS)} Z`
}

export function labelTransform(sectorCount: number, index: number): string {
  const middle = (index + 0.5) * sectorAngle(sectorCount)
  return middle > 180
    ? `rotate(${middle + 90}) translate(${-LABEL_RADIUS} 0)`
    : `rotate(${middle - 90}) translate(${LABEL_RADIUS} 0)`
}
