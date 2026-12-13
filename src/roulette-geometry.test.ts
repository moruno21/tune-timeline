import { describe, expect, it } from 'vitest'
import { landingRotation, sectorAngle } from './roulette-geometry'

function wheelAngleUnderPointer(rotation: number): number {
  return (((-rotation) % 360) + 360) % 360
}

describe('landingRotation', () => {
  const sectorCount = 5

  it.each([0, 1, 2, 3, 4])('leaves the pointer inside sector %i of five', (index) => {
    const angle = wheelAngleUnderPointer(landingRotation(sectorCount, index))
    const start = index * sectorAngle(sectorCount)
    expect(angle).toBeGreaterThan(start)
    expect(angle).toBeLessThan(start + sectorAngle(sectorCount))
  })

  it('spins at least one full turn before landing', () => {
    expect(landingRotation(sectorCount, 4)).toBeGreaterThan(360)
  })
})
