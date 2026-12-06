import * as THREE from 'three';
import { BiomeId } from './UIContract';
import { AssetManager, EnvModelKey, createContactShadow, disposeInstance, setRigHitFlash } from './AssetManager';
import { clamp, rand } from './util';

export const ARENA_RADIUS = 30;
export const PLAY_BOUNDS = 27.2;

export interface WaveDef {
  scouts: number;
  heavies: number;
  snipers: number;
}

export type CoverKind =
  | 'wall_brick'
  | 'wall_steel'
  | 'bunker_corner'
  | 'tank_trap'
  | 'crate_wood'
  | 'sandbag_wall'
  | 'barrel_explosive';

export interface CoverPlacement {
  kind: CoverKind;
  x: number;
  z: number;
  rotY?: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  enName: string;
  biome: BiomeId;
  bossName: string;
  bossLevel: number;
  hpScale: number;
  skyTop: number;
  skyMid: number;
  skyBottom: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  rimWallColor: number;
  apronTint: number;
  waves: WaveDef[];
  layout: CoverPlacement[];
}

export interface Obstacle {
  id: number;
  kind: CoverKind;
  obj: THREE.Group;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  height: number;
  destructible: boolean;
  explosive: boolean;
  ricochet: boolean;
  hp: number;
  hpMax: number;
  alive: boolean;
  hitFlash: number;
  shakeTime: number;
  materials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  baseEmissiveIntensities: number[];
}

export interface AnimatedProp {
  obj: THREE.Object3D;
  kind: 'dish' | 'flag' | 'cloud';
  phase: number;
  baseY: number;
  speed: number;
}

export interface Environment {
  group: THREE.Group;
  obstacles: Obstacle[];
  animatedProps: AnimatedProp[];
  update(dt: number, time: number): void;
  damageObstacle(obs: Obstacle, dmg: number): { destroyed: boolean; exploded: boolean };
  removeObstacle(obs: Obstacle): void;
  dispose(): void;
}

const COVER_SPECS: Record<
  CoverKind,
  {
    halfX: number;
    halfZ: number;
    height: number;
    destructible: boolean;
    explosive: boolean;
    ricochet: boolean;
    hp: number;
  }
> = {
  wall_brick: { halfX: 1.0, halfZ: 1.0, height: 1.85, destructible: false, explosive: false, ricochet: false, hp: 9999 },
  wall_steel: { halfX: 1.0, halfZ: 1.0, height: 2.0, destructible: false, explosive: false, ricochet: true, hp: 9999 },
  bunker_corner: { halfX: 1.1, halfZ: 1.1, height: 2.2, destructible: false, explosive: false, ricochet: true, hp: 9999 },
  tank_trap: { halfX: 0.78, halfZ: 0.78, height: 1.35, destructible: false, explosive: false, ricochet: true, hp: 9999 },
  crate_wood: { halfX: 0.76, halfZ: 0.76, height: 1.5, destructible: true, explosive: false, ricochet: false, hp: 28 },
  sandbag_wall: { halfX: 1.05, halfZ: 0.58, height: 1.15, destructible: true, explosive: false, ricochet: false, hp: 42 },
  barrel_explosive: { halfX: 0.54, halfZ: 0.54, height: 1.35, destructible: true, explosive: true, ricochet: false, hp: 14 },
};

