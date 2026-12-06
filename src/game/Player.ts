import * as THREE from 'three';
import { ActivePowerup, CameraMode, PowerupType, UpgradeId, UpgradeOption } from './UIContract';
import { AssetManager, TankRig, setRigHitFlash } from './AssetManager';
import { Obstacle, resolveCircleObstacles } from './levels';
import { Particles } from './Particles';
import { AudioEngine } from './Audio';
import { Input } from './Input';
import { clamp, damp, rotateToward } from './util';

export const PLAYER_RADIUS = 1.1;

const BASE_HP = 100;
const LIVES_MAX = 3;
const BASE_SPEED = 9.6;
const BASE_FIRE_INTERVAL = 0.34;
const BASE_DAMAGE = 26;
const JUMP_CD = 3.0;
const JUMP_VY = 9.5;
const GRAVITY = 25;

export interface LandShock {
  pos: THREE.Vector3;
  radius: number;
  damage: number;
}

export interface PlayerShot {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  damage: number;
  heavy: boolean;
}

export class Player {
  rig: TankRig;
  group: THREE.Group;
  pos = new THREE.Vector3(0, 0, 0);

  bodyYaw = 0;
  aimYaw = 0;
  aimPitch = 0;

  vy = 0;
  y = 0;
  airborne = false;

  hp = BASE_HP;
  hpMax = BASE_HP;
  shield = 0;
  shieldMax = 65;
  lives = LIVES_MAX;
  livesMax = LIVES_MAX;
  dead = false;

  invincible = 0;
  fireCd = 0;
  jumpCd = 0;

  // Upgrades (0..5)
  upgradeLevels: Record<UpgradeId, number> = {
    armor: 0,
    fireRate: 0,
    speed: 0,
    power: 0,
  };

  // Active timed power-ups
  private buffTimers: Partial<Record<PowerupType, { remaining: number; duration: number }>> = {};

  // Visual animation state
  private barrelRecoil = 0;
  private chassisPitch = 0;
  private chassisRoll = 0;
  private hitFlash = 0;
  private dustTimer = 0;
  private prevSpeed = 0;
  private shieldMesh: THREE.Mesh;

  // Camera state (3P <-> 1P smooth blend + shake + recoil kick)
  cameraMode: CameraMode = '3p';
  private camBlend = 0; // 0 = 3P, 1 = 1P
  private camShake = 0;
  private camRecoil = 0;
  private camLookSmooth = new THREE.Vector3(0, 1.5, -3);

  private particles: Particles;
  private audio: AudioEngine;
  private pendingShock: LandShock | null = null;
  private dustTint = 0xd2c4a6;

