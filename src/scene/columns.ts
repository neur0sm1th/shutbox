// Maps a tap to a tile by column, so each tile's tap target is the full strip of the
// board above and below it, not just the tile itself (tiles are only about 32 px wide
// on a phone). Pure math in board coordinates; no three.js, so it's easy to test.

export const TILE_SPACING = 1.15;

/** Board area that accepts taps: the box including its rim, plus room behind it for tile tops. */
export const TAP_AREA = { halfWidth: 5.8, back: -5, front: 3.8 } as const;

/**
 * Returns the tile number (1..count) whose column contains the point where a tap meets
 * the felt (y = 0), or null if the tap is outside the board.
 */
export function tileAtPoint(x: number, z: number, count: number): number | null {
  if (Math.abs(x) > TAP_AREA.halfWidth || z < TAP_AREA.back || z > TAP_AREA.front) return null;
  const index = Math.round(x / TILE_SPACING + (count - 1) / 2);
  return Math.min(count - 1, Math.max(0, index)) + 1;
}
