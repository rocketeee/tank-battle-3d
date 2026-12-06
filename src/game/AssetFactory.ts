import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BiomeId } from './UIContract';
import type { TankModelKey, PickupModelKey, ShellModelKey, EnvModelKey } from './AssetManager';

/**
 * Stylized cartoon procedural fallbacks matching the exact scale, Y-up, +Z forward,
 * and named child node contract (`hull`, `turret`, `barrel`, `muzzle`, `tracks_l`, `tracks_r`).
 * Used automatically only if an individual .glb or texture fails to load.
 */

function mat(
  color: number,
  opts: { rough?: number; metal?: number; emissive?: number; emI?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.52,
    metalness: opts.metal ?? 0.12,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emI ?? 0.8,
  });
}

function rbox(
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  r = 0.12,
): THREE.Mesh {
  const radius = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  m: THREE.Material,
  seg = 14,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const TANK_SPECS: Record<
  TankModelKey,
  {
    primary: number;
    accent: number;
    hullW: number;
    hullH: number;
    hullD: number;
    turretY: number;
    turretW: number;
    barrelLen: number;
    barrelR: number;
    scale: number;
  }
> = {
  player_tank: {
    primary: 0x2a7bff,
    accent: 0xffd23f,
    hullW: 1.45,
    hullH: 0.62,
    hullD: 2.15,
    turretY: 1.05,
    turretW: 1.15,
    barrelLen: 1.25,
    barrelR: 0.15,
    scale: 1,
  },
  enemy_scout: {
    primary: 0xff8c24,
    accent: 0xffe066,
    hullW: 1.2,
    hullH: 0.52,
    hullD: 1.85,
    turretY: 0.9,
    turretW: 0.92,
    barrelLen: 1.05,
    barrelR: 0.11,
    scale: 1,
  },
  enemy_heavy: {
    primary: 0xd9383a,
    accent: 0x454a54,
    hullW: 1.72,
    hullH: 0.78,
    hullD: 2.45,
    turretY: 1.24,
    turretW: 1.38,
    barrelLen: 1.2,
    barrelR: 0.21,
    scale: 1,
  },
  enemy_sniper: {
    primary: 0x7b4dff,
    accent: 0x36e6ff,
    hullW: 1.35,
    hullH: 0.56,
    hullD: 2.15,
    turretY: 0.98,
    turretW: 1.05,
    barrelLen: 1.75,
    barrelR: 0.11,
    scale: 1,
  },
  boss_tank: {
    primary: 0xb82038,
    accent: 0xffb830,
    hullW: 2.9,
    hullH: 1.1,
    hullD: 4.1,
    turretY: 1.75,
    turretW: 2.35,
    barrelLen: 2.2,
    barrelR: 0.28,
    scale: 1,
  },
};

export function makeFallbackTank(key: TankModelKey): THREE.Group {
  const s = TANK_SPECS[key];
  const root = new THREE.Group();
  root.name = key;

  const mainMat = mat(s.primary, { rough: 0.42, metal: 0.18 });
  const accentMat = mat(s.accent, { rough: 0.35, metal: 0.35 });
  const darkMat = mat(0x282d38, { rough: 0.72, metal: 0.25 });
  const steelMat = mat(0x636c7a, { rough: 0.45, metal: 0.5 });

  // Tracks left (+X) & right (-X)
  const trackOffsetX = s.hullW * 0.5 + 0.18;
  for (const side of ['tracks_l', 'tracks_r'] as const) {
    const sx = side === 'tracks_l' ? 1 : -1;
    const tr = new THREE.Group();
    tr.name = side;
    const tread = rbox(0.42, s.hullH * 0.92, s.hullD * 1.04, darkMat, sx * trackOffsetX, s.hullH * 0.46, 0, 0.16);
    tr.add(tread);
    root.add(tr);
  }

  // Hull
  const hull = new THREE.Group();
  hull.name = 'hull';
  hull.add(rbox(s.hullW, s.hullH, s.hullD, mainMat, 0, s.hullH * 0.5 + 0.22, 0, 0.16));
  hull.add(rbox(s.hullW * 0.75, s.hullH * 0.32, s.hullD * 0.28, accentMat, 0, s.hullH * 0.55 + 0.22, s.hullD * 0.36, 0.08));
  root.add(hull);

  // Turret
  const turret = new THREE.Group();
  turret.name = 'turret';
  turret.position.set(0, s.turretY, 0);
  turret.add(rbox(s.turretW, s.hullH * 0.88, s.turretW * 1.05, mainMat, 0, 0.15, -0.05, 0.18));
  const hatch = cyl(s.turretW * 0.24, s.turretW * 0.26, 0.14, accentMat, 12);
  hatch.position.set(-s.turretW * 0.18, s.hullH * 0.48 + 0.14, -0.1);
  turret.add(hatch);
  root.add(turret);

  // Barrel (child of turret, points +Z)
  const barrel = new THREE.Group();
  barrel.name = 'barrel';
  barrel.position.set(0, 0.12, s.turretW * 0.42);
  const tube = cyl(s.barrelR * 0.88, s.barrelR, s.barrelLen, steelMat, 14);
  tube.rotation.x = Math.PI / 2;
  tube.position.z = s.barrelLen * 0.5;
  barrel.add(tube);

  const tip = cyl(s.barrelR * 1.25, s.barrelR * 1.15, 0.22, accentMat, 14);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = s.barrelLen;
  barrel.add(tip);

  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0, s.barrelLen + 0.14);
  barrel.add(muzzle);

  turret.add(barrel);
  return root;
}

