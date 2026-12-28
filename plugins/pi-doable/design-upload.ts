// Browser and publication contract only. Do not apply to historical archives.
export const uploadLimits = { files: 32, bytes: 120_000, characters: 180_000 } as const

const arity: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4 }

export function validMark(mark: unknown): boolean {
  if (typeof mark !== 'string' || mark.length > 1024 || !/^M[MLHVZCQ0-9., ]+Z$/.test(mark))
    return false
  let open = false
  let drawn = false
  for (const segment of mark.split(/(?=[MLHVZCQ])/)) {
    const command = segment[0]
    const args = segment.slice(1).trim()
    if (command === 'Z') {
      if (!open || !drawn || args) return false
      open = false
      continue
    }
    if (command === 'M' ? open : !open) return false
    const coordinates = args.split(/ *, *| +/)
    if (coordinates.length % arity[command] !== 0) return false
    if (coordinates.some(value => !/^(?:\d+\.?\d*|\.\d+)$/.test(value) || Number(value) > 24))
      return false
    open = true
    // Subsequent coordinate pairs on M are implicit line segments.
    drawn = command !== 'M' || coordinates.length > 2
  }
  return !open
}