// ---------------------------------------------------------------------------
// 5 Handcrafted Stages across 4 Biomes
// ---------------------------------------------------------------------------
export const LEVELS: LevelConfig[] = [
  // Stage 1: Grassland Boot Camp
  {
    id: 0,
    name: '青草训练营',
    enName: 'GRASSLAND',
    biome: 'meadow',
    bossName: '铁甲上尉',
    bossLevel: 0,
    hpScale: 1.0,
    skyTop: 0x3b9eff,
    skyMid: 0x7fd2ff,
    skyBottom: 0xdff5ff,
    fog: 0xbce7fa,
    fogNear: 46,
    fogFar: 112,
    sunColor: 0xfff5d8,
    sunIntensity: 2.1,
    hemiSky: 0x99dcff,
    hemiGround: 0x4f9438,
    hemiIntensity: 0.95,
    rimColor: 0xffe4b8,
    rimIntensity: 0.55,
    rimWallColor: 0x8d7b68,
    apronTint: 0x4b8f38,
    waves: [
      { scouts: 3, heavies: 1, snipers: 0 },
      { scouts: 3, heavies: 2, snipers: 0 },
    ],
    layout: [
      // 4 tactical L-shaped brick fortifications
      { kind: 'wall_brick', x: -8, z: -8 },
      { kind: 'wall_brick', x: -6, z: -8 },
      { kind: 'wall_brick', x: -8, z: -6 },
      { kind: 'wall_brick', x: 8, z: -8 },
      { kind: 'wall_brick', x: 6, z: -8 },
      { kind: 'wall_brick', x: 8, z: -6 },
      { kind: 'wall_brick', x: -8, z: 8 },
      { kind: 'wall_brick', x: -6, z: 8 },
      { kind: 'wall_brick', x: 8, z: 8 },
      { kind: 'wall_brick', x: 6, z: 8 },
      // Forward sandbag cover & destructible crates
      { kind: 'sandbag_wall', x: 0, z: -7, rotY: 0 },
      { kind: 'sandbag_wall', x: -13, z: 0, rotY: Math.PI / 2 },
      { kind: 'sandbag_wall', x: 13, z: 0, rotY: Math.PI / 2 },
      { kind: 'crate_wood', x: -3.2, z: -9.5 },
      { kind: 'crate_wood', x: 3.2, z: -9.5 },
      { kind: 'crate_wood', x: -12, z: 5.5 },
      { kind: 'crate_wood', x: 12, z: 5.5 },
      { kind: 'crate_wood', x: 0, z: 10 },
      // Explosive red barrels placed at juicy tactical chokepoints
      { kind: 'barrel_explosive', x: -4.2, z: -6.8 },
      { kind: 'barrel_explosive', x: 4.2, z: -6.8 },
      { kind: 'barrel_explosive', x: 0, z: -13.5 },
      { kind: 'barrel_explosive', x: -11.5, z: -3.5 },
      { kind: 'barrel_explosive', x: 11.5, z: -3.5 },
    ],
  },

  // Stage 2: Desert Canyon
  {
    id: 1,
    name: '赤沙峡谷',
    enName: 'DESERT CANYON',
    biome: 'desert',
    bossName: '沙暴领主',
    bossLevel: 1,
    hpScale: 1.25,
    skyTop: 0x3b8ce8,
    skyMid: 0xf4bd6e,
    skyBottom: 0xffe8b8,
    fog: 0xf2d39c,
    fogNear: 44,
    fogFar: 108,
    sunColor: 0xffe8b0,
    sunIntensity: 2.3,
    hemiSky: 0xffe2a8,
    hemiGround: 0xb88142,
    hemiIntensity: 0.9,
    rimColor: 0xffc878,
    rimIntensity: 0.6,
    rimWallColor: 0xb67d47,
    apronTint: 0xc89552,
    waves: [
      { scouts: 3, heavies: 1, snipers: 1 },
      { scouts: 2, heavies: 2, snipers: 2 },
    ],
    layout: [
      // Central canyon corridor
      { kind: 'bunker_corner', x: -6, z: -4 },
      { kind: 'bunker_corner', x: 6, z: -4 },
      { kind: 'wall_brick', x: -6, z: 4 },
      { kind: 'wall_brick', x: 6, z: 4 },
      // Outer canyon flanking pillars
      { kind: 'wall_brick', x: -15, z: -8 },
      { kind: 'wall_brick', x: -15, z: -6 },
      { kind: 'wall_brick', x: 15, z: -8 },
      { kind: 'wall_brick', x: 15, z: -6 },
      { kind: 'sandbag_wall', x: -12, z: 6, rotY: 0.4 },
      { kind: 'sandbag_wall', x: 12, z: 6, rotY: -0.4 },
      { kind: 'sandbag_wall', x: 0, z: -13, rotY: 0 },
      // Crates & explosive barrel clusters
      { kind: 'crate_wood', x: -9.5, z: -1 },
      { kind: 'crate_wood', x: 9.5, z: -1 },
      { kind: 'crate_wood', x: 0, z: -9 },
      { kind: 'crate_wood', x: -4.5, z: 11 },
      { kind: 'crate_wood', x: 4.5, z: 11 },
      { kind: 'barrel_explosive', x: -8.5, z: -4.2 },
      { kind: 'barrel_explosive', x: 8.5, z: -4.2 },
      { kind: 'barrel_explosive', x: -1.8, z: -9.2 },
      { kind: 'barrel_explosive', x: 1.8, z: -9.2 },
      { kind: 'barrel_explosive', x: 0, z: 9.5 },
      { kind: 'tank_trap', x: -12, z: -13 },
      { kind: 'tank_trap', x: 12, z: -13 },
    ],
  },

  // Stage 3: Frost Fortress
  {
    id: 2,
    name: '极寒要塞',
    enName: 'FROST FORTRESS',
    biome: 'snow',
    bossName: '冰霜巨兽',
    bossLevel: 2,
    hpScale: 1.5,
    skyTop: 0x4b8fe2,
    skyMid: 0xa4d7f7,
    skyBottom: 0xeaf7ff,
    fog: 0xd0eaf8,
    fogNear: 46,
    fogFar: 110,
    sunColor: 0xf4fbff,
    sunIntensity: 2.0,
    hemiSky: 0xc2e8ff,
    hemiGround: 0x7b9fb8,
    hemiIntensity: 1.05,
    rimColor: 0x8fe6ff,
    rimIntensity: 0.65,
    rimWallColor: 0x7d98b0,
    apronTint: 0x9fc2d8,
    waves: [
      { scouts: 2, heavies: 3, snipers: 0 },
      { scouts: 2, heavies: 2, snipers: 2 },
      { scouts: 3, heavies: 2, snipers: 2 },
    ],
    layout: [
      // Symmetrical fortress steel bastions (ricochet play!)
      { kind: 'bunker_corner', x: -9, z: -9 },
      { kind: 'bunker_corner', x: 9, z: -9 },
      { kind: 'bunker_corner', x: -9, z: 9 },
      { kind: 'bunker_corner', x: 9, z: 9 },
      { kind: 'wall_steel', x: -9, z: -7 },
      { kind: 'wall_steel', x: 9, z: -7 },
      { kind: 'wall_steel', x: 0, z: -12 },
      { kind: 'wall_steel', x: 0, z: 12 },
      // Tank traps defending inner lanes
      { kind: 'tank_trap', x: -4.5, z: -5.5 },
      { kind: 'tank_trap', x: 4.5, z: -5.5 },
      { kind: 'tank_trap', x: -15, z: 0 },
      { kind: 'tank_trap', x: 15, z: 0 },
      // Destructible supplies & explosive drums
      { kind: 'crate_wood', x: -13, z: -4 },
      { kind: 'crate_wood', x: 13, z: -4 },
      { kind: 'crate_wood', x: -13, z: 4 },
      { kind: 'crate_wood', x: 13, z: 4 },
      { kind: 'sandbag_wall', x: -4.5, z: 6.5 },
      { kind: 'sandbag_wall', x: 4.5, z: 6.5 },
      { kind: 'barrel_explosive', x: -6.5, z: -8.5 },
      { kind: 'barrel_explosive', x: 6.5, z: -8.5 },
      { kind: 'barrel_explosive', x: -11.5, z: 0 },
      { kind: 'barrel_explosive', x: 11.5, z: 0 },
      { kind: 'barrel_explosive', x: 0, z: -8.5 },
      { kind: 'barrel_explosive', x: 0, z: 8.5 },
    ],
  },

  // Stage 4: Iron Citadel
  {
    id: 3,
    name: '钢铁堡垒',
    enName: 'IRON CITADEL',
    biome: 'volcano',
    bossName: '熔岩统帅',
    bossLevel: 3,
    hpScale: 1.75,
    skyTop: 0x2a183b,
    skyMid: 0x8f332c,
    skyBottom: 0xf08c42,
    fog: 0x5c2b2c,
    fogNear: 42,
    fogFar: 102,
    sunColor: 0xffb878,
    sunIntensity: 2.15,
    hemiSky: 0xff9266,
    hemiGround: 0x3b2833,
    hemiIntensity: 0.9,
    rimColor: 0xff7040,
    rimIntensity: 0.75,
    rimWallColor: 0x4c4654,
    apronTint: 0x2e262e,
    waves: [
      { scouts: 3, heavies: 2, snipers: 2 },
      { scouts: 2, heavies: 3, snipers: 2 },
      { scouts: 3, heavies: 3, snipers: 2 },
    ],
    layout: [
      // Armored kill-box lanes
      { kind: 'wall_steel', x: -7, z: -6 },
      { kind: 'wall_steel', x: -7, z: -4 },
      { kind: 'wall_steel', x: 7, z: -6 },
      { kind: 'wall_steel', x: 7, z: -4 },
      { kind: 'bunker_corner', x: -13, z: -11 },
      { kind: 'bunker_corner', x: 13, z: -11 },
      { kind: 'bunker_corner', x: -13, z: 9 },
      { kind: 'bunker_corner', x: 13, z: 9 },
      { kind: 'wall_steel', x: -3, z: 7 },
      { kind: 'wall_steel', x: 3, z: 7 },
      { kind: 'tank_trap', x: 0, z: -10 },
      { kind: 'tank_trap', x: -12, z: 0 },
      { kind: 'tank_trap', x: 12, z: 0 },
      // Chain-reaction explosive barrel pairs!
      { kind: 'barrel_explosive', x: -4.8, z: -6.5 },
      { kind: 'barrel_explosive', x: -2.8, z: -6.5 },
      { kind: 'barrel_explosive', x: 4.8, z: -6.5 },
      { kind: 'barrel_explosive', x: 2.8, z: -6.5 },
      { kind: 'barrel_explosive', x: -9.8, z: 2.5 },
      { kind: 'barrel_explosive', x: 9.8, z: 2.5 },
      // Crates
      { kind: 'crate_wood', x: -10, z: -8 },
      { kind: 'crate_wood', x: 10, z: -8 },
      { kind: 'crate_wood', x: -7.5, z: 11.5 },
      { kind: 'crate_wood', x: 7.5, z: 11.5 },
      { kind: 'crate_wood', x: 0, z: 13 },
    ],
  },

  // Stage 5: Boss Showdown
  {
    id: 4,
    name: '决战核心',
    enName: 'BOSS SHOWDOWN',
    biome: 'volcano',
    bossName: '终极无畏舰',
    bossLevel: 4,
    hpScale: 2.0,
    skyTop: 0x1b1230,
    skyMid: 0x6f2238,
    skyBottom: 0xff7b3b,
    fog: 0x471e2b,
    fogNear: 44,
    fogFar: 108,
    sunColor: 0xffc88a,
    sunIntensity: 2.25,
    hemiSky: 0xff8c66,
    hemiGround: 0x302030,
    hemiIntensity: 0.95,
    rimColor: 0x66dcff,
    rimIntensity: 0.75,
    rimWallColor: 0x463d52,
    apronTint: 0x261d29,
    waves: [{ scouts: 3, heavies: 2, snipers: 2 }],
    layout: [
      // 4 massive outer bastion pillars giving clean cover against boss barrages
      { kind: 'bunker_corner', x: -11, z: -10 },
      { kind: 'bunker_corner', x: 11, z: -10 },
      { kind: 'bunker_corner', x: -11, z: 10 },
      { kind: 'bunker_corner', x: 11, z: 10 },
      { kind: 'wall_steel', x: -16, z: 0 },
      { kind: 'wall_steel', x: 16, z: 0 },
      // Ring of supply crates & explosive barrels to lure the Boss into!
      { kind: 'crate_wood', x: -6.5, z: 6.5 },
      { kind: 'crate_wood', x: 6.5, z: 6.5 },
      { kind: 'crate_wood', x: -14, z: -6 },
      { kind: 'crate_wood', x: 14, z: -6 },
      { kind: 'crate_wood', x: 0, z: 14 },
      { kind: 'sandbag_wall', x: -5, z: -5, rotY: Math.PI / 4 },
      { kind: 'sandbag_wall', x: 5, z: -5, rotY: -Math.PI / 4 },
      { kind: 'barrel_explosive', x: -8, z: -12 },
      { kind: 'barrel_explosive', x: 8, z: -12 },
      { kind: 'barrel_explosive', x: -13.5, z: -2.2 },
      { kind: 'barrel_explosive', x: 13.5, z: -2.2 },
      { kind: 'barrel_explosive', x: -8.5, z: 4 },
      { kind: 'barrel_explosive', x: 8.5, z: 4 },
      { kind: 'barrel_explosive', x: 0, z: -15 },
      { kind: 'barrel_explosive', x: 0, z: 10 },
    ],
  },
];

