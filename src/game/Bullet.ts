import * as THREE from 'three';
import { AssetManager, ShellModelKey, disposeInstance } from './AssetManager';

export interface Bullet {
  group: THREE.Group;
  vel: THREE.Vector3;
  damage: number;
  fromPlayer: boolean;
  heavy: boolean;
  radius: number;
  life: number;
  alive: boolean;
  color: number;
  bouncesLeft: number;
  trailTimer: number;
}

const FORWARD_Z = new THREE.Vector3(0, 0, 1);

export class BulletManager {
  list: Bullet[] = [];
  private scene: THREE.Scene;
  private assets: AssetManager;

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.assets = assets;
  }

  spawn(opts: {
    pos: THREE.Vector3;
    dir: THREE.Vector3;
    speed: number;
    damage: number;
    fromPlayer: boolean;
    heavy?: boolean;
    color?: number;
    radius?: number;
    life?: number;
    bounces?: number;
  }): Bullet {
    const heavy = opts.heavy ?? false;
    const color = opts.color ?? (opts.fromPlayer ? 0xffd54a : heavy ? 0xff4c2e : 0xff8230);
    const key: ShellModelKey = heavy ? 'shell_heavy' : 'shell_standard';

    const group = new THREE.Group();
    const model = this.assets.instantiateModel(key, false);
    model.scale.setScalar(heavy ? 1.15 : 1.0);
    group.add(model);

    // Bright cartoon glowing tracer core/tail so shells are super readable in 3P & 1P!
    const tailGeo = new THREE.ConeGeometry(heavy ? 0.2 : 0.13, heavy ? 1.1 : 0.85, 8);
    const tailMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = heavy ? -0.58 : -0.42;
    group.add(tail);

    // Outer halo orb for readability against bright snow/desert biomes
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(heavy ? 0.28 : 0.19, 8, 8),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(glow);

    const dirNorm = opts.dir.clone().normalize();
    group.position.copy(opts.pos);
    group.quaternion.setFromUnitVectors(FORWARD_Z, dirNorm);
    this.scene.add(group);

    const b: Bullet = {
      group,
      vel: dirNorm.multiplyScalar(opts.speed),
      damage: opts.damage,
      fromPlayer: opts.fromPlayer,
      heavy,
      radius: opts.radius ?? (heavy ? 0.42 : 0.3),
      life: opts.life ?? 2.8,
      alive: true,
      color,
      bouncesLeft: opts.bounces ?? (opts.fromPlayer ? 1 : 0),
      trailTimer: 0,
    };
    this.list.push(b);
    return b;
  }

  /** Reflect velocity off a vertical wall normal (XZ) and re-orient the shell mesh. */
  reflect(b: Bullet, nx: number, nz: number) {
    const dot = b.vel.x * nx + b.vel.z * nz;
    b.vel.x -= 2 * dot * nx;
    b.vel.z -= 2 * dot * nz;
    b.group.position.x += nx * 0.28;
    b.group.position.z += nz * 0.28;
    const dirNorm = b.vel.clone().normalize();
    b.group.quaternion.setFromUnitVectors(FORWARD_Z, dirNorm);
    b.bouncesLeft -= 1;
  }

  kill(b: Bullet) {
    b.alive = false;
  }

  update(dt: number, bounds: number, onTrail?: (pos: THREE.Vector3, color: number, heavy: boolean) => void) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      b.group.position.addScaledVector(b.vel, dt);
      b.life -= dt;
      b.trailTimer -= dt;
      if (onTrail && b.alive && b.trailTimer <= 0) {
        b.trailTimer = b.heavy ? 0.025 : 0.035;
        onTrail(b.group.position, b.color, b.heavy);
      }
      const p = b.group.position;
      if (b.life <= 0 || !b.alive || Math.abs(p.x) > bounds || Math.abs(p.z) > bounds || p.y < -1) {
        this.scene.remove(b.group);
        disposeInstance(b.group);
        this.list.splice(i, 1);
      }
    }
  }

  clear() {
    for (const b of this.list) {
      this.scene.remove(b.group);
      disposeInstance(b.group);
    }
    this.list = [];
  }
}
