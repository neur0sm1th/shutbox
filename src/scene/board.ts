// The 3D board (ADR-0001): one orthographic camera, one directional light with a little
// ambient fill, a felt box, and numbered tiles that lift when selected and flip down when shut.
import * as THREE from "three";
import { TILE_SPACING, tileAtPoint } from "./columns";
import { Dice } from "./dice3d";

const TILE_WIDTH = 1;
const TILE_HEIGHT = 1.6;
const TILE_DEPTH = 0.2;
const TILE_Z = -2.6;
const VIEW_WIDTH = 12; // world units across, in portrait
const EASE_RATE = 14; // higher is snappier

export interface TileView {
  open: boolean;
  selected: boolean;
}

export interface Board {
  /** Sets where each tile should be; the board animates toward it. */
  update(tiles: ReadonlyMap<number, TileView>): void;
  onTileTap(handler: (tile: number) => void): void;
  /** Tosses the 3D dice to land on these values. Resolves once they come to rest. */
  tossDice(values: readonly number[]): Promise<void>;
  /** Takes the dice off the board, for a new round. */
  clearDice(): void;
}

interface Tile {
  number: number;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  face: THREE.MeshStandardMaterial;
  flip: number;
  lift: number;
  glow: number;
  target: { flip: number; lift: number; glow: number };
}

export function createBoard(container: HTMLElement, tileCount: number): Board {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1410);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(0, 10, 9);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const light = new THREE.DirectionalLight(0xffffff, 1.6);
  light.position.set(-3, 8, 10);
  scene.add(light);

  buildBox(scene);
  const tiles = buildTiles(scene, tileCount);
  const dice = new Dice(scene);
  let tapHandler: ((tile: number) => void) | null = null;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const felt = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (!tapHandler) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    // Tap targets are whole columns: find where the tap meets the felt, then the nearest tile.
    if (!raycaster.ray.intersectPlane(felt, hit)) return;
    const tile = tileAtPoint(hit.x, hit.z, tileCount);
    if (tile !== null) tapHandler(tile);
  });

  function resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    // Fit the board's width in portrait and its height in landscape,
    // and sit it high on the screen to leave room for the controls below.
    const viewWidth = aspect < 1 ? VIEW_WIDTH : VIEW_WIDTH * aspect * 0.75;
    const viewHeight = viewWidth / aspect;
    const shift = aspect < 1 ? 0.2 : 0.1;
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewHeight * (0.5 - shift);
    camera.bottom = -viewHeight * (0.5 + shift);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }
  window.addEventListener("resize", resize);
  resize();

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const seconds = timer.getDelta();
    dice.tick(seconds);
    const step = 1 - Math.exp(-seconds * EASE_RATE);
    for (const tile of tiles) {
      tile.flip += (tile.target.flip - tile.flip) * step;
      tile.lift += (tile.target.lift - tile.lift) * step;
      tile.glow += (tile.target.glow - tile.glow) * step;
      tile.pivot.rotation.x = tile.flip;
      tile.pivot.position.y = tile.lift;
      tile.face.emissiveIntensity = tile.glow;
    }
    renderer.render(scene, camera);
  });

  return {
    update(views) {
      for (const tile of tiles) {
        const view = views.get(tile.number);
        if (!view) continue;
        // A shut tile falls toward the player, face down, as on a real box.
        tile.target.flip = view.open ? 0 : Math.PI / 2;
        tile.target.lift = view.open && view.selected ? 0.35 : 0;
        tile.target.glow = view.open && view.selected ? 0.45 : 0;
      }
    },
    onTileTap(handler) {
      tapHandler = handler;
    },
    tossDice(values) {
      return dice.toss(values);
    },
    clearDice() {
      dice.clear();
    },
  };
}

function buildBox(scene: THREE.Scene): void {
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.7 });
  const felt = new THREE.MeshStandardMaterial({ color: 0x1f5e3a, roughness: 1 });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.2, 7), felt);
  floor.position.y = -0.1;
  scene.add(floor);

  const rimGeometry = new THREE.BoxGeometry(11.6, 0.6, 0.3);
  for (const z of [-3.65, 3.65]) {
    const rim = new THREE.Mesh(rimGeometry, wood);
    rim.position.set(0, 0.2, z);
    scene.add(rim);
  }
  const sideGeometry = new THREE.BoxGeometry(0.3, 0.6, 7);
  for (const x of [-5.65, 5.65]) {
    const side = new THREE.Mesh(sideGeometry, wood);
    side.position.set(x, 0.2, 0);
    scene.add(side);
  }
}

function buildTiles(scene: THREE.Scene, count: number): Tile[] {
  const geometry = new THREE.BoxGeometry(TILE_WIDTH, TILE_HEIGHT, TILE_DEPTH);
  const plain = new THREE.MeshStandardMaterial({ color: 0xe8d3a8, roughness: 0.6 });
  const tiles: Tile[] = [];

  for (let i = 0; i < count; i++) {
    const number = i + 1;
    const face = new THREE.MeshStandardMaterial({
      map: numberTexture(number),
      roughness: 0.6,
      emissive: new THREE.Color(0xffb347),
      emissiveIntensity: 0,
    });
    // BoxGeometry face order: +x, -x, +y, -y, +z (front, toward the player), -z.
    const mesh = new THREE.Mesh(geometry, [plain, plain, plain, plain, face, plain]);

    // Pivot on the tile's bottom front edge, so it falls forward and lands flat on the felt.
    const pivot = new THREE.Group();
    pivot.position.set((i - (count - 1) / 2) * TILE_SPACING, 0, TILE_Z + TILE_DEPTH / 2);
    mesh.position.set(0, TILE_HEIGHT / 2, -TILE_DEPTH / 2);
    pivot.add(mesh);
    scene.add(pivot);

    tiles.push({
      number,
      pivot,
      mesh,
      face,
      flip: 0,
      lift: 0,
      glow: 0,
      target: { flip: 0, lift: 0, glow: 0 },
    });
  }
  return tiles;
}

/** Draws a tile's number into a canvas, so the game needs no font or image files. */
function numberTexture(number: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 410;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#e8d3a8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#b89568";
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  ctx.fillStyle = "#3b2414";
  ctx.font = "bold 190px Georgia, 'Times New Roman', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(number), canvas.width / 2, canvas.height / 2 + 8);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
