import * as THREE from 'three';
import { AssetManager, TankModelKey, TankRig, disposeInstance, setRigHitFlash } from './AssetManager';
import { Obstacle, raycastObstaclesXZ, resolveCircleObstacles } from './levels';
import { HealthBar3D } from './HealthBar';
import { Particles } from './Particles';
import { AudioEngine } from './Audio';
import { damp, rand, rotateToward } from './util';

export type EnemyArchetype = 'scout' | 'heavy' | 'sniper';

export interface FireIntent {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  color: number;
  speed: number;
  damage: number;
  heavy?: boolean;
  sniper?: boolean;
}

const ARCHETYPE_SPEC: Record<
  EnemyArchetype,
  {
    modelKey: TankModelKey;
    baseHp: number;
    radius: number;
    barHeight: number;
    shadowX: number;
    shadowZ: number;
    speed: number;
    preferMinDist: number;
    preferMaxDist: number;
    fireInterval: number;
    bulletSpeed: number;
    bulletDamage: number;
    bulletColor: number;
    scoreValue: number;
    coinValue: number;
  }
> = {
  scout: {
    modelKey: 'enemy_scout',
    baseHp: 56,
    radius: 0.95,
    barHeight: 2.05,
    shadowX: 0.95,
    shadowZ: 1.12,
    speed: 6.0,
    preferMinDist: 6.5,
    preferMaxDist: 12.5,
    fireInterval: 2.0,
    bulletSpeed: 21,
    bulletDamage: 10,
    bulletColor: 0xffa630,
    scoreValue: 120,
    coinValue: 12,
  },
  heavy: {
    modelKey: 'enemy_heavy',
    baseHp: 130,
    radius: 1.3,
    barHeight: 2.55,
    shadowX: 1.32,
    shadowZ: 1.48,
    speed: 3.4,
    preferMinDist: 5.5,
    preferMaxDist: 10.5,
    fireInterval: 2.9,
    bulletSpeed: 17,
    bulletDamage: 22,
    bulletColor: 0xff4530,
    scoreValue: 220,
    coinValue: 22,
  },
  sniper: {
    modelKey: 'enemy_sniper',
    baseHp: 74,
    radius: 1.05,
    barHeight: 2.15,
    shadowX: 1.05,
    shadowZ: 1.25,
    speed: 4.1,
    preferMinDist: 14.0,
    preferMaxDist: 22.5,
    fireInterval: 3.5,
    bulletSpeed: 39,
    bulletDamage: 20,
    bulletColor: 0xc26bff,
    scoreValue: 190,
    coinValue: 18,
  },
};

export class Enemy {
  rig: TankRig;
  group: THREE.Group;
  kind: EnemyArchetype;
  hp: number;
  hpMax: number;
  alive = true;
  radius: number;
  headY: number;
  scoreValue: number;
  coinValue: number;
  meleeCd = 0;

  bodyYaw = 0;
  aimYaw = 0;

  private bar: HealthBar3D;
  private speed: number;
  private fireTimer: number;
  private fireInterval: number;
  private strafeDir = Math.random() < 0.5 ? 1 : -1;
  private strafeFlipTimer = rand(2.5, 5.0);
  private burstLeft = 0;
  private burstTimer = 0;

  // Telegraph states (Heavy muzzle wind-up & Sniper red laser sight!)
  private telegraphTime = 0;
  private telegraphMax = 0;
  private lockedAimYaw = 0;
  private laserLine: THREE.Mesh | null = null;
  private chargeOrb: THREE.Mesh | null = null;

  // Animation
  private barrelRecoil = 0;
  private hitFlash = 0;
  private dustTimer = 0;
  private muzzleToggle = 0;

