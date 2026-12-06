import * as THREE from 'three';
import { PowerupType } from './UIContract';
import { AssetManager, PickupModelKey, disposeInstance } from './AssetManager';

export interface PickupItem {
  id: number;
  type: PowerupType;
  group: THREE.Group;
  model: THREE.Group;
  ring: THREE.Mesh;
  pos: THREE.Vector3;
  age: number;
  maxAge: number;
  alive: boolean;
}

const PICKUP_KEY: Record<PowerupType, PickupModelKey> = {
  heal: 'pickup_heal',
  rapid: 'pickup_rapid',
  shield: 'pickup_shield',
  speed: 'pickup_speed',
};

export const PICKUP_COLORS: Record<PowerupType, number> = {
  heal: 0x38e56b,
  rapid: 0xffd038,
  shield: 0x36d8ff,
  speed: 0xff6b35,
};

export const PICKUP_LABELS: Record<PowerupType, string> = {
  heal: '生命修复 +40%',
  rapid: '极速连射 8s!',
  shield: '能量护盾 10s!',
  speed: '涡轮加速 8s!',
};

export class PickupManager {
  items: PickupItem[] = [];
  private scene: THREE.Scene;
  private assets: AssetManager;
  private nextId = 1;

  constructor(scene: THREE.Scene, assets: AssetManager) {
    this.scene = scene;
    this.assets = assets;
  }

  spawn(pos: THREE.Vector3, type?: PowerupType): PickupItem {
    const types: PowerupType[] = ['heal', 'rapid', 'shield', 'speed'];
    const chosen = type ?? types[Math.floor(Math.random() * types.length)];
    const color = PICKUP_COLORS[chosen];

    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);

    const model = this.assets.instantiateModel(PICKUP_KEY[chosen], false);
    model.scale.setScalar(1.08);
    group.add(model);

    // Glowing cartoon base halo ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 24),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);

    this.scene.add(group);
    const item: PickupItem = {
      id: this.nextId++,
      type: chosen,
      group,
      model,
      ring,
      pos: new THREE.Vector3(pos.x, 0, pos.z),
      age: 0,
      maxAge: 18,
      alive: true,
    };
    this.items.push(item);
    return item;
  }

  /**
   * Update bob/rotate animation, slight magnetic pull toward player, and return any collected types.
   */
  update(dt: number, time: number, playerPos: THREE.Vector3): PowerupType[] {
    const collected: PowerupType[] = [];

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.maxAge) {
        this.removeAt(i);
        continue;
      }

      // Gentle magnetic pull when tank is close
      const dx = playerPos.x - it.pos.x;
      const dz = playerPos.z - it.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 4.2 && dist > 0.05) {
        const pull = (1 - dist / 4.2) * 8.5 * dt;
        it.pos.x += (dx / dist) * pull;
        it.pos.z += (dz / dist) * pull;
        it.group.position.set(it.pos.x, 0, it.pos.z);
      }

      // Collect check
      if (dist < 1.55) {
        collected.push(it.type);
        this.removeAt(i);
        continue;
      }

      // Floating bob + spin animation
      const popIn = Math.min(1, it.age * 4.5);
      const scale = popIn < 1 ? 0.2 + 0.8 * Math.sin(popIn * Math.PI * 0.65) * 1.08 : 1;
      it.model.position.y = 0.18 + Math.sin(time * 3.6 + it.id) * 0.16;
      it.model.rotation.y += 2.1 * dt;
      it.model.scale.setScalar(1.08 * scale);

      // Ring pulse & blink when about to expire
      const pulse = 1 + Math.sin(time * 5 + it.id) * 0.12;
      it.ring.scale.setScalar(pulse);
      const expiring = it.maxAge - it.age < 3.5;
      it.group.visible = !expiring || Math.floor(it.age * 10) % 2 === 0;
    }

    return collected;
  }

  private removeAt(idx: number) {
    const it = this.items[idx];
    this.scene.remove(it.group);
    disposeInstance(it.group);
    this.items.splice(idx, 1);
  }

  clear() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      this.removeAt(i);
    }
  }
}
