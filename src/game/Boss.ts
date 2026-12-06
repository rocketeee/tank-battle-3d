import * as THREE from 'three';
import { AssetManager, TankRig, disposeInstance, setRigHitFlash } from './AssetManager';
import { Obstacle, resolveCircleObstacles } from './levels';
import { Particles } from './Particles';
import { AudioEngine } from './Audio';
import { FireIntent } from './Enemy';
import { damp, rand, rotateToward } from './util';

export interface MortarTarget {
  pos: THREE.Vector3;
  radius: number;
  timer: number;
  duration: number;
  ring: THREE.Mesh;
  fill: THREE.Mesh;
}

export interface BossUpdateResult {
  shots: FireIntent[];
  mortarImpacts: { pos: THREE.Vector3; radius: number; damage: number }[];
  summonScouts: THREE.Vector3[];
  enteredPhase2: boolean;
}

const BOSS_CONFIGS = [
  { name: '铁甲上尉 · 无畏舰', hp: 520, speed: 2.7, color: 0xff7030, spreadHalf: 1, mortarCount: 2 },
  { name: '沙暴领主 · 蝎王战车', hp: 680, speed: 3.0, color: 0xffae30, spreadHalf: 2, mortarCount: 2 },
  { name: '冰霜巨兽 · 极地要塞', hp: 860, speed: 3.1, color: 0x4ad8ff, spreadHalf: 2, mortarCount: 3 },
  { name: '熔岩统帅 · 钢铁霸主', hp: 1050, speed: 3.3, color: 0xff4530, spreadHalf: 2, mortarCount: 3 },
  { name: '终极无畏舰 · OMEGA', hp: 1350, speed: 3.5, color: 0xff2b5e, spreadHalf: 3, mortarCount: 4 },
];

export class Boss {
  rig: TankRig;
  group: THREE.Group;
  hp: number;
  hpMax: number;
  name: string;
  alive = true;
  radius = 2.3;
  headY = 2.3;
  level: number;
  phase = 1;

  bodyYaw = 0;
  aimYaw = 0;

  private scene: THREE.Scene;
  private color: number;
  private speed: number;
  private fireRateMul: number;
  private enrageThreshold: number;
  private spreadHalf: number;
  private mortarCount: number;

  private barrageTimer = 2.0;
  private mortarTimer = 4.2;
  private radialTimer = 6.5;
  private summonTimer = 9.0;

  private barrelRecoil = 0;
  private hitFlash = 0;
  private mortars: MortarTarget[] = [];

  constructor(
    scene: THREE.Scene,
    assets: AssetManager,
    level: number,
    customName?: string,
    mutatorOpts?: { enemySpeedMul?: number; enemyFireRateMul?: number; bossEnrageThreshold?: number },
  ) {
    this.scene = scene;
    this.level = Math.max(0, Math.min(BOSS_CONFIGS.length - 1, level));
    const cfg = BOSS_CONFIGS[this.level];

    this.rig = assets.createTankRig('boss_tank', 2.25, 2.55);
    this.group = this.rig.root;
    scene.add(this.group);

    this.hpMax = cfg.hp;
    this.hp = cfg.hp;
    this.name = customName ?? cfg.name;
    this.color = cfg.color;
    this.speed = cfg.speed * (mutatorOpts?.enemySpeedMul ?? 1);
    this.fireRateMul = Math.max(0.5, mutatorOpts?.enemyFireRateMul ?? 1);
    this.enrageThreshold = mutatorOpts?.bossEnrageThreshold ?? 0.58;
    this.spreadHalf = cfg.spreadHalf;
    this.mortarCount = cfg.mortarCount;
  }

  spawnAt(pos: THREE.Vector3) {
    this.group.position.set(pos.x, 0, pos.z);
    this.bodyYaw = Math.atan2(-pos.x, -pos.z);
    this.aimYaw = this.bodyYaw;
    this.syncTransforms();
  }