  constructor(
    scene: THREE.Scene,
    assets: AssetManager,
    kind: EnemyArchetype,
    hpScale: number,
    speedMul = 1,
    fireRateMul = 1,
  ) {
    this.kind = kind;
    const spec = ARCHETYPE_SPEC[kind];
    this.rig = assets.createTankRig(spec.modelKey, spec.shadowX, spec.shadowZ);
    this.group = this.rig.root;

    this.hpMax = Math.round(spec.baseHp * hpScale);
    this.hp = this.hpMax;
    this.radius = spec.radius;
    this.headY = spec.barHeight - 0.55;
    this.speed = spec.speed * rand(0.92, 1.08) * speedMul;
    this.fireInterval = (spec.fireInterval * rand(0.9, 1.12)) / Math.max(0.4, fireRateMul);
    this.fireTimer = rand(0.8, this.fireInterval * 0.9);
    this.scoreValue = spec.scoreValue;
    this.coinValue = spec.coinValue;

    this.bar = new HealthBar3D(kind === 'heavy' ? 1.5 : 1.15);
    this.bar.group.position.y = spec.barHeight;
    this.group.add(this.bar.group);

    // Sniper red laser-sight beam (lives in world scene so length/orientation are exact)
    if (kind === 'sniper') {
      const geo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
      geo.rotateX(Math.PI / 2);
      geo.translate(0, 0, 0.5); // extends along +Z from origin
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2952,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.laserLine = new THREE.Mesh(geo, mat);
      this.laserLine.visible = false;
      scene.add(this.laserLine);
    }

    // Heavy glowing charge telegraph orb attached to muzzle
    if (kind === 'heavy') {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5a20,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.chargeOrb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat);
      this.chargeOrb.visible = false;
      scene.add(this.chargeOrb);
    }

