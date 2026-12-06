import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BiomeId } from './UIContract';
import {
  makeFallbackTank,
  makeFallbackPickup,
  makeFallbackShell,
  makeFallbackEnvProp,
  makeFallbackGroundTexture,
} from './AssetFactory';

export type TankModelKey =
  | 'player_tank'
  | 'enemy_scout'
  | 'enemy_heavy'
  | 'enemy_sniper'
  | 'boss_tank';

export type PickupModelKey =
  | 'pickup_heal'
  | 'pickup_rapid'
  | 'pickup_shield'
  | 'pickup_speed';

export type ShellModelKey = 'shell_standard' | 'shell_heavy';

export type EnvModelKey =
  | 'wall_brick'
  | 'wall_steel'
  | 'bunker_corner'
  | 'crate_wood'
  | 'sandbag_wall'
  | 'barrel_explosive'
  | 'tree_pine'
  | 'tree_palm'
  | 'rock_cluster'
  | 'tank_trap'
  | 'radar_tower'
  | 'base_flag';

export type ModelKey = TankModelKey | PickupModelKey | ShellModelKey | EnvModelKey;

const MODEL_PATHS: Record<ModelKey, string> = {
  // Tanks
  player_tank: './assets/models/tanks/player_tank.glb',
  enemy_scout: './assets/models/tanks/enemy_scout.glb',
  enemy_heavy: './assets/models/tanks/enemy_heavy.glb',
  enemy_sniper: './assets/models/tanks/enemy_sniper.glb',
  boss_tank: './assets/models/tanks/boss_tank.glb',
  // Pickups
  pickup_heal: './assets/models/tanks/pickup_heal.glb',
  pickup_rapid: './assets/models/tanks/pickup_rapid.glb',
  pickup_shield: './assets/models/tanks/pickup_shield.glb',
  pickup_speed: './assets/models/tanks/pickup_speed.glb',
  // Shells
  shell_standard: './assets/models/tanks/shell_standard.glb',
  shell_heavy: './assets/models/tanks/shell_heavy.glb',
  // Environment
  wall_brick: './assets/models/env/wall_brick.glb',
  wall_steel: './assets/models/env/wall_steel.glb',
  bunker_corner: './assets/models/env/bunker_corner.glb',
  crate_wood: './assets/models/env/crate_wood.glb',
  sandbag_wall: './assets/models/env/sandbag_wall.glb',
  barrel_explosive: './assets/models/env/barrel_explosive.glb',
  tree_pine: './assets/models/env/tree_pine.glb',
  tree_palm: './assets/models/env/tree_palm.glb',
  rock_cluster: './assets/models/env/rock_cluster.glb',
  tank_trap: './assets/models/env/tank_trap.glb',
  radar_tower: './assets/models/env/radar_tower.glb',
  base_flag: './assets/models/env/base_flag.glb',
};

const TEXTURE_PATHS: Record<BiomeId, string> = {
  meadow: './assets/textures/ground_meadow.png',
  desert: './assets/textures/ground_desert.png',
  snow: './assets/textures/ground_snow.png',
  volcano: './assets/textures/ground_volcano.png',
};

export interface TankRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  hull: THREE.Object3D | null;
  turret: THREE.Object3D;
  barrel: THREE.Object3D | null;
  barrelBaseZ: number;
  muzzle: THREE.Object3D | null;
  muzzleL: THREE.Object3D | null;
  muzzleR: THREE.Object3D | null;
  tracksL: THREE.Object3D | null;
  tracksR: THREE.Object3D | null;
  trackMapL: THREE.Texture | null;
  trackMapR: THREE.Texture | null;
  contactShadow: THREE.Mesh;
  materials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  baseEmissiveIntensities: number[];
}

let sharedContactShadowTex: THREE.Texture | null = null;

function getContactShadowTexture(): THREE.Texture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  grad.addColorStop(0, 'rgba(12, 16, 28, 0.52)');
  grad.addColorStop(0.62, 'rgba(12, 16, 28, 0.28)');
  grad.addColorStop(1, 'rgba(12, 16, 28, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactShadowTex = tex;
  return tex;
}

export function createContactShadow(radiusX: number, radiusZ: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radiusX * 2.25, radiusZ * 2.25);
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.035;
  mesh.renderOrder = 1;
  mesh.userData.isContactShadow = true;
  return mesh;
}

/**
 * Apply subtle stylized cartoon rim-light & crisp toy-diorama shading
 * to MeshStandardMaterial loaded from GLBs or procedural fallbacks.
 */