export function makeFallbackPickup(key: PickupModelKey): THREE.Group {
  const g = new THREE.Group();
  g.name = key;
  const palette: Record<PickupModelKey, number> = {
    pickup_heal: 0x38e56b,
    pickup_rapid: 0xffc830,
    pickup_shield: 0x36d8ff,
    pickup_speed: 0xff6b35,
  };
  const col = palette[key];
  const m = mat(col, { rough: 0.28, metal: 0.2, emissive: col, emI: 0.45 });
  const body =
    key === 'pickup_shield'
      ? new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 1), m)
      : rbox(0.7, 0.7, 0.7, m, 0, 0, 0, 0.18);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  return g;
}

export function makeFallbackShell(key: ShellModelKey): THREE.Group {
  const g = new THREE.Group();
  g.name = key;
  const heavy = key === 'shell_heavy';
  const r = heavy ? 0.18 : 0.12;
  const len = heavy ? 0.72 : 0.5;
  const body = cyl(r * 0.65, r, len, mat(heavy ? 0xff5a2a : 0xffd54a, { emissive: heavy ? 0xff4510 : 0xffaa20, emI: 0.9 }), 10);
  body.rotation.x = Math.PI / 2;
  body.castShadow = false;
  g.add(body);
  return g;
}

export function makeFallbackEnvProp(key: EnvModelKey): THREE.Group {
  const g = new THREE.Group();
  g.name = key;
  switch (key) {
    case 'wall_brick':
      g.add(rbox(2.0, 1.8, 2.0, mat(0xc96c45, { rough: 0.78 }), 0, 0.9, 0, 0.14));
      break;
    case 'wall_steel':
      g.add(rbox(2.0, 2.0, 2.0, mat(0x647082, { rough: 0.4, metal: 0.55 }), 0, 1.0, 0, 0.12));
      break;
    case 'bunker_corner':
      g.add(rbox(2.2, 2.2, 2.2, mat(0x525c6b, { rough: 0.55, metal: 0.35 }), 0, 1.1, 0, 0.18));
      break;
    case 'crate_wood':
      g.add(rbox(1.5, 1.5, 1.5, mat(0xc48b47, { rough: 0.72 }), 0, 0.75, 0, 0.1));
      break;
    case 'sandbag_wall':
      g.add(rbox(2.2, 1.1, 1.05, mat(0xd2b47c, { rough: 0.85 }), 0, 0.55, 0, 0.25));
      break;
    case 'barrel_explosive': {
      const drum = cyl(0.46, 0.46, 1.35, mat(0xe83131, { rough: 0.35, metal: 0.35, emissive: 0x4a0808, emI: 0.3 }), 16);
      drum.position.y = 0.675;
      const band = cyl(0.48, 0.48, 0.24, mat(0xffd230, { rough: 0.4, emissive: 0x553b00, emI: 0.25 }), 16);
      band.position.y = 0.72;
      g.add(drum, band);
      break;
    }
    case 'tree_pine': {
      const trunk = cyl(0.26, 0.35, 1.4, mat(0x7c4d2d, { rough: 0.9 }), 10);
      trunk.position.y = 0.7;
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.9, 10), mat(0x3a9b48, { rough: 0.8 }));
      c1.position.y = 2.1;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 10), mat(0x4cb858, { rough: 0.8 }));
      c2.position.y = 3.2;
      c2.castShadow = true;
      g.add(trunk, c1, c2);
      break;
    }
    case 'tree_palm': {
      const trunk = cyl(0.22, 0.34, 3.6, mat(0xa67848, { rough: 0.88 }), 10);
      trunk.position.y = 1.8;
      g.add(trunk);
      const leafMat = mat(0x4eb442, { rough: 0.75 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = rbox(0.55, 0.14, 1.8, leafMat, Math.sin(a) * 0.9, 3.65, Math.cos(a) * 0.9, 0.06);
        leaf.rotation.y = a;
        leaf.rotation.x = 0.35;
        g.add(leaf);
      }
      break;
    }
    case 'rock_cluster': {
      const rm = mat(0x88909c, { rough: 0.88 });
      const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), rm);
      r1.position.set(0, 0.8, 0);
      r1.castShadow = true;
      r1.receiveShadow = true;
      const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), rm);
      r2.position.set(0.85, 0.45, 0.4);
      r2.castShadow = true;
      g.add(r1, r2);
      break;
    }
    case 'tank_trap': {
      const tm = mat(0x525a66, { rough: 0.45, metal: 0.65 });
      for (let i = 0; i < 3; i++) {
        const bar = rbox(0.24, 1.8, 0.24, tm, 0, 0.72, 0, 0.04);
        bar.rotation.set(i === 0 ? 0.7 : -0.7, (i * Math.PI) / 3, 0.6);
        g.add(bar);
      }
      break;
    }
    case 'radar_tower': {
      const base = cyl(0.45, 0.7, 3.6, mat(0x5c6878, { rough: 0.5, metal: 0.4 }), 10);
      base.position.y = 1.8;
      const dish = new THREE.Group();
      dish.name = 'dish';
      dish.position.set(0, 3.9, 0);
      const saucer = cyl(0.95, 0.25, 0.4, mat(0xe6ecf5, { rough: 0.35, metal: 0.2 }), 14);
      saucer.rotation.x = Math.PI * 0.35;
      dish.add(saucer);
      g.add(base, dish);
      break;
    }
    case 'base_flag': {
      const pole = cyl(0.08, 0.1, 3.6, mat(0xc4cdd9, { metal: 0.6, rough: 0.35 }), 8);
      pole.position.y = 1.8;
      const flag = rbox(1.1, 0.65, 0.08, mat(0x2a8cff, { emissive: 0x0b3a70, emI: 0.3 }), 0.58, 3.15, 0, 0.03);
      g.add(pole, flag);
      break;
    }
  }
  return g;
}

export function makeFallbackGroundTexture(biome: BiomeId): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const colors: Record<BiomeId, [string, string, string]> = {
    meadow: ['#63b848', '#52a33a', '#78cc58'],
    desert: ['#e2b86d', '#d3a256', '#ecc982'],
    snow: ['#d9eef8', '#c3e0f0', '#eef8ff'],
    volcano: ['#3e3c48', '#2f2d38', '#543c44'],
  };
  const [c1, c2, c3] = colors[biome];
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = c2;
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      if (((x + y) / 64) % 2 === 0) ctx.fillRect(x, y, 64, 64);
    }
  }
  ctx.fillStyle = c3;
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc((i * 73) % 256, (i * 137) % 256, 4 + (i % 6), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