    scene.add(this.group);
  }

  spawnAt(pos: THREE.Vector3) {
    this.group.position.set(pos.x, 0, pos.z);
    // Face inward toward arena center on spawn
    this.bodyYaw = Math.atan2(-pos.x, -pos.z);
    this.aimYaw = this.bodyYaw;
    this.syncTransforms();
  }

  faceBar(cam: THREE.Camera) {
    this.bar.faceCamera(cam);
  }

  getMuzzleWorldPos(alternate = false): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const out = new THREE.Vector3();
    if (alternate && this.rig.muzzleL && this.rig.muzzleR) {
      const node = this.muzzleToggle++ % 2 === 0 ? this.rig.muzzleL : this.rig.muzzleR;
      node.getWorldPosition(out);
      return out;
    }
    if (this.rig.muzzle) {
      this.rig.muzzle.getWorldPosition(out);
      return out;
    }
    const p = this.group.position;
    const reach = this.kind === 'sniper' ? 2.0 : this.kind === 'heavy' ? 1.7 : 1.4;
    return new THREE.Vector3(p.x + Math.sin(this.aimYaw) * reach, 1.05, p.z + Math.cos(this.aimYaw) * reach);
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    obstacles: Obstacle[],
    particles: Particles,
    audio: AudioEngine,
  ): FireIntent | null {
    if (!this.alive) return null;
    if (this.meleeCd > 0) this.meleeCd -= dt;

    const spec = ARCHETYPE_SPEC[this.kind];
    const p = this.group.position;
    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const toPlayerYaw = Math.atan2(dx, dz);

    // Periodic flank direction switch
    this.strafeFlipTimer -= dt;
    if (this.strafeFlipTimer <= 0) {
      this.strafeFlipTimer = rand(2.4, 4.8);
      this.strafeDir *= -1;
    }

    // --- 1. Archetype movement ---
    let moveVecX = 0;
    let moveVecZ = 0;
    const nx = dx / dist;
    const nz = dz / dist;
    const tanX = -nz * this.strafeDir;
    const tanZ = nx * this.strafeDir;

    const isCharging = this.telegraphTime > 0;
    if (this.kind === 'scout') {
      // Fast flanker: aggressively circles & dives in/out
      const radial = dist > spec.preferMaxDist ? 0.9 : dist < spec.preferMinDist ? -0.55 : 0.15;
      moveVecX = nx * radial + tanX * 0.95;
      moveVecZ = nz * radial + tanZ * 0.95;
    } else if (this.kind === 'heavy') {
      // Armored rusher: advances steadily, slows down while telegraphing siege cannon
      const spdMul = isCharging ? 0.25 : 1.0;
      const radial = dist > spec.preferMinDist ? 1.0 : 0.1;
      moveVecX = (nx * radial + tanX * 0.22) * spdMul;
      moveVecZ = (nz * radial + tanZ * 0.22) * spdMul;
    } else {
      // Sniper: holds long range, stops cleanly while laser-locking!
      if (!isCharging) {
        if (dist < spec.preferMinDist) {
          moveVecX = -nx * 0.85 + tanX * 0.5;
          moveVecZ = -nz * 0.85 + tanZ * 0.5;
        } else if (dist > spec.preferMaxDist) {
          moveVecX = nx * 0.75 + tanX * 0.45;
          moveVecZ = nz * 0.75 + tanZ * 0.45;
        } else {
          moveVecX = tanX * 0.65;
          moveVecZ = tanZ * 0.65;
        }
      }
    }

    const mvLen = Math.hypot(moveVecX, moveVecZ);
    if (mvLen > 0.08) {
      const mx = moveVecX / mvLen;
      const mz = moveVecZ / mvLen;
      const desiredBody = Math.atan2(mx, mz);
      this.bodyYaw = rotateToward(this.bodyYaw, desiredBody, (this.kind === 'scout' ? 6.5 : 4.2) * dt);
      const stepSpeed = this.speed * Math.min(1, mvLen);
      p.x += Math.sin(this.bodyYaw) * stepSpeed * dt;
      p.z += Math.cos(this.bodyYaw) * stepSpeed * dt;
      if (this.rig.trackMapL) this.rig.trackMapL.offset.y += stepSpeed * 0.42 * dt;
      if (this.rig.trackMapR) this.rig.trackMapR.offset.y += stepSpeed * 0.42 * dt;

      const blocked = resolveCircleObstacles(p, this.radius, 0, obstacles);
      if (blocked) {
        // Slide smoothly around obstacle by flipping flank direction occasionally
        this.strafeDir *= -1;
      }

      // Occasional enemy tread dust
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = this.kind === 'scout' ? 0.16 : 0.24;
        particles.treadDust(new THREE.Vector3(p.x - Math.sin(this.bodyYaw) * 0.85, 0.1, p.z - Math.cos(this.bodyYaw) * 0.85));
      }
    } else {
      resolveCircleObstacles(p, this.radius, 0, obstacles);
    }

    // --- 2. Turret Aiming ---
    if (this.kind === 'sniper' && this.telegraphTime > 0 && this.telegraphTime < 0.28) {
      // Lock sniper aim right before firing so dodging is rewarding!
      this.aimYaw = rotateToward(this.aimYaw, this.lockedAimYaw, 12 * dt);
    } else {
      const turnRate = this.kind === 'scout' ? 7.5 : this.kind === 'sniper' ? 5.0 : 4.2;
      this.aimYaw = rotateToward(this.aimYaw, toPlayerYaw, turnRate * dt);
      if (this.kind === 'sniper') this.lockedAimYaw = this.aimYaw;
    }

    // --- 3. Animations ---
    this.barrelRecoil = damp(this.barrelRecoil, 0, 12, dt);
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
      setRigHitFlash(
        this.rig.materials,
        this.rig.baseEmissives,
        this.rig.baseEmissiveIntensities,
        this.hitFlash,
        0xffffff,
      );
    }
    this.syncTransforms();

    // --- 4. Combat & Telegraph logic ---
    let intent: FireIntent | null = null;

    // Scout quick 2nd burst shot
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstLeft -= 1;
        this.burstTimer = 0.19;
        intent = this.emitShot(spec, particles, false, false);
      }
      return intent;
    }

    // Handle active telegraph (Heavy wind-up or Sniper laser sight)
    if (this.telegraphTime > 0) {
      this.telegraphTime -= dt;
      const progress = 1 - Math.max(0, this.telegraphTime / Math.max(0.01, this.telegraphMax));
      const muzzle = this.getMuzzleWorldPos();

      if (this.laserLine) {
        const dirX = Math.sin(this.aimYaw);
        const dirZ = Math.cos(this.aimYaw);
        const rayLen = raycastObstaclesXZ(muzzle.x, muzzle.z, dirX, dirZ, 36, obstacles);
        this.laserLine.visible = true;
        this.laserLine.position.copy(muzzle);
        this.laserLine.rotation.y = this.aimYaw;
        const thickness = 0.8 + progress * 1.4;
        this.laserLine.scale.set(thickness, thickness, Math.max(0.5, rayLen));
        const lMat = this.laserLine.material as THREE.MeshBasicMaterial;
        const urgentBlink = this.telegraphTime < 0.28 ? (Math.floor(this.telegraphTime * 32) % 2 === 0 ? 1.0 : 0.25) : 0.65 + progress * 0.35;
        lMat.opacity = urgentBlink;
        lMat.color.setHex(this.telegraphTime < 0.28 ? 0xffef5c : 0xff2952);
      }

      if (this.chargeOrb) {
        this.chargeOrb.visible = true;
        this.chargeOrb.position.copy(muzzle);
        const s = 0.4 + progress * 1.15;
        this.chargeOrb.scale.setScalar(s);
      }

      if (this.telegraphTime <= 0) {
        if (this.laserLine) this.laserLine.visible = false;
        if (this.chargeOrb) this.chargeOrb.visible = false;
        this.fireTimer = this.fireInterval;
        intent = this.emitShot(spec, particles, this.kind === 'heavy', this.kind === 'sniper');
      }
      return intent;
    }

    // Cooldown countdown
    this.fireTimer -= dt;
    if (this.fireTimer <= 0 && dist < 30) {
      // Check clear line of sight before sniper/heavy starts shooting into a brick wall point-blank
      const muzzle = this.getMuzzleWorldPos();
      const hitDist = raycastObstaclesXZ(muzzle.x, muzzle.z, nx, nz, dist, obstacles);
      if (hitDist < dist - 1.5 && dist > 6) {
        this.fireTimer = 0.45;
        return null;
      }

      if (this.kind === 'sniper') {
        this.telegraphMax = 1.05;
        this.telegraphTime = this.telegraphMax;
        this.lockedAimYaw = toPlayerYaw;
        audio.sniperLock();
      } else if (this.kind === 'heavy') {
        this.telegraphMax = 0.55;
        this.telegraphTime = this.telegraphMax;
      } else {
        // Scout rapid twin burst!
        this.fireTimer = this.fireInterval;
        this.burstLeft = 1;
        this.burstTimer = 0.19;
        intent = this.emitShot(spec, particles, false, false);
      }
    }

    return intent;
  }

  private emitShot(
    spec: (typeof ARCHETYPE_SPEC)[EnemyArchetype],
    particles: Particles,
    heavy: boolean,
    sniper: boolean,
  ): FireIntent {
    const pos = this.getMuzzleWorldPos(this.kind === 'scout');
    const dir = new THREE.Vector3(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw)).normalize();
    this.barrelRecoil = heavy ? 0.34 : 0.24;
    particles.muzzle(pos, dir, spec.bulletColor);
    return {
      pos,
      dir,
      color: spec.bulletColor,
      speed: spec.bulletSpeed,
      damage: spec.bulletDamage,
      heavy,
      sniper,
    };
  }

  private syncTransforms() {
    this.group.rotation.y = this.bodyYaw;
    this.rig.turret.rotation.y = this.aimYaw - this.bodyYaw;
    if (this.rig.barrel) {
      this.rig.barrel.position.z = this.rig.barrelBaseZ - this.barrelRecoil;
    }
  }

  takeDamage(dmg: number, hitPos: THREE.Vector3, particles: Particles): { crit: boolean; dmg: number; killed: boolean } {
    // Turret / high hit or lucky direct core strike counts as a crisp crit!
    const crit = hitPos.y >= this.headY - 0.12 || Math.random() < 0.16;
    const finalDmg = crit ? Math.round(dmg * 1.65) : dmg;
    this.hp -= finalDmg;
    this.hitFlash = 1.0;
    this.bar.set(this.hp / this.hpMax);
    particles.hit(hitPos, crit);
    if (this.hp <= 0 && this.alive) {
      this.alive = false;
      return { crit, dmg: finalDmg, killed: true };
    }
    return { crit, dmg: finalDmg, killed: false };
  }

  centerWorld(): THREE.Vector3 {
    return new THREE.Vector3(this.group.position.x, 0.95, this.group.position.z);
  }

  dispose(scene: THREE.Scene, particles?: Particles) {
    if (particles) {
      const scale = this.kind === 'heavy' ? 1.55 : this.kind === 'sniper' ? 1.2 : 1.05;
      const col = ARCHETYPE_SPEC[this.kind].bulletColor;
      particles.explosion(this.centerWorld(), col, scale);
    }
    if (this.laserLine) {
      scene.remove(this.laserLine);
      this.laserLine.geometry.dispose();
      (this.laserLine.material as THREE.Material).dispose();
      this.laserLine = null;
    }
    if (this.chargeOrb) {
      scene.remove(this.chargeOrb);
      this.chargeOrb.geometry.dispose();
      (this.chargeOrb.material as THREE.Material).dispose();
      this.chargeOrb = null;
    }
    this.bar.dispose();
    scene.remove(this.group);
    disposeInstance(this.group);
  }
}