function createSkyTexture(top: number, mid: number, bottom: number): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#' + top.toString(16).padStart(6, '0'));
  grad.addColorStop(0.55, '#' + mid.toString(16).padStart(6, '0'));
  grad.addColorStop(1.0, '#' + bottom.toString(16).padStart(6, '0'));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function buildEnvironment(
  scene: THREE.Scene,
  cfg: LevelConfig,
  assets: AssetManager,
): Environment {
  const group = new THREE.Group();
  const obstacles: Obstacle[] = [];
  const animatedProps: AnimatedProp[] = [];

  // 1. Stylized gradient skybox + atmospheric distance fog
  const skyTex = createSkyTexture(cfg.skyTop, cfg.skyMid, cfg.skyBottom);
  scene.background = skyTex;
  scene.fog = new THREE.Fog(cfg.fog, cfg.fogNear, cfg.fogFar);

  // 2. Ground texture (cloned wrapper so repeat doesn't mutate shared instance inconsistently)
  const baseTex = assets.getGroundTexture(cfg.biome);
  const arenaTex = baseTex.clone();
  arenaTex.needsUpdate = true;
  arenaTex.wrapS = THREE.RepeatWrapping;
  arenaTex.wrapT = THREE.RepeatWrapping;
  arenaTex.repeat.set(9, 9);

  const apronTex = baseTex.clone();
  apronTex.needsUpdate = true;
  apronTex.wrapS = THREE.RepeatWrapping;
  apronTex.wrapT = THREE.RepeatWrapping;
  apronTex.repeat.set(18, 18);

  // Outer diorama ground plane
  const apron = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_RADIUS + 46, 56),
    new THREE.MeshStandardMaterial({
      map: apronTex,
      color: cfg.apronTint,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  apron.receiveShadow = true;
  group.add(apron);

  // Main arena battle floor disc
  const arena = new THREE.Mesh(
    new THREE.CircleGeometry(ARENA_RADIUS, 72),
    new THREE.MeshStandardMaterial({
      map: arenaTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.03,
    }),
  );
  arena.rotation.x = -Math.PI / 2;
  arena.position.y = 0;
  arena.receiveShadow = true;
  group.add(arena);

  // Stylized toy-diorama raised border curb around arena edge
  const curbGeo = new THREE.TorusGeometry(ARENA_RADIUS + 0.15, 0.52, 10, 72);
  const curbMat = new THREE.MeshStandardMaterial({
    color: cfg.rimWallColor,
    roughness: 0.62,
    metalness: 0.18,
  });
  const curb = new THREE.Mesh(curbGeo, curbMat);
  curb.rotation.x = Math.PI / 2;
  curb.position.y = 0.22;
  curb.receiveShadow = true;
  curb.castShadow = true;
  group.add(curb);

  // Subtle tactical ring decal inside arena
  const ringAccent = cfg.biome === 'volcano' ? 0xff6b2b : cfg.biome === 'snow' ? 0x67d2ff : 0xfff0b0;
  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_RADIUS - 2.6, ARENA_RADIUS - 2.25, 64),
    new THREE.MeshBasicMaterial({
      color: ringAccent,
      transparent: true,
      opacity: cfg.biome === 'volcano' ? 0.35 : 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.025;
  group.add(innerRing);

  // 3. Handcrafted tactical cover, destructible crates, sandbags, explosive barrels
  let nextObsId = 1;
  for (const p of cfg.layout) {
    const spec = COVER_SPECS[p.kind];
    const obj = assets.instantiateModel(p.kind, spec.destructible);
    obj.position.set(p.x, 0, p.z);
    if (p.rotY) obj.rotation.y = p.rotY;

    // Grounded contact shadow under every prop
    const cs = createContactShadow(spec.halfX * 1.15, spec.halfZ * 1.15);
    obj.add(cs);

    // Swap half extents if rotated ~90 degrees
    const rot = Math.abs(Math.sin(p.rotY ?? 0));
    const halfX = rot > 0.7 ? spec.halfZ : spec.halfX;
    const halfZ = rot > 0.7 ? spec.halfX : spec.halfZ;

    const materials: THREE.MeshStandardMaterial[] = [];
    const baseEmissives: THREE.Color[] = [];
    const baseEmissiveIntensities: number[] = [];
    if (spec.destructible) {
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) {
          if (m instanceof THREE.MeshStandardMaterial) {
            materials.push(m);
            baseEmissives.push(m.emissive.clone());
            baseEmissiveIntensities.push(m.emissiveIntensity);
          }
        }
      });
    }

    group.add(obj);
    obstacles.push({
      id: nextObsId++,
      kind: p.kind,
      obj,
      x: p.x,
      z: p.z,
      halfX,
      halfZ,
      height: spec.height,
      destructible: spec.destructible,
      explosive: spec.explosive,
      ricochet: spec.ricochet,
      hp: spec.hp,
      hpMax: spec.hp,
      alive: true,
      hitFlash: 0,
      shakeTime: 0,
      materials,
      baseEmissives,
      baseEmissiveIntensities,
    });
  }

  // 4. Perimeter diorama props outside arena border (makes 3P & 1P horizons feel rich & alive!)
  buildPerimeterDiorama(group, cfg, assets, animatedProps);

  // 5. Stylized clouds / skyline elements
  buildSkyline(group, cfg, animatedProps);

  // 6. Vibrant cartoon toy-diorama 3-point lighting
  const hemi = new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity);
  hemi.position.set(0, 50, 0);

  const sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
  sun.position.set(22, 36, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 105;
  const shadowSpan = 36;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;

  const rimLight = new THREE.DirectionalLight(cfg.rimColor, cfg.rimIntensity);
  rimLight.position.set(-20, 16, -24);

  group.add(hemi, sun, sun.target, rimLight);
  scene.add(group);

  return {
    group,
    obstacles,
    animatedProps,
    update(dt: number, time: number) {
      // Animate radar dishes, base flags, drifting clouds
      for (const ap of animatedProps) {
        if (ap.kind === 'dish') {
          ap.obj.rotation.y += ap.speed * dt;
        } else if (ap.kind === 'flag') {
          ap.obj.rotation.y = Math.sin(time * 4.2 + ap.phase) * 0.16;
        } else if (ap.kind === 'cloud') {
          ap.obj.position.y = ap.baseY + Math.sin(time * 0.6 + ap.phase) * 0.45;
          ap.obj.rotation.y += ap.speed * dt;
        }
      }
      // Update hit flashes & wobble on damaged destructible props
      for (const obs of obstacles) {
        if (!obs.alive) continue;
        if (obs.hitFlash > 0) {
          obs.hitFlash = Math.max(0, obs.hitFlash - dt * 5.5);
          setRigHitFlash(
            obs.materials,
            obs.baseEmissives,
            obs.baseEmissiveIntensities,
            obs.hitFlash,
            obs.explosive ? 0xffaa22 : 0xffffff,
          );
        }
        if (obs.shakeTime > 0) {
          obs.shakeTime = Math.max(0, obs.shakeTime - dt);
          const s = 1 + Math.sin(obs.shakeTime * 48) * 0.07 * (obs.shakeTime / 0.18);
          obs.obj.scale.set(s, 2 - s, s);
          if (obs.shakeTime <= 0) obs.obj.scale.set(1, 1, 1);
        }
      }
    },
    damageObstacle(obs: Obstacle, dmg: number) {
      if (!obs.alive || !obs.destructible) return { destroyed: false, exploded: false };
      obs.hp -= dmg;
      obs.hitFlash = 1.0;
      obs.shakeTime = 0.18;
      if (obs.hp <= 0) {
        obs.alive = false;
        return { destroyed: true, exploded: obs.explosive };
      }
      return { destroyed: false, exploded: false };
    },
    removeObstacle(obs: Obstacle) {
      obs.alive = false;
      group.remove(obs.obj);
      disposeInstance(obs.obj);
    },
    dispose() {
      scene.remove(group);
      disposeInstance(group);
      arenaTex.dispose();
      apronTex.dispose();
      if (scene.background === skyTex) {
        scene.background = null;
      }
      skyTex.dispose();
    },
  };
}