export function enhanceCartoonMaterial(
  mat: THREE.Material,
  rimStrength = 0.24,
  rimColorHex = 0xdaf0ff,
): void {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return;
  if (mat.userData.cartoonEnhanced) return;
  mat.userData.cartoonEnhanced = true;

  // Keep colors crisp and punchy under ACES Filmic lighting
  mat.roughness = THREE.MathUtils.clamp(mat.roughness * 0.92, 0.22, 0.92);
  mat.envMapIntensity = 0.85;

  const rimColor = new THREE.Color(rimColorHex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCartoonRim = { value: rimStrength };
    shader.uniforms.uCartoonRimColor = { value: rimColor };
    shader.fragmentShader =
      `uniform float uCartoonRim;\nuniform vec3 uCartoonRimColor;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        {
          float cRim = 1.0 - clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );
          float cRimBand = smoothstep( 0.54, 0.90, cRim );
          outgoingLight += uCartoonRimColor * cRimBand * uCartoonRim;
        }
        #include <opaque_fragment>
        `,
      );
  };
  mat.customProgramCacheKey = () => `cartoon_rim_${rimStrength.toFixed(2)}_${rimColorHex}`;
  mat.needsUpdate = true;
}

/**
 * Safely dispose an instantiated object without destroying shared cached
 * geometries or textures owned by AssetManager templates.
 */
