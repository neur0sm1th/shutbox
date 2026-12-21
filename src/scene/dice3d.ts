// 3D dice (ADR-0001): the result is chosen first, then the animation lands on it.
// Each die tumbles in from the player's side of the box, spinning about a random axis.
// The spin unwinds to exactly the target orientation as the die comes to rest, so the
// value face up always matches the roll. No physics engine until phase 4.
import * as THREE from "three";

export const DIE_SIZE = 0.9;
const ROLL_SECONDS = 0.9;
const UP = new THREE.Vector3(0, 1, 0);

/** Pips on each face, in BoxGeometry face order: +x, -x, +y, -y, +z, -z. Opposite faces add up to 7. */
export const FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;
const FACE_NORMALS: readonly [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Where each die comes to rest on the felt, before a little random jitter. */
const REST = [new THREE.Vector3(-1, 0, 0.9), new THREE.Vector3(1, 0, 1.4)];

/** Orientation that puts the face showing `value` on top, turned `yaw` radians about the vertical. */
export function faceUpQuaternion(value: number, yaw = 0): THREE.Quaternion {
  const face = FACE_VALUES.indexOf(value as (typeof FACE_VALUES)[number]);
  if (face < 0) throw new RangeError(`Invalid die value: ${value}`);
  const normal = new THREE.Vector3(...FACE_NORMALS[face]);
  const faceUp = new THREE.Quaternion().setFromUnitVectors(normal, UP);
  return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(faceUp);
}

interface Toss {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  target: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  spin: number;
}

export class Dice {
  private readonly meshes: THREE.Mesh[];
  private tosses: Toss[] = [];
  private elapsed = 0;
  private duration = 0;
  private settle: (() => void) | null = null;
  private readonly spinQuaternion = new THREE.Quaternion();

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE);
    const materials = FACE_VALUES.map((value) => faceMaterial(value));
    this.meshes = [0, 1].map(() => {
      const mesh = new THREE.Mesh(geometry, materials);
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    });
  }

  /** Tosses one die per value. Resolves when every die has come to rest. */
  toss(values: readonly number[], random: () => number = Math.random): Promise<void> {
    this.settle?.();
    this.tosses = values.map((value, i) => {
      const mesh = this.meshes[i];
      mesh.visible = true;
      const to = REST[i].clone().add(new THREE.Vector3((random() - 0.5) * 0.6, 0, (random() - 0.5) * 0.6));
      const from = new THREE.Vector3(to.x + 2.2 + random(), 0, Math.min(3.1, to.z + 2));
      const spinAxis = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      return {
        mesh,
        from,
        to,
        target: faceUpQuaternion(value, random() * Math.PI * 2),
        spinAxis: spinAxis.lengthSq() > 0 ? spinAxis : UP.clone(),
        spin: Math.PI * 2 * (2 + random()),
      };
    });
    this.meshes.slice(values.length).forEach((mesh) => (mesh.visible = false));

    this.elapsed = 0;
    this.duration = rollSeconds();
    return new Promise((resolve) => {
      this.settle = resolve;
      this.tick(0);
    });
  }

  clear(): void {
    this.settle?.();
    this.settle = null;
    this.tosses = [];
    this.meshes.forEach((mesh) => (mesh.visible = false));
  }

  /** Advances the toss; call once per frame with seconds since the last frame. */
  tick(seconds: number): void {
    if (!this.settle) return;
    this.elapsed += seconds;
    const t = this.duration === 0 ? 1 : Math.min(1, this.elapsed / this.duration);
    const eased = 1 - (1 - t) ** 3;
    // Bounces that shrink to nothing as the die comes to rest.
    const bounce = 1.1 * (1 - t) * Math.abs(Math.sin(t * Math.PI * 2.5));

    for (const toss of this.tosses) {
      toss.mesh.position.lerpVectors(toss.from, toss.to, eased);
      toss.mesh.position.y = DIE_SIZE / 2 + bounce;
      this.spinQuaternion.setFromAxisAngle(toss.spinAxis, (1 - eased) * toss.spin);
      toss.mesh.quaternion.copy(this.spinQuaternion).multiply(toss.target);
    }

    if (t === 1) {
      const settle = this.settle;
      this.settle = null;
      settle();
    }
  }
}

/** How long a toss lasts: 0 when the phone asks for reduced motion. */
export function rollSeconds(): number {
  return prefersReducedMotion() ? 0 : ROLL_SECONDS;
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]],
};

/** Draws a face's pips into a canvas, so the dice need no image files. */
function faceMaterial(value: number): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fbf6ec";
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = value === 1 ? "#b3261e" : "#1b1410";
  for (const [x, y] of PIPS[value]) {
    ctx.beginPath();
    ctx.arc(x * 256, y * 256, value === 1 ? 30 : 22, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.35 });
}