function buildPerimeterDiorama(
  group: THREE.Group,
  cfg: LevelConfig,
  assets: AssetManager,
  animatedProps: AnimatedProp[],
): void {
  // Deterministic seeded feel per biome
  const treeKey: EnvModelKey | null =
    cfg.biome === 'meadow' || cfg.biome === 'snow'
      ? 'tree_pine'
      : cfg.biome === 'desert'
        ? 'tree_palm'
        : null;

  // 1. Landmarks: 3 Radar Towers + 4 Base Flags evenly around perimeter
  const radarAngles = [-Math.PI * 0.72, -Math.PI * 0.25, Math.PI * 0.35];
  radarAngles.forEach((a, idx) => {
    const r = ARENA_RADIUS + 4.2 + (idx % 2) * 2.0;
    const tower = assets.instantiateModel('radar_tower', false);
    tower.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    tower.rotation.y = a + Math.PI;
    group.add(tower);
    const dish = tower.getObjectByName('dish') ?? tower.children[tower.children.length - 1];
    if (dish && dish !== tower) {
      animatedProps.push({ obj: dish, kind: 'dish', phase: idx * 1.4, baseY: dish.position.y, speed: 1.15 });
    }
  });

  const flagAngles = [Math.PI * 0.12, Math.PI * 0.88, -Math.PI * 0.5, Math.PI * 0.5];
  flagAngles.forEach((a, idx) => {
    const r = ARENA_RADIUS + 1.8;
    const flag = assets.instantiateModel('base_flag', false);
    flag.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    flag.rotation.y = -a;
    group.add(flag);
    const cloth = flag.getObjectByName('flag_cloth') ?? flag;
    animatedProps.push({ obj: cloth, kind: 'flag', phase: idx * 1.1, baseY: 0, speed: 1 });
  });

  // 2. Ring of trees, boulders, bunkers, and tank traps outside the arena
  const ringCount = 34;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2 + (i % 3) * 0.05;
    const r = ARENA_RADIUS + 3.0 + ((i * 7) % 11);
    let key: EnvModelKey;
    if (treeKey && i % 3 !== 0) {
      key = treeKey;
    } else if (cfg.biome === 'volcano' && i % 4 === 0) {
      key = i % 8 === 0 ? 'bunker_corner' : 'tank_trap';
    } else if (i % 5 === 0) {
      key = 'bunker_corner';
    } else {
      key = 'rock_cluster';
    }

    const prop = assets.instantiateModel(key, false);
    prop.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    prop.rotation.y = (i * 1.73) % (Math.PI * 2);
    const scale = 0.88 + ((i * 37) % 42) / 100;
    prop.scale.setScalar(scale);
    group.add(prop);
  }

  // 3. Soft rolling stylized cartoon hills along distant horizon for rich 1P diorama depth
  const hillColor =
    cfg.biome === 'meadow'
      ? 0x52b048
      : cfg.biome === 'desert'
        ? 0xd69652
        : cfg.biome === 'snow'
          ? 0xbadcf2
          : 0x3b2630;
  const hillMat = new THREE.MeshStandardMaterial({ color: hillColor, roughness: 0.9 });
  const hillGeo = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.18;
    const dist = ARENA_RADIUS + 28 + (i % 3) * 6;
    const rad = 11 + (i % 4) * 4.5;
    const h = 4.2 + (i % 3) * 2.8;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(Math.cos(a) * dist, -0.4, Math.sin(a) * dist);
    hill.scale.set(rad, h, rad * 0.85);
    hill.rotation.y = i * 0.9;
    group.add(hill);
  }
}

