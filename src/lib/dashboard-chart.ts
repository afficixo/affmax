export function normalizeHourlySeries(values: readonly number[]): number[] {
  const peak = values.reduce(
    (maximum, value) => (Number.isFinite(value) ? Math.max(maximum, value) : maximum),
    0,
  )

  return values.map((value) => {
    if (peak <= 0 || !Number.isFinite(value)) return 210
    return 210 - (Math.max(0, value) / peak) * 200
  })
}