  constructor(scene: THREE.Scene, assets: AssetManager, particles: Particles, audio: AudioEngine) {
    this.rig = assets.createTankRig('player_tank', 1.15, 1.35);
    this.group = this.rig.root;
    scene.add(this.group);

    // Translucent cartoon energy shield dome
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.65, 22, 16),
      new THREE.MeshStandardMaterial({
        color: 0x4ae6ff,
        emissive: 0x22b8ff,
        emissiveIntensity: 0.75,
        roughness: 0.15,
        metalness: 0.1,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    this.shieldMesh.position.y = 0.92;
    this.shieldMesh.visible = false;
    this.group.add(this.shieldMesh);

    this.particles = particles;
    this.audio = audio;
  }

  setBiomeDustTint(hex: number) {
    this.dustTint = hex;
  }

  get moveSpeed(): number {
    const base = BASE_SPEED + this.upgradeLevels.speed * 1.15;
    return this.hasBuff('speed') ? base * 1.42 : base;
  }

  get fireInterval(): number {
    const base = BASE_FIRE_INTERVAL * Math.pow(0.88, this.upgradeLevels.fireRate);
    return this.hasBuff('rapid') ? base * 0.52 : base;
  }

  get shellDamage(): number {
    return Math.round(BASE_DAMAGE + this.upgradeLevels.power * 8);
  }

  get jumpReady(): boolean {
    return this.jumpCd <= 0 && !this.airborne;
  }

  get jumpCdRatio(): number {
    return clamp(this.jumpCd / JUMP_CD, 0, 1);
  }

  get reloadRatio(): number {
    const interval = this.fireInterval;
    return clamp(1 - this.fireCd / Math.max(0.05, interval), 0, 1);
  }

  hasBuff(type: PowerupType): boolean {
    const b = this.buffTimers[type];
    return !!b && b.remaining > 0;
  }

  getActivePowerups(): ActivePowerup[] {
    const out: ActivePowerup[] = [];
    const keys: PowerupType[] = ['rapid', 'shield', 'speed', 'heal'];
    for (const k of keys) {
      const b = this.buffTimers[k];
      if (b && b.remaining > 0) {
        out.push({ type: k, remaining: b.remaining, duration: b.duration });
      }
    }
    return out;
  }

  getUpgradeOptions(): UpgradeOption[] {
    const lv = this.upgradeLevels;
    const curHp = BASE_HP + lv.armor * 25;
    const nextHp = BASE_HP + Math.min(5, lv.armor + 1) * 25;
    const curRof = Math.round(10 / (BASE_FIRE_INTERVAL * Math.pow(0.88, lv.fireRate))) / 10;
    const nextRof = Math.round(10 / (BASE_FIRE_INTERVAL * Math.pow(0.88, Math.min(5, lv.fireRate + 1)))) / 10;
    const curSpd = Math.round((BASE_SPEED + lv.speed * 1.15) * 10) / 10;
    const nextSpd = Math.round((BASE_SPEED + Math.min(5, lv.speed + 1) * 1.15) * 10) / 10;
    const curDmg = BASE_DAMAGE + lv.power * 8;
    const nextDmg = BASE_DAMAGE + Math.min(5, lv.power + 1) * 8;

    return [
      {
        id: 'armor',
        name: '强化装甲',
        desc: '提升最大生命值并立即修复装甲',
        level: lv.armor,
        maxLevel: 5,
        statText: lv.armor >= 5 ? `${curHp} MAX` : `${curHp} -> ${nextHp}`,
      },
      {
        id: 'fireRate',
        name: '极速装填',
        desc: '大幅缩短主炮装填时间',
        level: lv.fireRate,
        maxLevel: 5,
        statText: lv.fireRate >= 5 ? `${curRof}/s MAX` : `${curRof}/s -> ${nextRof}/s`,
      },
      {
        id: 'speed',
        name: '涡轮履带',
        desc: '提升移动速度与炮塔转向敏捷度',
        level: lv.speed,
        maxLevel: 5,
        statText: lv.speed >= 5 ? `${curSpd} MAX` : `${curSpd} -> ${nextSpd}`,
      },
      {
        id: 'power',
        name: '高爆穿甲弹',
        desc: '大幅强化炮弹伤害与暴击威力',
        level: lv.power,
        maxLevel: 5,
        statText: lv.power >= 5 ? `${curDmg} MAX` : `${curDmg} -> ${nextDmg}`,
      },
    ];
  }

  applyUpgrade(id: UpgradeId): boolean {
    if (this.upgradeLevels[id] >= 5) return false;
    this.upgradeLevels[id] += 1;
    this.hpMax = BASE_HP + this.upgradeLevels.armor * 25;
    if (id === 'armor') {
      this.hp = this.hpMax;
    } else {
      this.hp = Math.min(this.hpMax, this.hp + 25);
    }
    this.audio.upgrade();
    return true;
  }

  resetCampaignUpgrades() {
    this.upgradeLevels = { armor: 0, fireRate: 0, speed: 0, power: 0 };
    this.hpMax = BASE_HP;
  }

  resetForStage(pos: THREE.Vector3, fullReset = false) {
    if (fullReset) {
      this.lives = LIVES_MAX;
    }
    this.hpMax = BASE_HP + this.upgradeLevels.armor * 25;
    this.hp = this.hpMax;
    this.shield = 0;
    this.buffTimers = {};
    this.dead = false;
    this.pos.copy(pos);
    this.vy = 0;
    this.y = 0;
    this.airborne = false;
    this.invincible = 0;
    this.fireCd = 0;
    this.jumpCd = 0;
    this.bodyYaw = Math.PI; // face -Z (toward arena front / incoming enemies!)
    this.aimYaw = Math.PI;
    this.aimPitch = 0;
    this.barrelRecoil = 0;
    this.chassisPitch = 0;
    this.chassisRoll = 0;
    this.hitFlash = 0;
    this.group.visible = true;
    this.shieldMesh.visible = false;
    this.syncTransforms();
  }

  applyPowerup(type: PowerupType) {
    this.audio.pickup();
    if (type === 'heal') {
      const amount = Math.round(this.hpMax * 0.42);
      this.hp = Math.min(this.hpMax, this.hp + amount);
      this.buffTimers.heal = { remaining: 1.5, duration: 1.5 };
    } else if (type === 'rapid') {
      this.buffTimers.rapid = { remaining: 8.5, duration: 8.5 };
    } else if (type === 'shield') {
      this.shieldMax = 70;
      this.shield = this.shieldMax;
      this.buffTimers.shield = { remaining: 10.5, duration: 10.5 };
    } else if (type === 'speed') {
      this.buffTimers.speed = { remaining: 8.5, duration: 8.5 };
    }
  }

  addShake(amount: number) {
    this.camShake = Math.min(1.1, this.camShake + amount);
  }

  setCameraMode(mode: CameraMode) {
    if (this.cameraMode === mode) return;
    this.cameraMode = mode;
    this.aimPitch = 0;
    this.audio.cameraToggle();
  }

  toggleCameraMode(): CameraMode {
    const next: CameraMode = this.cameraMode === '3p' ? '1p' : '3p';
    this.setCameraMode(next);
    return next;
  }

  update(
    dt: number,
    time: number,
    input: Input,
    desiredAimYaw: number,
    obstacles: Obstacle[],
  ) {
    if (this.dead) return;

    // --- 1. Update power-up timers ---
    for (const k of Object.keys(this.buffTimers) as PowerupType[]) {
      const b = this.buffTimers[k];
      if (!b) continue;
      b.remaining -= dt;
      if (b.remaining <= 0) {
        delete this.buffTimers[k];
        if (k === 'shield') this.shield = 0;
      }
    }

    // --- 2. Movement ---
    const mv = input.move;
    const mag = Math.min(1, Math.hypot(mv.x, mv.y));
    let forwardSpeed = 0;

    if (this.cameraMode === '1p') {
      // Intuitive First-Person Tank Controls:
      // W/S (or left-stick Y): drive forward / reverse along current look direction
      // A/D (or left-stick X): steer tank hull & turret smoothly left/right!
      const turnInput = -mv.x; // left = +yaw, right = -yaw
      if (Math.abs(turnInput) > 0.08) {
        const turnDelta = turnInput * 2.15 * dt;
        this.bodyYaw += turnDelta;
        this.aimYaw += turnDelta * 0.72;
      }
      const throttle = -mv.y; // screen up (-y) = forward (+1)
      if (Math.abs(throttle) > 0.08) {
        // Gently align hull toward turret while accelerating forward in 1P
        if (throttle > 0.1) {
          this.bodyYaw = rotateToward(this.bodyYaw, this.aimYaw, 2.2 * dt);
        }
        const spd = this.moveSpeed * (throttle < 0 ? 0.72 : 1.0);
        forwardSpeed = throttle * spd;
        this.pos.x += Math.sin(this.bodyYaw) * forwardSpeed * dt;
        this.pos.z += Math.cos(this.bodyYaw) * forwardSpeed * dt;
      }

      // Apply 1P mouse / touch / right-stick turret look
      const look = input.consumeLookDelta();
      const sens = 0.0042;
      if (Math.abs(look.dx) > 0.01) {
        this.aimYaw -= look.dx * sens;
      }
      if (Math.abs(look.dy) > 0.01) {
        this.aimPitch = clamp(this.aimPitch - look.dy * 0.002, -0.07, 0.14);
      }
      // Mobile right twin-stick horizontal turns turret smoothly in 1P!
      if (input.aimActive && Math.abs(input.aimDir.x) > 0.15) {
        this.aimYaw -= input.aimDir.x * 2.5 * dt;
      }
      // Subtle edge-turn on desktop if cursor pushed near screen border
      if (input.mouseAiming && Math.abs(input.pointerNDC.x) > 0.82) {
        const edge = (Math.abs(input.pointerNDC.x) - 0.82) / 0.18;
        this.aimYaw -= Math.sign(input.pointerNDC.x) * edge * 1.65 * dt;
      }
      if (input.keyTurnYaw !== 0) {
        this.aimYaw += input.keyTurnYaw * 2.2 * dt;
      }
    } else {
      // 3P Tactical World-Space Movement (super snappy!)
      input.consumeLookDelta(); // clear unused deltas
      if (mag > 0.08) {
        const moveYaw = Math.atan2(mv.x, mv.y);
        this.bodyYaw = rotateToward(this.bodyYaw, moveYaw, 10.5 * dt);
        forwardSpeed = this.moveSpeed * mag;
        this.pos.x += Math.sin(this.bodyYaw) * forwardSpeed * dt;
        this.pos.z += Math.cos(this.bodyYaw) * forwardSpeed * dt;
      }
      // Smooth 3P turret tracking toward resolved aim yaw
      const turretSpeed = 14 + this.upgradeLevels.speed * 1.2;
      this.aimYaw = rotateToward(this.aimYaw, desiredAimYaw, turretSpeed * dt);
      this.aimPitch = damp(this.aimPitch, 0, 8, dt);
    }

    // Resolve cover & circular arena boundary collisions cleanly
    resolveCircleObstacles(this.pos, PLAYER_RADIUS, this.y, obstacles);

    // --- 3. Jump / Jet-Boost physics ---
    if (this.airborne) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (Math.random() < 0.85) {
        this.particles.jetFlame(new THREE.Vector3(this.pos.x, this.y + 0.12, this.pos.z));
      }
      if (this.y <= 0) {
        this.y = 0;
        this.airborne = false;
        this.land();
      }
    }

    // --- 4. Timers & Hit Flash ---
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.jumpCd = Math.max(0, this.jumpCd - dt);
    if (this.invincible > 0) {
      this.invincible -= dt;
      const blink = Math.floor(this.invincible * 14) % 2 === 0;
      this.group.visible = this.cameraMode === '1p' ? true : blink;
      if (this.invincible <= 0) this.group.visible = true;
    }
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
      setRigHitFlash(
        this.rig.materials,
        this.rig.baseEmissives,
        this.rig.baseEmissiveIntensities,
        this.hitFlash,
        0xff4444,
      );
    }