function buildSkyline(
  group: THREE.Group,
  cfg: LevelConfig,
  animatedProps: AnimatedProp[],
): void {
  const cloudColor =
    cfg.biome === 'volcano' ? 0x6e3a42 : cfg.biome === 'desert' ? 0xfff4df : 0xffffff;
  const cloudEmissive = cfg.biome === 'volcano' ? 0x4a1919 : 0xdfefff;
  const cloudMat = new THREE.MeshStandardMaterial({
    color: cloudColor,
    emissive: cloudEmissive,
    emissiveIntensity: 0.22,
    roughness: 0.95,
  });

  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand(-0.2, 0.2);
    const r = 46 + (i % 3) * 8;
    const cloud = new THREE.Group();
    const lobes = 3 + (i % 3);
    for (let j = 0; j < lobes; j++) {
      const s = 1.9 + ((i + j) % 3) * 0.65;
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
      lobe.position.set((j - (lobes - 1) * 0.5) * 2.1, (j % 2) * 0.45, ((j + 1) % 2) * 0.5);
      lobe.scale.y = 0.65;
      cloud.add(lobe);
    }
    const baseY = 17 + (i % 4) * 2.6;
    cloud.position.set(Math.cos(a) * r, baseY, Math.sin(a) * r);
    group.add(cloud);
    animatedProps.push({
      obj: cloud,
      kind: 'cloud',
      phase: i * 0.9,
      baseY,
      speed: 0.04 * (i % 2 === 0 ? 1 : -1),
    });
  }
}

