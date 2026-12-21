import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FACE_VALUES, faceUpQuaternion } from "./dice3d";

// Face normals in BoxGeometry order, matching FACE_VALUES.
const NORMALS = [
  new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, -1, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 0, -1),
];

describe("FACE_VALUES", () => {
  it("uses each value once, with opposite faces adding up to 7", () => {
    expect([...FACE_VALUES].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    for (let i = 0; i < 6; i += 2) expect(FACE_VALUES[i] + FACE_VALUES[i + 1]).toBe(7);
  });
});

describe("faceUpQuaternion", () => {
  it("turns the face for every value to point straight up, at any yaw", () => {
    for (let face = 0; face < 6; face++) {
      for (const yaw of [0, 1, 2.5, 4, 6]) {
        const up = NORMALS[face].clone().applyQuaternion(faceUpQuaternion(FACE_VALUES[face], yaw));
        expect(up.x).toBeCloseTo(0, 6);
        expect(up.y).toBeCloseTo(1, 6);
        expect(up.z).toBeCloseTo(0, 6);
      }
    }
  });

  it("rejects values that aren't on a die", () => {
    expect(() => faceUpQuaternion(0)).toThrow(RangeError);
    expect(() => faceUpQuaternion(7)).toThrow(RangeError);
  });
});