  getMuzzleWorldPos(side?: 'l' | 'r'): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const out = new THREE.Vector3();
    if (side === 'l' && this.rig.muzzleL) {
      this.rig.muzzleL.getWorldPosition(out);
      return out;
    }
    if (side === 'r' && this.rig.muzzleR) {
      this.rig.muzzleR.getWorldPosition(out);
      return out;
    }
    if (this.rig.muzzle) {
      this.rig.muzzle.getWorldPosition(out);
      return out;
    }
    const p = this.group.position;
    return new THREE.Vector3(p.x + Math.sin(this.aimYaw) * 2.8, 1.9, p.z + Math.cos(this.aimYaw) * 2.8);
  }

  update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    obstacles: Obstacle[],
    particles: Particles,
    audio: AudioEngine,
  ): BossUpdateResult {
    const res: BossUpdateResult = {
      shots: [],
      mortarImpacts: [],
      summonScouts: [],
      enteredPhase2: false,
    };
    if (!this.alive) return res;

    // --- 1. Phase transitions (driven by Grok WaveMutator bossEnrageThreshold!) ---
    const hpRatio = this.hp / this.hpMax;
    if (this.phase === 1 && hpRatio <= this.enrageThreshold) {
      this.phase = 2;
      res.enteredPhase2 = true;
      this.summonTimer = 1.2; // quickly summon escort scouts on Phase 2!
      particles.ring(new THREE.Vector3(this.group.position.x, 0.2, this.group.position.z), 0xff2b5e, 6.5);
      audio.bossWarn();
    } else if (this.phase === 2 && this.level >= 3 && hpRatio <= Math.min(0.28, this.enrageThreshold * 0.65)) {
      this.phase = 3;
      particles.ring(new THREE.Vector3(this.group.position.x, 0.2, this.group.position.z), 0xffd54a, 7.2);
      audio.bossWarn();
    }

    // --- 2. Movement & Turret Aim ---
    const p = this.group.position;
    const dx = playerPos.x - p.x;
    const dz = playerPos.z - p.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;
    const toPlayerYaw = Math.atan2(dx, dz);

    const tangentX = -nz;
    const tangentZ = nx;
    const radial = dist > 15 ? 0.9 : dist < 9.5 ? -0.65 : 0;
    const strafe = Math.sin(time * 0.55) * 0.75;
    const mvX = nx * radial + tangentX * strafe;
    const mvZ = nz * radial + tangentZ * strafe;
    const mvLen = Math.hypot(mvX, mvZ);
    if (mvLen > 0.08) {
      const desiredBody = Math.atan2(mvX, mvZ);
      this.bodyYaw = rotateToward(this.bodyYaw, desiredBody, 2.2 * dt);
      const spd = this.speed * (this.phase >= 2 ? 1.22 : 1.0);
      p.x += Math.sin(this.bodyYaw) * spd * dt;
      p.z += Math.cos(this.bodyYaw) * spd * dt;
      if (this.rig.trackMapL) this.rig.trackMapL.offset.y += spd * 0.32 * dt;
      if (this.rig.trackMapR) this.rig.trackMapR.offset.y += spd * 0.32 * dt;
      resolveCircleObstacles(p, this.radius, 0, obstacles);
    }

    this.aimYaw = rotateToward(this.aimYaw, toPlayerYaw, (this.phase >= 2 ? 4.2 : 3.2) * dt);

    // --- 3. Recoil & Hit Flash ---
    this.barrelRecoil = damp(this.barrelRecoil, 0, 10, dt);
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 5.5);
      setRigHitFlash(
        this.rig.materials,
        this.rig.baseEmissives,
        this.rig.baseEmissiveIntensities,
        this.hitFlash,
        this.phase >= 2 ? 0xff7040 : 0xffffff,
      );
    } else if (this.phase >= 2) {
      // Subtle enraged ember glow pulse
      const glow = 0.14 + Math.sin(time * 8) * 0.07;
      setRigHitFlash(this.rig.materials, this.rig.baseEmissives, this.rig.baseEmissiveIntensities, glow, 0xff2b3a);
    }
    this.syncTransforms();

    const rateScale = (this.phase === 3 ? 0.66 : this.phase === 2 ? 0.78 : 1.0) / this.fireRateMul;

    // --- 4. Attack Pattern A: Spread Cannon Barrage ---
    this.barrageTimer -= dt;
    if (this.barrageTimer <= 0) {
      this.barrageTimer = 2.15 * rateScale;
      const muzzleL = this.getMuzzleWorldPos('l');
      const muzzleR = this.getMuzzleWorldPos('r');
      const half = this.spreadHalf + (this.phase >= 2 ? 1 : 0);
      const baseDir = new THREE.Vector3(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw));
      for (let i = -half; i <= half; i++) {
        const angle = i * 0.15;
        const dir = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        const spawnPos = i < 0 ? muzzleR : i > 0 ? muzzleL : this.getMuzzleWorldPos();
        res.shots.push({
          pos: spawnPos.clone(),
          dir,
          color: this.color,
          speed: 17 + this.level * 1.1,
          damage: 16,
          heavy: i === 0,
        });
      }
      this.barrelRecoil = 0.45;
      particles.muzzle(muzzleL, baseDir, this.color);
      particles.muzzle(muzzleR, baseDir, this.color);
    }

    // --- 5. Attack Pattern B: Mortar Target Warning Circles ---
    this.mortarTimer -= dt;
    if (this.mortarTimer <= 0) {
      this.mortarTimer = 4.8 * rateScale;
      const count = this.mortarCount + (this.phase >= 2 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const scatter = i === 0 ? 1.5 : 5.5;
        const a = rand(0, Math.PI * 2);
        const r = rand(0, scatter);
        const tx = THREE.MathUtils.clamp(playerPos.x + Math.cos(a) * r, -24, 24);
        const tz = THREE.MathUtils.clamp(playerPos.z + Math.sin(a) * r, -24, 24);
        this.spawnMortarWarning(new THREE.Vector3(tx, 0, tz), 2.75, 1.38);
      }
      audio.fire(true);
    }

    // Update active mortar circles
    for (let i = this.mortars.length - 1; i >= 0; i--) {
      const m = this.mortars[i];
      m.timer -= dt;
      const t = 1 - Math.max(0, m.timer / m.duration);
      m.fill.scale.setScalar(Math.max(0.05, t));
      const fMat = m.fill.material as THREE.MeshBasicMaterial;
      fMat.opacity = 0.22 + t * 0.42;
      const rMat = m.ring.material as THREE.MeshBasicMaterial;
      rMat.color.setHex(t > 0.78 && Math.floor(m.timer * 24) % 2 === 0 ? 0xffe45e : 0xff2e44);

      if (m.timer <= 0) {
        particles.explosion(new THREE.Vector3(m.pos.x, 0.4, m.pos.z), 0xff4520, 1.55);
        audio.explosion(false);
        res.mortarImpacts.push({ pos: m.pos.clone(), radius: m.radius, damage: 22 });
        this.disposeMortar(m);
        this.mortars.splice(i, 1);
      }
    }

    // --- 6. Attack Pattern C: Phase 2/3 Radial Shock Ring Barrage ---
    if (this.phase >= 2) {
      this.radialTimer -= dt;
      if (this.radialTimer <= 0) {
        this.radialTimer = (this.phase === 3 ? 3.8 : 5.4);
        const shots = this.phase === 3 ? 14 : 10;
        const center = new THREE.Vector3(p.x, 1.35, p.z);
        for (let i = 0; i < shots; i++) {
          const a = (i / shots) * Math.PI * 2 + time * 0.4;
          res.shots.push({
            pos: center.clone(),
            dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
            color: 0xffd54a,
            speed: 13.5,
            damage: 14,
            heavy: false,
          });
        }
      }
    }

    // --- 7. Attack Pattern D: Phase 2/3 Summon Scout Minions ---
    if (this.phase >= 2) {
      this.summonTimer -= dt;
      if (this.summonTimer <= 0) {
        this.summonTimer = 11.5;
        const count = this.level >= 3 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const side = i % 2 === 0 ? 1 : -1;
          const sx = THREE.MathUtils.clamp(p.x + side * 4.5, -24, 24);
          const sz = THREE.MathUtils.clamp(p.z + 2.5, -24, 24);
          res.summonScouts.push(new THREE.Vector3(sx, 0, sz));
        }
      }
    }

    return res;
  }

  private spawnMortarWarning(pos: THREE.Vector3, radius: number, duration: number) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.18, radius, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff2e44,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.07, pos.z);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius - 0.16, 28),
      new THREE.MeshBasicMaterial({
        color: 0xff4520,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(pos.x, 0.06, pos.z);
    fill.scale.setScalar(0.05);

    this.scene.add(ring, fill);
    this.mortars.push({ pos, radius, timer: duration, duration, ring, fill });
  }

  private disposeMortar(m: MortarTarget) {
    this.scene.remove(m.ring, m.fill);
    m.ring.geometry.dispose();
    (m.ring.material as THREE.Material).dispose();
    m.fill.geometry.dispose();
    (m.fill.material as THREE.Material).dispose();
  }

  private syncTransforms() {
    this.group.rotation.y = this.bodyYaw;
    this.rig.turret.rotation.y = this.aimYaw - this.bodyYaw;
    if (this.rig.barrel) {
      this.rig.barrel.position.z = this.rig.barrelBaseZ - this.barrelRecoil;
    }
  }

  takeDamage(dmg: number, hitPos: THREE.Vector3, particles: Particles): { crit: boolean; dmg: number; killed: boolean } {
    const crit = hitPos.y >= this.headY - 0.55 || Math.random() < 0.14;
    const finalDmg = crit ? Math.round(dmg * 1.5) : dmg;
    this.hp = Math.max(0, this.hp - finalDmg);
    this.hitFlash = 1.0;
    particles.hit(hitPos, crit);
    if (this.hp <= 0 && this.alive) {
      this.alive = false;
      return { crit, dmg: finalDmg, killed: true };
    }
    return { crit, dmg: finalDmg, killed: false };
  }

  centerWorld(): THREE.Vector3 {
    return new THREE.Vector3(this.group.position.x, 1.5, this.group.position.z);
  }

  explode(particles: Particles) {
    const c = this.centerWorld();
    for (let i = 0; i < 8; i++) {
      const off = new THREE.Vector3((Math.random() - 0.5) * 4.5, Math.random() * 2.8, (Math.random() - 0.5) * 4.5);
      window.setTimeout(() => particles.explosion(c.clone().add(off), this.color, 2.0), i * 95);
    }
  }

  dispose(scene: THREE.Scene) {
    for (const m of this.mortars) this.disposeMortar(m);
    this.mortars = [];
    scene.remove(this.group);
    disposeInstance(this.group);
  }
}