/**
 * Push a circle (tank) cleanly out of all solid obstacles and keep inside arena radius.
 * Returns true if collided with any obstacle.
 */
export function resolveCircleObstacles(
  pos: THREE.Vector3,
  radius: number,
  yHeight: number,
  obstacles: Obstacle[],
): boolean {
  let hit = false;
  for (const obs of obstacles) {
    if (!obs.alive) continue;
    // Allow jumping cleanly over cover
    if (yHeight > obs.height + 0.1) continue;

    const closestX = clamp(pos.x, obs.x - obs.halfX, obs.x + obs.halfX);
    const closestZ = clamp(pos.z, obs.z - obs.halfZ, obs.z + obs.halfZ);
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      hit = true;
      if (distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        // Center is inside AABB — push along shallowest axis
        const penX = obs.halfX - Math.abs(pos.x - obs.x) + radius;
        const penZ = obs.halfZ - Math.abs(pos.z - obs.z) + radius;
        if (penX < penZ) {
          pos.x += pos.x >= obs.x ? penX : -penX;
        } else {
          pos.z += pos.z >= obs.z ? penZ : -penZ;
        }
      }
    }
  }

  // Keep inside circular arena play bounds
  const r = Math.hypot(pos.x, pos.z);
  const maxR = PLAY_BOUNDS - radius;
  if (r > maxR && r > 0.001) {
    pos.x = (pos.x / r) * maxR;
    pos.z = (pos.z / r) * maxR;
    hit = true;
  }
  return hit;
}