    // --- 5. Cartoon chassis pitch, barrel recoil spring, tread dust ---
    const accel = (forwardSpeed - this.prevSpeed) / Math.max(0.01, dt);
    this.prevSpeed = forwardSpeed;
    const targetPitch = clamp(-accel * 0.0032, -0.075, 0.075);
    this.chassisPitch = damp(this.chassisPitch, targetPitch, 10, dt);
    this.chassisRoll = damp(this.chassisRoll, 0, 10, dt);
    this.barrelRecoil = damp(this.barrelRecoil, 0, 14, dt);
    this.camRecoil = damp(this.camRecoil, 0, 12, dt);
    this.camShake = Math.max(0, this.camShake - dt * 2.8);

    // Emit tread dust & scroll tread UVs while moving on the ground
    const prevBodyYaw = this.group.rotation.y;
    const yawRate = (this.bodyYaw - prevBodyYaw) / Math.max(0.01, dt);
    if (this.rig.trackMapL) {
      this.rig.trackMapL.offset.y += (forwardSpeed * 0.42 - yawRate * 0.35) * dt;
    }
    if (this.rig.trackMapR) {
      this.rig.trackMapR.offset.y += (forwardSpeed * 0.42 + yawRate * 0.35) * dt;
    }

    if (!this.airborne && Math.abs(forwardSpeed) > 1.8) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = this.hasBuff('speed') ? 0.055 : 0.095;
        const backX = -Math.sin(this.bodyYaw) * 1.1;
        const backZ = -Math.cos(this.bodyYaw) * 1.1;
        const rightX = Math.cos(this.bodyYaw) * 0.72;
        const rightZ = -Math.sin(this.bodyYaw) * 0.72;
        const tint = this.hasBuff('speed') ? 0x6ce8ff : this.dustTint;
        this.particles.treadDust(new THREE.Vector3(this.pos.x + backX + rightX, 0.1, this.pos.z + backZ + rightZ), tint);
        this.particles.treadDust(new THREE.Vector3(this.pos.x + backX - rightX, 0.1, this.pos.z + backZ - rightZ), tint);
      }
    }

    // Shield visual
    this.shieldMesh.visible = this.shield > 0 && this.cameraMode === '3p';
    if (this.shield > 0) {
      const s = 1 + Math.sin(time * 6) * 0.035;
      this.shieldMesh.scale.setScalar(s);
      this.shieldMesh.rotation.y += dt * 1.2;
    }

    this.syncTransforms();
  }

  private syncTransforms() {
    this.group.position.set(this.pos.x, this.y, this.pos.z);
    this.group.rotation.y = this.bodyYaw;
    this.rig.modelRoot.rotation.x = this.chassisPitch;
    this.rig.modelRoot.rotation.z = this.chassisRoll;
    this.rig.turret.rotation.y = this.aimYaw - this.bodyYaw;
    if (this.rig.barrel) {
      this.rig.barrel.position.z = this.rig.barrelBaseZ - this.barrelRecoil;
      // Pitch barrel cleanly with 1P aimPitch (+X rot pitches +Z barrel down)
      this.rig.barrel.rotation.x = this.cameraMode === '1p' ? -this.aimPitch : 0;
    }
    // Keep contact shadow grounded & faded slightly during jump
    this.rig.contactShadow.position.y = Math.max(0.035 - this.y, -this.y + 0.035);
    const shadowScale = clamp(1 - this.y * 0.08, 0.45, 1.0);
    this.rig.contactShadow.scale.setScalar(shadowScale);
    (this.rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.85 * shadowScale;
  }

  private land() {
    this.pendingShock = { pos: this.pos.clone(), radius: 6.0, damage: 34 + this.upgradeLevels.power * 6 };
    this.particles.ring(new THREE.Vector3(this.pos.x, 0.1, this.pos.z), 0x67d2ff, 5.2);
    this.particles.explosion(new THREE.Vector3(this.pos.x, 0.3, this.pos.z), 0x67d2ff, 1.25);
    this.addShake(0.35);
    this.audio.jump();
  }

  consumeLandShock(): LandShock | null {
    const s = this.pendingShock;
    this.pendingShock = null;
    return s;
  }

  tryJump(): boolean {
    if (!this.jumpReady || this.dead) return false;
    this.airborne = true;
    this.vy = JUMP_VY;
    this.jumpCd = JUMP_CD;
    this.particles.jetFlame(new THREE.Vector3(this.pos.x, 0.15, this.pos.z));
    this.audio.jump();
    return true;
  }

  /** Get exact muzzle world position from the rigged GLB `muzzle` node. */
  getMuzzleWorldPos(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const out = new THREE.Vector3();
    if (this.rig.muzzle) {
      this.rig.muzzle.getWorldPosition(out);
      return out;
    }
    // Fallback offset along aimYaw
    return new THREE.Vector3(
      this.pos.x + Math.sin(this.aimYaw) * 1.65,
      this.y + 1.12,
      this.pos.z + Math.cos(this.aimYaw) * 1.65,
    );
  }

  tryFire(): PlayerShot | null {
    if (this.fireCd > 0 || this.dead) return null;
    this.fireCd = this.fireInterval;

    const pos = this.getMuzzleWorldPos();
    const dir = new THREE.Vector3(
      Math.sin(this.aimYaw) * Math.cos(this.aimPitch),
      this.cameraMode === '1p' ? Math.sin(this.aimPitch) * 0.5 : 0,
      Math.cos(this.aimYaw) * Math.cos(this.aimPitch),
    ).normalize();

    // Punchy cartoon barrel kickback + chassis rock + camera recoil
    this.barrelRecoil = 0.34;
    this.camRecoil = 0.22;
    const relAim = this.aimYaw - this.bodyYaw;
    this.chassisPitch -= Math.cos(relAim) * 0.085;
    this.chassisRoll += Math.sin(relAim) * 0.055;
    this.addShake(this.cameraMode === '1p' ? 0.14 : 0.12);

    const heavy = this.upgradeLevels.power >= 3 || this.hasBuff('rapid');
    this.particles.muzzle(pos, dir, this.hasBuff('rapid') ? 0xffe45e : 0xffc840, this.cameraMode === '1p' ? 0.65 : 1.0);
    this.audio.fire(heavy);

    return { pos, dir, damage: this.shellDamage, heavy };
  }

  takeDamage(dmg: number): '' | 'shield' | 'hit' | 'life' | 'dead' {
    if (this.invincible > 0 || this.dead) return '';

    // Shield absorbs incoming damage first!
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield = Math.max(0, this.shield - absorbed);
      const overflow = dmg - absorbed;
      this.audio.shieldHit();
      this.particles.ring(new THREE.Vector3(this.pos.x, this.y + 0.8, this.pos.z), 0x4ae6ff, 2.1);
      if (this.shield <= 0) {
        delete this.buffTimers.shield;
      }
      if (overflow <= 0) return 'shield';
      dmg = overflow;
    }

    this.hp -= dmg;
    this.hitFlash = 1.0;
    this.addShake(0.32);
    this.audio.hurt();

    if (this.hp <= 0) {
      this.lives -= 1;
      if (this.lives <= 0) {
        this.lives = 0;
        this.hp = 0;
        this.dead = true;
        this.audio.gameOver();
        this.particles.explosion(new THREE.Vector3(this.pos.x, 0.9, this.pos.z), 0xff4c2e, 1.8);
        return 'dead';
      }
      this.hp = this.hpMax;
      this.invincible = 3.0;
      this.particles.explosion(new THREE.Vector3(this.pos.x, 0.9, this.pos.z), 0xff5252, 1.5);
      return 'life';
    }
    return 'hit';
  }

  worldPos(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.y + 0.85, this.pos.z);
  }

  /**
   * Smoothly drives the camera in either 3P Tactical Diorama mode or 1P Commander/Gunner mode,
   * plus menu orbital showcase mode!
   */
  updateCamera(camera: THREE.PerspectiveCamera, dt: number, time: number, menuShowcase = false) {
    if (menuShowcase) {
      // Vibrant hero 3/4 showcase facing the stylized cartoon tank's front armor, star badge & turret!
      this.bodyYaw = 0.22;
      this.aimYaw = 0.22 + Math.sin(time * 0.7) * 0.48;
      this.syncTransforms();
      const angle = 0.42 + Math.sin(time * 0.28) * 0.55;
      const dist = 9.4;
      const targetPos = new THREE.Vector3(Math.sin(angle) * dist, 4.9 + Math.sin(time * 0.45) * 0.35, Math.cos(angle) * dist);
      camera.position.lerp(targetPos, 1 - Math.exp(-3.5 * dt));
      camera.fov = damp(camera.fov, 46, 5, dt);
      camera.updateProjectionMatrix();
      camera.lookAt(0, 1.05, 0);
      return;
    }

    // Smooth snappy blend between 3P (0) and 1P (1)
    const targetBlend = this.cameraMode === '1p' ? 1 : 0;
    this.camBlend = damp(this.camBlend, targetBlend, 15, dt);

    const targetFov = THREE.MathUtils.lerp(50, 66, this.camBlend);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = damp(camera.fov, targetFov, 10, dt);
      camera.updateProjectionMatrix();
    }

    // --- 3P Camera target ---
    const aimAheadX = Math.sin(this.aimYaw) * 2.1;
    const aimAheadZ = Math.cos(this.aimYaw) * 2.1;
    const pos3P = new THREE.Vector3(
      this.pos.x + aimAheadX * 0.35,
      14.4 + this.y * 0.35,
      this.pos.z + 12.2 + aimAheadZ * 0.35,
    );
    const look3P = new THREE.Vector3(
      this.pos.x + aimAheadX * 0.65,
      1.1 + this.y * 0.2,
      this.pos.z - 1.2 + aimAheadZ * 0.65,
    );

    // --- 1P Commander / Gunner Camera mounted cleanly above turret looking down the stylized cannon barrel! ---
    const fwdX = Math.sin(this.aimYaw);
    const fwdZ = Math.cos(this.aimYaw);
    const recoilBack = this.camRecoil * 0.32;
    // Mount cleanly above the front turret mantlet so the blue cannon barrel & muzzle frame cleanly below the reticle at all pitch angles
    const pos1P = new THREE.Vector3(
      this.pos.x + fwdX * (0.46 - recoilBack),
      this.y + 1.76 + this.camRecoil * 0.04,
      this.pos.z + fwdZ * (0.46 - recoilBack),
    );
    const lookPitch = -0.025 + this.aimPitch + this.camRecoil * 0.05;
    const look1P = new THREE.Vector3(
      pos1P.x + fwdX * 18,
      pos1P.y + Math.sin(lookPitch) * 18,
      pos1P.z + fwdZ * 18,
    );

    // Blend position & look target
    const desiredPos = pos3P.lerp(pos1P, this.camBlend);
    const desiredLook = look3P.lerp(look1P, this.camBlend);

    // Tight tracking in 1P (no motion lag!), silky damping in 3P
    const posLambda = THREE.MathUtils.lerp(7.5, 28, this.camBlend);
    const lookLambda = THREE.MathUtils.lerp(9.5, 32, this.camBlend);

    camera.position.x = damp(camera.position.x, desiredPos.x, posLambda, dt);
    camera.position.y = damp(camera.position.y, desiredPos.y, posLambda, dt);
    camera.position.z = damp(camera.position.z, desiredPos.z, posLambda, dt);

    this.camLookSmooth.x = damp(this.camLookSmooth.x, desiredLook.x, lookLambda, dt);
    this.camLookSmooth.y = damp(this.camLookSmooth.y, desiredLook.y, lookLambda, dt);
    this.camLookSmooth.z = damp(this.camLookSmooth.z, desiredLook.z, lookLambda, dt);

    // Subtle punchy screen shake
    if (this.camShake > 0.01) {
      const mag = this.camShake * (this.cameraMode === '1p' ? 0.16 : 0.34);
      camera.position.x += (Math.random() - 0.5) * mag;
      camera.position.y += (Math.random() - 0.5) * mag;
      camera.position.z += (Math.random() - 0.5) * mag;
    }

    camera.lookAt(this.camLookSmooth);
  }
}
