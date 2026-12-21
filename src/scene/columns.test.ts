import { describe, expect, it } from "vitest";
import { TAP_AREA, TILE_SPACING, tileAtPoint } from "./columns";

const centerOf = (tile: number) => (tile - 5) * TILE_SPACING;

describe("tileAtPoint", () => {
  it("picks each tile at its own center", () => {
    for (let tile = 1; tile <= 9; tile++) expect(tileAtPoint(centerOf(tile), 0, 9)).toBe(tile);
  });

  it("picks the nearest tile anywhere in its column, front to back", () => {
    for (const z of [TAP_AREA.back, -2.6, 0, 3, TAP_AREA.front]) {
      expect(tileAtPoint(centerOf(4) + 0.5, z, 9)).toBe(4);
      expect(tileAtPoint(centerOf(4) + 0.6, z, 9)).toBe(5);
    }
  });

  it("gives the outer columns the rest of the box", () => {
    expect(tileAtPoint(-TAP_AREA.halfWidth, 0, 9)).toBe(1);
    expect(tileAtPoint(TAP_AREA.halfWidth, 0, 9)).toBe(9);
  });

  it("ignores taps outside the board", () => {
    expect(tileAtPoint(TAP_AREA.halfWidth + 0.1, 0, 9)).toBeNull();
    expect(tileAtPoint(0, TAP_AREA.front + 0.1, 9)).toBeNull();
    expect(tileAtPoint(0, TAP_AREA.back - 0.1, 9)).toBeNull();
  });
});