/**
 * Check if a point/sphere (bullet) intersects an obstacle, returning the obstacle and surface normal.
 */
export function checkBulletObstacleHit(
  bp: THREE.Vector3,
  bulletRadius: number,
  obstacles: Obstacle[],
): { obs: Obstacle; normalX: number; normalZ: number } | null {
  for (const obs of obstacles) {
    if (!obs.alive) continue;
    if (bp.y > obs.height + 0.35 || bp.y < -0.2) continue;

    const closestX = clamp(bp.x, obs.x - obs.halfX, obs.x + obs.halfX);
    const closestZ = clamp(bp.z, obs.z - obs.halfZ, obs.z + obs.halfZ);
    const dx = bp.x - closestX;
    const dz = bp.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < bulletRadius * bulletRadius) {
      let nx = 0;
      let nz = 0;
      if (distSq > 0.00001) {
        const d = Math.sqrt(distSq);
        nx = dx / d;
        nz = dz / d;
      } else {
        const rx = Math.abs(bp.x - obs.x) / obs.halfX;
        const rz = Math.abs(bp.z - obs.z) / obs.halfZ;
        if (rx > rz) nx = bp.x >= obs.x ? 1 : -1;
        else nz = bp.z >= obs.z ? 1 : -1;
      }
      return { obs, normalX: nx, normalZ: nz };
    }
  }
  return null;
}

