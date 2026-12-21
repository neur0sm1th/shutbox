// Phase 1 placeholder scene (ADR-0001): one orthographic camera, one directional light
// (plus a little ambient fill so shadowed faces aren't black), a felt board, and nine tiles.
import * as THREE from "three";
import { newRound } from "./rules";

const app = document.getElementById("app")!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1410);

// Orthographic camera looking down at the board at an angle.
const VIEW_WIDTH = 12; // world units across, in portrait
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
camera.position.set(0, 10, 9);
camera.lookAt(0, 0, 0);

scene.add(new THREE.AmbientLight(0xffffff, 0.35));
const light = new THREE.DirectionalLight(0xffffff, 1.6);
light.position.set(-4, 10, 6);
scene.add(light);

// Wooden box with a felt floor.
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

// One tile per open tile in a new round. Numbers come later.
const tileMaterial = new THREE.MeshStandardMaterial({ color: 0xe8d3a8, roughness: 0.6 });
const tileGeometry = new THREE.BoxGeometry(1, 1.6, 0.2);
const round = newRound();
round.openTiles.forEach((tile, i) => {
  const mesh = new THREE.Mesh(tileGeometry, tileMaterial);
  mesh.position.set((i - (round.openTiles.length - 1) / 2) * 1.15, 0.8, -2.6);
  mesh.name = `tile-${tile}`;
  scene.add(mesh);
});

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const aspect = width / height;
  // Fit the board's width in portrait; fit its height in landscape.
  const viewWidth = aspect < 1 ? VIEW_WIDTH : VIEW_WIDTH * aspect * 0.75;
  const viewHeight = viewWidth / aspect;
  camera.left = -viewWidth / 2;
  camera.right = viewWidth / 2;
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener("resize", resize);
resize();
renderer.setAnimationLoop(() => renderer.render(scene, camera));