export function disposeInstance(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.userData.sharedGeometry && mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (!mesh.userData.sharedMaterial && mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

export class AssetManager {
  private loader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();

  private modelCache = new Map<ModelKey, THREE.Group>();
  private textureCache = new Map<BiomeId, THREE.Texture>();
  private loadedKeys = new Set<string>();
  readonly failedAssets: string[] = [];

  async preloadAll(onProgress?: (ratio: number) => void): Promise<void> {
    const modelEntries = Object.entries(MODEL_PATHS) as [ModelKey, string][];
    const texEntries = Object.entries(TEXTURE_PATHS) as [BiomeId, string][];
    const total = modelEntries.length + texEntries.length;
    let done = 0;

    const bump = () => {
      done += 1;
      onProgress?.(done / total);
    };

    const modelPromises = modelEntries.map(async ([key, url]) => {
      try {
        const gltf = await this.loader.loadAsync(url);
        const root = gltf.scene;
        const isTankOrPickup =
          key.startsWith('player_') ||
          key.startsWith('enemy_') ||
          key.startsWith('boss_') ||
          key.startsWith('pickup_') ||
          key.startsWith('shell_');
        const rim = isTankOrPickup ? 0.28 : 0.12;
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = !key.startsWith('shell_');
          mesh.receiveShadow = true;
          mesh.userData.sharedGeometry = true;
          mesh.userData.sharedMaterial = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m) enhanceCartoonMaterial(m, rim);
          }
        });
        this.modelCache.set(key, root);
        this.loadedKeys.add(key);
      } catch (err) {
        console.warn(`[AssetManager] Failed to load GLB "${key}" from ${url}; using stylized fallback.`, err);
        this.failedAssets.push(url);
      } finally {
        bump();
      }
    });

    const texPromises = texEntries.map(async ([biome, url]) => {
      try {
        const tex = await this.texLoader.loadAsync(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 4;
        this.textureCache.set(biome, tex);
        this.loadedKeys.add(`tex:${biome}`);
      } catch (err) {
        console.warn(`[AssetManager] Failed to load texture "${biome}" from ${url}; using procedural fallback.`, err);
        this.failedAssets.push(url);
        this.textureCache.set(biome, makeFallbackGroundTexture(biome));
      } finally {
        bump();
      }
    });

    await Promise.all([...modelPromises, ...texPromises]);
    if (this.failedAssets.length > 0) {
      console.warn(`[AssetManager] Preload finished with ${this.failedAssets.length} missing asset(s):`, this.failedAssets);
    }
  }

  hasModel(key: ModelKey): boolean {
    return this.modelCache.has(key);
  }

  get loadedCount(): number {
    return this.loadedKeys.size;
  }

  getGroundTexture(biome: BiomeId): THREE.Texture {
    const cached = this.textureCache.get(biome);
    if (cached) return cached;
    const fb = makeFallbackGroundTexture(biome);
    this.textureCache.set(biome, fb);
    return fb;
  }

  /**
   * Clone a model from cache (or build stylized fallback).
   * Set `cloneMaterials = true` for dynamic entities that need per-instance hit flashes.
   */
  instantiateModel(key: ModelKey, cloneMaterials = false): THREE.Group {
    const cached = this.modelCache.get(key);
    let inst: THREE.Group;
    let isFallback = false;

    if (cached) {
      inst = cached.clone(true);
    } else {
      isFallback = true;
      inst = this.buildFallback(key);
    }

    inst.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.sharedGeometry = !isFallback;
      if (cloneMaterials) {
        mesh.userData.sharedMaterial = false;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => m.clone());
        } else if (mesh.material) {
          mesh.material = mesh.material.clone();
        }
      } else {
        mesh.userData.sharedMaterial = !isFallback;
      }
    });

    return inst;
  }

  /**
   * Instantiate a tank GLB and extract its rigged animated parts:
   * hull, turret, barrel, muzzle, tracks_l, tracks_r + contact shadow + hit flash materials.
   */
  createTankRig(key: TankModelKey, shadowRadiusX: number, shadowRadiusZ: number): TankRig {
    const root = new THREE.Group();
    const modelRoot = this.instantiateModel(key, true);
    root.add(modelRoot);

    const hull = modelRoot.getObjectByName('hull') ?? null;
    let turret = modelRoot.getObjectByName('turret') ?? null;
    if (!turret) {
      console.warn(`[AssetManager] Tank "${key}" missing 'turret' child node; creating fallback pivot.`);
      turret = new THREE.Group();
      turret.name = 'turret';
      turret.position.set(0, 1.05, 0);
      modelRoot.add(turret);
    }
    const barrel = turret.getObjectByName('barrel') ?? modelRoot.getObjectByName('barrel') ?? null;
    const muzzle =
      barrel?.getObjectByName('muzzle') ??
      turret.getObjectByName('muzzle') ??
      modelRoot.getObjectByName('muzzle') ??
      null;
    const muzzleL =
      barrel?.getObjectByName('muzzle_l') ??
      turret.getObjectByName('muzzle_l') ??
      null;
    const muzzleR =
      barrel?.getObjectByName('muzzle_r') ??
      turret.getObjectByName('muzzle_r') ??
      null;
    const tracksL = modelRoot.getObjectByName('tracks_l') ?? null;
    const tracksR = modelRoot.getObjectByName('tracks_r') ?? null;

    // Clone lightweight texture wrappers on tracks_l / tracks_r for independent live V-axis tread scrolling!
    const cloneTrackMap = (node: THREE.Object3D | null): THREE.Texture | null => {
      if (!node) return null;
      let found: THREE.Texture | null = null;
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of list) {
          if (m instanceof THREE.MeshStandardMaterial && m.map && m.name.toLowerCase().includes('tread')) {
            const cloned = m.map.clone();
            cloned.wrapS = THREE.RepeatWrapping;
            cloned.wrapT = THREE.RepeatWrapping;
            cloned.needsUpdate = true;
            m.map = cloned;
            found = cloned;
          }
        }
      });
      return found;
    };
    const trackMapL = cloneTrackMap(tracksL);
    const trackMapR = cloneTrackMap(tracksR);

    const contactShadow = createContactShadow(shadowRadiusX, shadowRadiusZ);
    root.add(contactShadow);

    const materials: THREE.MeshStandardMaterial[] = [];
    const baseEmissives: THREE.Color[] = [];
    const baseEmissiveIntensities: number[] = [];

    modelRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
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

    return {
      root,
      modelRoot,
      hull,
      turret,
      barrel,
      barrelBaseZ: barrel ? barrel.position.z : 0,
      muzzle,
      muzzleL,
      muzzleR,
      tracksL,
      tracksR,
      trackMapL,
      trackMapR,
      contactShadow,
      materials,
      baseEmissives,
      baseEmissiveIntensities,
    };
  }

  private buildFallback(key: ModelKey): THREE.Group {
    if (
      key === 'player_tank' ||
      key === 'enemy_scout' ||
      key === 'enemy_heavy' ||
      key === 'enemy_sniper' ||
      key === 'boss_tank'
    ) {
      return makeFallbackTank(key);
    }
    if (
      key === 'pickup_heal' ||
      key === 'pickup_rapid' ||
      key === 'pickup_shield' ||
      key === 'pickup_speed'
    ) {
      return makeFallbackPickup(key);
    }
    if (key === 'shell_standard' || key === 'shell_heavy') {
      return makeFallbackShell(key);
    }
    return makeFallbackEnvProp(key);
  }
}

const _flashCol = new THREE.Color();

/** Helper to flash all materials on a TankRig or cloned model briefly on damage. */
export function setRigHitFlash(
  materials: THREE.MeshStandardMaterial[],
  baseEmissives: THREE.Color[],
  baseEmissiveIntensities: number[],
  amount: number,
  flashHex = 0xffffff,
): void {
  _flashCol.setHex(flashHex);
  for (let i = 0; i < materials.length; i++) {
    const m = materials[i];
    if (amount > 0.01) {
      m.emissive.copy(baseEmissives[i]).lerp(_flashCol, amount);
      m.emissiveIntensity = Math.max(baseEmissiveIntensities[i], amount * 0.9);
    } else {
      m.emissive.copy(baseEmissives[i]);
      m.emissiveIntensity = baseEmissiveIntensities[i];
    }
  }
}