/**
 * Raycast against obstacles on the XZ plane (for Sniper laser sight & line-of-sight).
 */
export function raycastObstaclesXZ(
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
  obstacles: Obstacle[],
): number {
  let closest = maxDist;
  for (const obs of obstacles) {
    if (!obs.alive || obs.height < 0.9) continue;
    const minX = obs.x - obs.halfX;
    const maxX = obs.x + obs.halfX;
    const minZ = obs.z - obs.halfZ;
    const maxZ = obs.z + obs.halfZ;

    let tmin = 0;
    let tmax = closest;

    if (Math.abs(dirX) < 1e-6) {
      if (originX < minX || originX > maxX) continue;
    } else {
      let tx1 = (minX - originX) / dirX;
      let tx2 = (maxX - originX) / dirX;
      if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
      tmin = Math.max(tmin, tx1);
      tmax = Math.min(tmax, tx2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dirZ) < 1e-6) {
      if (originZ < minZ || originZ > maxZ) continue;
    } else {
      let tz1 = (minZ - originZ) / dirZ;
      let tz2 = (maxZ - originZ) / dirZ;
      if (tz1 > tz2) [tz1, tz2] = [tz2, tz1];
      tmin = Math.max(tmin, tz1);
      tmax = Math.min(tmax, tz2);
      if (tmin > tmax) continue;
    }

    if (tmin > 0 && tmin < closest) closest = tmin;
  }
  return closest;
}
