import * as THREE from 'three';
import {
  BiomeId,
  CameraMode,
  HUDState,
  MiniDot,
  ScreenState,
  StageMeta,
  StageResult,
  ToastTone,
  UICallbacks,
  UpgradeId,
} from './UIContract';
import {
  CalloutContext,
  GrokTacticalRadio,
  TacticalEvent,
  WaveMutator,
  bossEncounterWave,
  getWaveMutator,
} from './GrokTactics';
import { AssetManager } from './AssetManager';
import { Player, PLAYER_RADIUS } from './Player';
import { Enemy, EnemyArchetype } from './Enemy';
import { Boss } from './Boss';
import { BulletManager } from './Bullet';
import { PickupManager, PICKUP_COLORS, PICKUP_LABELS } from './Pickups';
import { Particles } from './Particles';
import { FloatingTextManager } from './HealthBar';
import { AudioEngine } from './Audio';
import { Input } from './Input';
import { HUD } from './HUD';
import {
  ARENA_RADIUS,
  Environment,
  LEVELS,
  Obstacle,
  PLAY_BOUNDS,
  buildEnvironment,
  checkBulletObstacleHit,
  raycastObstaclesXZ,
} from './levels';
import { angleDelta, rand } from './util';

const STORAGE_KEY = 'tank_battle_3d_v2_progress';
const GROK_API_STORAGE_KEY = 'tank3d_xai_api_key';
const COMBO_WINDOW = 5.0;

const BIOME_DUST_TINT: Record<BiomeId, number> = {
  meadow: 0xc9bc98,
  desert: 0xe6c387,
  snow: 0xeaf6ff,
  volcano: 0x6e5f66,
};

interface SavedProgress {
  stars: number[];
  coins: number;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private raycaster = new THREE.Raycaster();

  readonly assets = new AssetManager();
  private audio = new AudioEngine();
  private radio = new GrokTacticalRadio();
  private currentMutator: WaveMutator = getWaveMutator(0, 1);
  private grokApiEnabled = false;
  private particles: Particles;
  private floaters: FloatingTextManager;
  private bullets: BulletManager;
  private pickups: PickupManager;
  private player!: Player;
  private hud: HUD;
  private input: Input;

  private screen: ScreenState = 'menu';
  private levelIndex = 0;
  private previewIndex = 0;
  private waveIndex = 0;
  private enemies: Enemy[] = [];
  private boss: Boss | null = null;
  private env: Environment | null = null;

  private score = 0;
  private coins = 0;
  private stageCoinsEarned = 0;
  private stageKills = 0;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private stageStars: number[] = LEVELS.map(() => 0);
  private stageResult: StageResult | undefined = undefined;
  private pickedUpgrade: UpgradeId | null = null;

  private introTimer = 0;
  private hitStopTimer = 0;
  private spawnsPending = false;
  private pendingTimeouts: number[] = [];
  private aimLocked = false;
  private ready = false;

  // QA / dev URL aids (?stage=N or ?level=N, ?boss=1, ?cam=1p)
  private skipWaves = false;
  private initialCam: CameraMode = '3p';

  constructor(root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    root.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.14, 240);
    this.camera.position.set(0, 14, 14);
    this.camera.lookAt(0, 0, 0);

    this.particles = new Particles(this.scene);
    this.floaters = new FloatingTextManager(this.scene);
    this.bullets = new BulletManager(this.scene, this.assets);
    this.pickups = new PickupManager(this.scene, this.assets);

    this.loadProgress();
    this.grokApiEnabled = this.readHasGrokApiKey();

    const callbacks: UICallbacks = {
      onStartStage: (idx) => this.startStage(idx),
      onPreviewStage: (idx) => this.previewStage(idx),
      onToggleCamera: () => this.toggleCamera(),
      onToggleMute: () => this.toggleMute(),
      onTogglePause: () => this.togglePause(),
      onSelectUpgrade: (id) => this.selectUpgrade(id),
      onContinueNext: () => this.continueAfterUpgrade(),
      onRetryStage: () => this.retryStage(),
      onBackToMenu: () => this.returnToMenu(),
      onSetGrokApiKey: (key) => this.setGrokApiKey(key),
    };

    this.hud = new HUD(root, callbacks);
    this.input = new Input(this.hud.controls);

    window.addEventListener('resize', () => this.onResize());

    const params = new URLSearchParams(location.search);
    const lvParam = params.get('stage') ?? params.get('level') ?? '';
    const lv = parseInt(lvParam, 10);
    if (!Number.isNaN(lv) && lv >= 0 && lv < LEVELS.length) {
      this.previewIndex = lv;
      this.levelIndex = lv;
    }
    this.skipWaves = params.get('boss') === '1';
    if (params.get('cam') === '1p') this.initialCam = '1p';
  }

  /** Preload all stylized GLB models and biome textures before launching the live 3D showcase. */
  async init(onProgress?: (ratio: number) => void): Promise<void> {
    await this.assets.preloadAll(onProgress);

    this.player = new Player(this.scene, this.assets, this.particles, this.audio);
    this.player.setCameraMode(this.initialCam);

    // Mount live 3D diorama arena behind the main menu
    this.mountEnvironment(this.previewIndex);
    this.player.resetForStage(new THREE.Vector3(0, 0, 0), true);

    this.screen = 'menu';
    this.ready = true;
    this.syncHUD();
    this.clock.start();
    this.loop();
  }

  // ------------------------------------------------------------------ Persistence
  private loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      if (Array.isArray(parsed.stars)) {
        for (let i = 0; i < Math.min(this.stageStars.length, parsed.stars.length); i++) {
          this.stageStars[i] = Math.max(0, Math.min(3, Number(parsed.stars[i]) || 0));
        }
      }
      if (typeof parsed.coins === 'number' && Number.isFinite(parsed.coins)) {
        this.coins = Math.max(0, Math.floor(parsed.coins));
      }
    } catch {
      // ignore storage unavailability
    }
  }

  private saveProgress() {
    try {
      const data: SavedProgress = { stars: this.stageStars, coins: this.coins };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
  }

  private readHasGrokApiKey(): boolean {
    try {
      const v = localStorage.getItem(GROK_API_STORAGE_KEY);
      return !!v && v.trim().length > 0;
    } catch {
      return false;
    }
  }

  private setGrokApiKey(key: string) {
    const trimmed = key.trim();
    try {
      if (trimmed.length > 0) {
        localStorage.setItem(GROK_API_STORAGE_KEY, trimmed);
        this.grokApiEnabled = true;
      } else {
        localStorage.removeItem(GROK_API_STORAGE_KEY);
        this.grokApiEnabled = false;
      }
    } catch {
      this.grokApiEnabled = false;
    }
    this.syncHUD();
  }

  private emitRadio(event: TacticalEvent, tone: ToastTone = 'info', extra?: Partial<CalloutContext>) {
    const ctx: CalloutContext = {
      stageIndex: this.levelIndex,
      wave: this.waveIndex + 1,
      biome: LEVELS[this.levelIndex]?.biome,
      mutator: this.currentMutator,
      combo: this.combo,
      ...extra,
    };
    void this.radio.getCallout(event, ctx).then((line) => {
      if (!line) return;
      if (event !== 'victory' && this.screen === 'menu') return;
      this.hud.toast(line, tone);
    });
  }

  // ------------------------------------------------------------------ UI Actions
  private previewStage(stageIndex: number) {
    if (!this.ready || this.screen !== 'menu') return;
    const clamped = Math.max(0, Math.min(LEVELS.length - 1, stageIndex));
    if (clamped === this.previewIndex && this.env) return;
    this.previewIndex = clamped;
    this.levelIndex = clamped;
    this.currentMutator = getWaveMutator(clamped, 1);
    this.mountEnvironment(clamped);
    this.player.resetForStage(new THREE.Vector3(0, 0, 0), true);
    this.syncHUD();
  }

  private startStage(stageIndex: number) {
    if (!this.ready) return;
    this.audio.resume();
    const idx = Math.max(0, Math.min(LEVELS.length - 1, stageIndex));
    this.score = 0;
    this.player.resetCampaignUpgrades();
    this.loadStage(idx, true);
  }

  private retryStage() {
    if (!this.ready) return;
    this.audio.resume();
    this.loadStage(this.levelIndex, true);
  }

  private returnToMenu() {
    if (!this.ready) return;
    this.clearScheduled();
    this.clearEntities();
    this.input.resetTransient();
    this.screen = 'menu';
    this.previewIndex = this.levelIndex;
    this.mountEnvironment(this.previewIndex);
    this.player.resetForStage(new THREE.Vector3(0, 0, 0), true);
    this.syncHUD();
  }

  private toggleCamera() {
    if (!this.ready) return;
    this.audio.resume();
    const mode = this.player.toggleCameraMode();
    if (mode === '1p') {
      this.emitRadio('firstPersonOn', 'info');
    } else {
      this.hud.toast('第三人称战术视角 (3P)', 'info');
    }
    this.syncHUD();
  }

  private toggleMute() {
    this.audio.enabled = !this.audio.enabled;
    if (this.audio.enabled) this.audio.resume();
    this.syncHUD();
  }

  private togglePause() {
    if (!this.ready) return;
    if (this.screen === 'playing') {
      this.screen = 'paused';
      this.input.resetTransient();
      this.syncHUD();
    } else if (this.screen === 'paused') {
      this.screen = 'playing';
      this.clock.getDelta(); // avoid large dt spike after pause
      this.syncHUD();
    }
  }

  private selectUpgrade(id: UpgradeId) {
    if (this.screen !== 'upgrade' || this.pickedUpgrade !== null) return;
    this.audio.resume();
    if (this.player.applyUpgrade(id)) {
      this.pickedUpgrade = id;
      this.hud.toast('战车强化完成!', 'combo');
      this.syncHUD();
    }
  }

  private continueAfterUpgrade() {
    if (!this.ready) return;
    this.audio.resume();
    if (this.levelIndex + 1 >= LEVELS.length) {
      this.screen = 'victory';
      this.syncHUD();
    } else {
      this.loadStage(this.levelIndex + 1, false);
    }
  }

  // ------------------------------------------------------------------ Stage Flow
  private mountEnvironment(index: number) {
    if (this.env) this.env.dispose();
    const cfg = LEVELS[index];
    this.env = buildEnvironment(this.scene, cfg, this.assets);
    if (this.player) {
      this.player.setBiomeDustTint(BIOME_DUST_TINT[cfg.biome]);
    }
  }

  private loadStage(index: number, fullPlayerReset: boolean) {
    this.clearScheduled();
    this.clearEntities();
    this.input.resetTransient();

    this.levelIndex = index;
    this.previewIndex = index;
    const cfg = LEVELS[index];
    this.mountEnvironment(index);
    this.player.resetForStage(new THREE.Vector3(0, 0, 2.5), fullPlayerReset);

    this.waveIndex = 0;
    this.currentMutator = getWaveMutator(index, 1);
    this.boss = null;
    this.spawnsPending = false;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.stageKills = 0;
    this.stageCoinsEarned = 0;
    this.stageResult = undefined;
    this.pickedUpgrade = null;

    this.screen = 'intro';
    this.introTimer = 1.35;
    this.emitRadio('stageStart', 'info', { stageIndex: index, wave: 1, biome: cfg.biome, mutator: this.currentMutator });
    this.audio.levelUp();
    this.syncHUD();
  }

  private startWaves() {
    this.screen = 'playing';
    this.waveIndex = 0;
    if (this.skipWaves) {
      this.spawnBoss();
      return;
    }
    this.spawnWave();
  }

  private spawnWave() {
    const cfg = LEVELS[this.levelIndex];
    const def = cfg.waves[this.waveIndex];
    this.currentMutator = getWaveMutator(this.levelIndex, this.waveIndex + 1);
    this.spawnsPending = false;
    this.emitRadio('waveMutator', 'warn', {
      stageIndex: this.levelIndex,
      wave: this.waveIndex + 1,
      mutator: this.currentMutator,
    });

    for (let i = 0; i < def.scouts; i++) this.spawnEnemy('scout', cfg.hpScale);
    for (let i = 0; i < def.heavies; i++) this.spawnEnemy('heavy', cfg.hpScale);
    for (let i = 0; i < def.snipers; i++) this.spawnEnemy('sniper', cfg.hpScale);
    this.syncHUD();
  }

  private findSafeSpawnPos(minDistFromPlayer = 13): THREE.Vector3 {
    const obstacles = this.env?.obstacles ?? [];
    for (let attempt = 0; attempt < 24; attempt++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(PLAY_BOUNDS * 0.52, PLAY_BOUNDS - 2.2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const dPlayer = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
      if (dPlayer < minDistFromPlayer) continue;
      let blocked = false;
      for (const obs of obstacles) {
        if (!obs.alive) continue;
        if (Math.abs(x - obs.x) < obs.halfX + 1.6 && Math.abs(z - obs.z) < obs.halfZ + 1.6) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3(rand(-14, 14), 0, -PLAY_BOUNDS * 0.72);
  }

  private spawnEnemy(kind: EnemyArchetype, hpScale: number, posOverride?: THREE.Vector3) {
    const e = new Enemy(
      this.scene,
      this.assets,
      kind,
      hpScale * this.currentMutator.enemyHpMul,
      this.currentMutator.enemySpeedMul,
      this.currentMutator.enemyFireRateMul,
    );
    const pos = posOverride ?? this.findSafeSpawnPos(12);
    e.spawnAt(pos);
    this.particles.ring(new THREE.Vector3(pos.x, 0.1, pos.z), 0xff8030, 2.2);
    this.enemies.push(e);
  }

  private spawnBoss() {
    const cfg = LEVELS[this.levelIndex];
    this.currentMutator = getWaveMutator(this.levelIndex, bossEncounterWave(cfg.waves.length));
    this.spawnsPending = false;
    this.boss = new Boss(this.scene, this.assets, cfg.bossLevel, cfg.bossName, {
      enemySpeedMul: this.currentMutator.enemySpeedMul,
      enemyFireRateMul: this.currentMutator.enemyFireRateMul,
      bossEnrageThreshold: this.currentMutator.bossEnrageThreshold,
    });
    const bossPos = new THREE.Vector3(0, 0, -PLAY_BOUNDS * 0.66);
    this.boss.spawnAt(bossPos);
    this.particles.ring(new THREE.Vector3(bossPos.x, 0.15, bossPos.z), 0xff2e44, 6.0);
    this.player.addShake(0.45);
    this.hud.toast(`⚠ BOSS ${cfg.bossName} 登场!`, 'boss');
    this.audio.bossWarn();
    this.syncHUD();
  }

  private stageCleared() {
    const isFinal = this.levelIndex + 1 >= LEVELS.length;
    const stars =
      this.player.lives >= 3 && this.player.hp >= this.player.hpMax * 0.5
        ? 3
        : this.player.lives >= 2
          ? 2
          : 1;
    const bonusCoins = 60 + this.levelIndex * 30 + stars * 25;
    this.coins += bonusCoins;
    this.stageCoinsEarned += bonusCoins;
    this.score += stars * 500;
    this.stageStars[this.levelIndex] = Math.max(this.stageStars[this.levelIndex], stars);
    this.saveProgress();

    this.stageResult = {
      stars,
      score: this.score,
      coinsEarned: this.stageCoinsEarned,
      kills: this.stageKills,
      maxCombo: this.maxCombo,
      isFinal,
    };

    this.input.resetTransient();
    this.audio.levelUp();
    this.screen = isFinal ? 'victory' : 'upgrade';
    this.pickedUpgrade = null;
    if (isFinal) {
      this.emitRadio('victory', 'combo');
    }
    this.syncHUD();
  }

  private triggerGameOver() {
    this.screen = 'gameover';
    this.input.resetTransient();
    this.stageResult = {
      stars: 0,
      score: this.score,
      coinsEarned: this.stageCoinsEarned,
      kills: this.stageKills,
      maxCombo: this.maxCombo,
      isFinal: false,
    };
    this.saveProgress();
    this.syncHUD();
  }

  private schedule(fn: () => void, delayMs: number) {
    const id = window.setTimeout(() => {
      const idx = this.pendingTimeouts.indexOf(id);
      if (idx >= 0) this.pendingTimeouts.splice(idx, 1);
      fn();
    }, delayMs);
    this.pendingTimeouts.push(id);
  }

  private clearScheduled() {
    for (const id of this.pendingTimeouts) window.clearTimeout(id);
    this.pendingTimeouts = [];
  }

  private clearEntities() {
    for (const e of this.enemies) e.dispose(this.scene);
    this.enemies = [];
    if (this.boss) {
      this.boss.dispose(this.scene);
      this.boss = null;
    }
    this.bullets.clear();
    this.pickups.clear();
  }

  // ------------------------------------------------------------------ Main Loop
  private loop = () => {
    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;
    this.update(rawDt, time);
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  };

  private update(rawDt: number, time: number) {
    // Global hotkeys work seamlessly across states
    if (this.input.consumeMuteToggle()) this.toggleMute();
    if (this.input.consumePauseToggle()) {
      if (this.screen === 'playing' || this.screen === 'paused') this.togglePause();
    }
    if (this.input.consumeCameraToggle()) {
      if (this.screen === 'playing' || this.screen === 'intro') this.toggleCamera();
    }

    if (this.screen === 'paused') return;

    // Tactile hit-stop slows simulation briefly for punchy impact feel
    let dt = rawDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      dt = rawDt * 0.14;
    }

    this.particles.update(dt);
    this.floaters.update(dt);
    this.env?.update(dt, time);

    if (this.screen === 'menu') {
      this.player.updateCamera(this.camera, rawDt, time, true);
      return;
    }

    if (this.screen === 'intro') {
      this.introTimer -= rawDt;
      this.player.updateCamera(this.camera, rawDt, time, false);
      if (this.introTimer <= 0) this.startWaves();
      this.syncHUD();
      return;
    }

    if (this.screen !== 'playing') {
      this.player.updateCamera(this.camera, rawDt, time, false);
      return;
    }

    const obstacles = this.env?.obstacles ?? [];

    // Combo decay
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
        this.comboTimer = 0;
      }
    }

    // ---- 1. Aim resolution & 1P target lock ----
    const desiredAimYaw = this.resolveAim(obstacles);
    this.aimLocked = this.checkAimLock(obstacles);

    // ---- 2. Player update ----
    this.player.update(dt, time, this.input, desiredAimYaw, obstacles);
    this.player.updateCamera(this.camera, rawDt, time, false);

    if (this.input.fireHeld) {
      const shot = this.player.tryFire();
      if (shot) {
        // Subtle 1P aim magnetism toward nearby target in narrow 4.5° cone
        const dir = this.applySubtle1PAssist(shot.pos, shot.dir, obstacles);
        this.bullets.spawn({
          pos: shot.pos,
          dir,
          speed: 42,
          damage: shot.damage,
          fromPlayer: true,
          heavy: shot.heavy,
          color: this.player.hasBuff('rapid') ? 0xffe45e : 0xffc838,
          bounces: 1,
        });
      }
    }
    if (this.input.consumeJump()) this.player.tryJump();

    const shock = this.player.consumeLandShock();
    if (shock) this.applyAoEBlast(shock.pos, shock.radius, shock.damage, false);

    // ---- 3. Pickups ----
    const collected = this.pickups.update(dt, time, this.player.pos);
    for (const type of collected) {
      this.player.applyPowerup(type);
      this.particles.pickupBurst(this.player.pos, PICKUP_COLORS[type]);
      this.floaters.spawn(
        new THREE.Vector3(this.player.pos.x, 2.2, this.player.pos.z),
        PICKUP_LABELS[type],
        true,
        '#7cff8a',
      );
      this.hud.toast(PICKUP_LABELS[type], 'combo');
    }

    // ---- 4. Enemies ----
    const playerPos = this.player.worldPos();
    for (const e of this.enemies) {
      const intent = e.update(dt, playerPos, obstacles, this.particles, this.audio);
      if (intent) {
        this.bullets.spawn({
          pos: intent.pos,
          dir: intent.dir,
          speed: intent.speed,
          damage: intent.damage,
          fromPlayer: false,
          heavy: intent.heavy,
          color: intent.color,
          bounces: 0,
        });
        if (intent.sniper) this.audio.sniperShot();
        else if (intent.heavy) this.audio.fire(true);
        else this.audio.enemyShot();
      }
      e.faceBar(this.camera);

      // Tank-to-tank separation & ramming damage
      const dx = e.group.position.x - this.player.pos.x;
      const dz = e.group.position.z - this.player.pos.z;
      const dist = Math.hypot(dx, dz);
      const minDist = e.radius + PLAYER_RADIUS;
      if (dist < minDist && this.player.y < 1.1) {
        if (dist > 0.01) {
          const push = (minDist - dist) * 0.5;
          e.group.position.x += (dx / dist) * push;
          e.group.position.z += (dz / dist) * push;
          this.player.pos.x -= (dx / dist) * push;
          this.player.pos.z -= (dz / dist) * push;
        }
        if (e.meleeCd <= 0) {
          e.meleeCd = 1.05;
          this.damagePlayer(e.kind === 'heavy' ? 14 : 8);
        }
      }
    }

    // ---- 5. Boss ----
    if (this.boss && this.boss.alive) {
      const bRes = this.boss.update(dt, time, playerPos, obstacles, this.particles, this.audio);
      for (const shot of bRes.shots) {
        this.bullets.spawn({
          pos: shot.pos,
          dir: shot.dir,
          speed: shot.speed,
          damage: shot.damage,
          fromPlayer: false,
          heavy: shot.heavy,
          color: shot.color,
          bounces: 0,
        });
      }
      if (bRes.shots.length > 0) this.audio.enemyShot();

      for (const imp of bRes.mortarImpacts) {
        this.player.addShake(0.28);
        const dPlayer = Math.hypot(this.player.pos.x - imp.pos.x, this.player.pos.z - imp.pos.z);
        if (dPlayer <= imp.radius + PLAYER_RADIUS * 0.6 && this.player.y < 1.4) {
          this.damagePlayer(imp.damage);
        }
        // Mortars can also smash crates & trigger explosive barrels!
        this.damageNearbyObstacles(imp.pos, imp.radius, 40);
      }

      if (bRes.enteredPhase2) {
        this.emitRadio('bossPhase2', 'boss');
        this.player.addShake(0.5);
      }

      if (bRes.summonScouts.length > 0 && this.enemies.length < 4) {
        const cfg = LEVELS[this.levelIndex];
        for (const sp of bRes.summonScouts) {
          this.spawnEnemy('scout', cfg.hpScale * 0.8, sp);
        }
        this.hud.toast('BOSS 召唤了侦察小队!', 'warn');
      }
    }

    // ---- 6. Bullets & Collisions ----
    this.bullets.update(dt, ARENA_RADIUS + 18, (pos, color, heavy) => {
      this.particles.shellTrail(pos, color, heavy);
    });
    this.handleCollisions(obstacles);

    // ---- 7. Wave / Boss progression ----
    this.checkProgression();

    // ---- 8. Sync HUD & Minimap ----
    this.syncHUD();
    this.updateMinimap();
  }

  // ------------------------------------------------------------------ Aim & Combat
  private resolveAim(obstacles: Obstacle[]): number {
    if (this.player.cameraMode === '1p') return this.player.aimYaw;

    const aim = this.input.aimDir;
    if (this.input.aimActive && (Math.abs(aim.x) > 0.05 || Math.abs(aim.y) > 0.05)) {
      return Math.atan2(aim.x, aim.y);
    }

    if (this.input.mouseAiming) {
      this.raycaster.setFromCamera(this.input.pointerNDC, this.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
        return Math.atan2(hit.x - this.player.pos.x, hit.z - this.player.pos.z);
      }
    }

    // Smart mobile / keyboard auto-aim toward nearest visible enemy
    const target = this.nearestTarget(obstacles);
    if (target) {
      return Math.atan2(target.x - this.player.pos.x, target.z - this.player.pos.z);
    }
    return this.player.aimYaw;
  }

  private nearestTarget(obstacles: Obstacle[]): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null;
    let bestScore = Infinity;
    const px = this.player.pos.x;
    const pz = this.player.pos.z;

    const evaluate = (tx: number, tz: number, bias = 1) => {
      const dx = tx - px;
      const dz = tz - pz;
      const dist = Math.hypot(dx, dz) || 0.01;
      const los = raycastObstaclesXZ(px, pz, dx / dist, dz / dist, dist, obstacles);
      const occludedPenalty = los < dist - 1.2 ? 1.85 : 1.0;
      const s = dist * occludedPenalty * bias;
      if (s < bestScore) {
        bestScore = s;
        best = new THREE.Vector3(tx, 0, tz);
      }
    };

    for (const e of this.enemies) {
      if (e.alive) evaluate(e.group.position.x, e.group.position.z, 1.0);
    }
    if (this.boss && this.boss.alive) {
      evaluate(this.boss.group.position.x, this.boss.group.position.z, 0.92);
    }
    return best;
  }

  private checkAimLock(obstacles: Obstacle[]): boolean {
    if (this.player.cameraMode !== '1p') return false;
    const px = this.player.pos.x;
    const pz = this.player.pos.z;
    const aim = this.player.aimYaw;

    const checkPoint = (tx: number, tz: number, r: number): boolean => {
      const dx = tx - px;
      const dz = tz - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > 34 || dist < 1.2) return false;
      const yawTo = Math.atan2(dx, dz);
      const tol = Math.atan2(r + 0.45, dist);
      if (Math.abs(angleDelta(aim, yawTo)) > Math.max(0.065, tol)) return false;
      const los = raycastObstaclesXZ(px, pz, dx / dist, dz / dist, dist, obstacles);
      return los >= dist - r - 0.8;
    };

    for (const e of this.enemies) {
      if (e.alive && checkPoint(e.group.position.x, e.group.position.z, e.radius)) return true;
    }
    if (this.boss && this.boss.alive && checkPoint(this.boss.group.position.x, this.boss.group.position.z, this.boss.radius)) {
      return true;
    }
    for (const obs of obstacles) {
      if (obs.alive && obs.explosive && checkPoint(obs.x, obs.z, 0.7)) return true;
    }
    return false;
  }

  private applySubtle1PAssist(muzzle: THREE.Vector3, dir: THREE.Vector3, obstacles: Obstacle[]): THREE.Vector3 {
    if (this.player.cameraMode !== '1p') return dir;
    const aimYaw = Math.atan2(dir.x, dir.z);
    let bestDir = dir;
    let bestAng = 0.085; // ~4.8 degrees gentle magnetism

    const tryTarget = (tx: number, ty: number, tz: number) => {
      const dx = tx - muzzle.x;
      const dz = tz - muzzle.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2 || dist > 34) return;
      const yaw = Math.atan2(dx, dz);
      const diff = Math.abs(angleDelta(aimYaw, yaw));
      if (diff < bestAng) {
        const los = raycastObstaclesXZ(muzzle.x, muzzle.z, dx / dist, dz / dist, dist, obstacles);
        if (los >= dist - 1.5) {
          bestAng = diff;
          bestDir = new THREE.Vector3(tx - muzzle.x, ty - muzzle.y, tz - muzzle.z).normalize();
        }
      }
    };

    for (const e of this.enemies) {
      if (e.alive) tryTarget(e.group.position.x, 0.95, e.group.position.z);
    }
    if (this.boss && this.boss.alive) {
      tryTarget(this.boss.group.position.x, 1.45, this.boss.group.position.z);
    }
    for (const obs of obstacles) {
      if (obs.alive && obs.explosive) tryTarget(obs.x, 0.75, obs.z);
    }
    return bestDir;
  }

  private handleCollisions(obstacles: Obstacle[]) {
    for (const b of this.bullets.list) {
      if (!b.alive) continue;
      const bp = b.group.position;

      // 1. Check battlefield obstacles (cover, destructibles, explosive barrels, steel ricochet!)
      const obsHit = checkBulletObstacleHit(bp, b.radius, obstacles);
      if (obsHit) {
        const { obs, normalX, normalZ } = obsHit;
        if (obs.destructible) {
          this.bullets.kill(b);
          this.hitObstacle(obs, b.damage, b.fromPlayer);
        } else if (obs.ricochet && b.bouncesLeft > 0) {
          this.bullets.reflect(b, normalX, normalZ);
          this.particles.hit(bp.clone(), false, 0x8ef2ff);
          this.audio.ricochet();
        } else {
          this.bullets.kill(b);
          this.particles.hit(bp.clone(), false, 0xffe4b5);
        }
        continue;
      }

      if (b.fromPlayer) {
        // 2. Player shell vs Enemy tanks
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const ep = e.group.position;
          const dx = ep.x - bp.x;
          const dz = ep.z - bp.z;
          if (dx * dx + dz * dz < (e.radius + b.radius) ** 2 && bp.y < e.headY + 1.2) {
            const res = e.takeDamage(b.damage, bp.clone(), this.particles);
            this.floaters.spawn(
              new THREE.Vector3(ep.x, e.headY + 0.85, ep.z),
              res.crit ? `${res.dmg}!` : `${res.dmg}`,
              res.crit,
            );
            this.hud.flashHitMarker(res.crit, res.killed);
            this.audio[res.crit ? 'crit' : 'hit']();
            this.bullets.kill(b);
            if (res.killed) this.killEnemy(e);
            break;
          }
        }
        if (!b.alive) continue;

        // 3. Player shell vs Boss
        if (this.boss && this.boss.alive) {
          const bo = this.boss.group.position;
          const dx = bo.x - bp.x;
          const dz = bo.z - bp.z;
          if (dx * dx + dz * dz < (this.boss.radius + b.radius) ** 2 && bp.y < this.boss.headY + 1.5) {
            const res = this.boss.takeDamage(b.damage, bp.clone(), this.particles);
            this.floaters.spawn(
              new THREE.Vector3(bp.x, bp.y + 0.85, bp.z),
              res.crit ? `${res.dmg}!` : `${res.dmg}`,
              res.crit,
            );
            this.hud.flashHitMarker(res.crit, res.killed);
            this.audio[res.crit ? 'crit' : 'hit']();
            this.bullets.kill(b);
            if (res.killed) this.killBoss();
          }
        }
      } else {
        // 4. Enemy shell vs Player
        const dx = this.player.pos.x - bp.x;
        const dz = this.player.pos.z - bp.z;
        const dy = this.player.y + 0.85 - bp.y;
        if (dx * dx + dz * dz < (PLAYER_RADIUS + b.radius) ** 2 && Math.abs(dy) < 1.35) {
          this.bullets.kill(b);
          this.particles.hit(bp.clone(), false, 0xff5252);
          this.damagePlayer(b.damage);
        }
      }
    }
  }

  private hitObstacle(obs: Obstacle, dmg: number, fromPlayer: boolean) {
    if (!this.env || !obs.alive) return;
    const res = this.env.damageObstacle(obs, dmg);
    const pos = new THREE.Vector3(obs.x, 0.75, obs.z);
    if (!res.destroyed) {
      this.particles.hit(pos, false, obs.explosive ? 0xff5a20 : 0xd4a364);
      this.audio.hit();
      return;
    }

    this.env.removeObstacle(obs);
    if (res.exploded) {
      this.detonateBarrel(pos, fromPlayer, false);
    } else if (obs.kind === 'crate_wood') {
      this.particles.debris(pos, 0xc48b47, 11);
      this.audio.crateBreak();
      if (fromPlayer) this.score += Math.round(30 * this.currentMutator.scoreMul);
      if (Math.random() < Math.min(0.96, 0.75 + this.currentMutator.dropBonus)) {
        const dropType = this.player.hp < this.player.hpMax * 0.58 && Math.random() < 0.55 ? 'heal' : undefined;
        this.pickups.spawn(pos, dropType);
      }
    } else {
      this.particles.debris(pos, 0xd8bd86, 9);
      this.audio.crateBreak();
      if (Math.random() < Math.min(0.85, 0.36 + this.currentMutator.dropBonus)) this.pickups.spawn(pos);
    }
  }

  private detonateBarrel(pos: THREE.Vector3, fromPlayer: boolean, isChain = false) {
    this.particles.explosion(pos, 0xff4520, 2.15);
    this.particles.ring(new THREE.Vector3(pos.x, 0.1, pos.z), 0xffd54a, 6.2);
    this.floaters.spawn(new THREE.Vector3(pos.x, 2.0, pos.z), 'BOOM!', true, '#ff7b28');
    this.audio.barrelBlast();
    this.player.addShake(0.55);
    this.hitStopTimer = Math.max(this.hitStopTimer, 0.045);
    if (fromPlayer) this.hud.flashHitMarker(true, false);
    if (isChain) {
      this.emitRadio('barrelChain', 'combo');
    }

    // Massive AoE blast against enemies, boss, and chain-reaction barrels!
    this.applyAoEBlast(pos, 6.6, 105, true);
  }

  private applyAoEBlast(pos: THREE.Vector3, radius: number, damage: number, chainBarrels: boolean) {
    // Damage enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      const d = Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z);
      if (d <= radius + e.radius) {
        const res = e.takeDamage(damage, e.centerWorld(), this.particles);
        this.floaters.spawn(new THREE.Vector3(e.group.position.x, e.headY + 0.9, e.group.position.z), `${res.dmg}!`, true);
        if (res.killed) this.killEnemy(e);
      }
    }

    // Damage boss
    if (this.boss && this.boss.alive) {
      const d = Math.hypot(this.boss.group.position.x - pos.x, this.boss.group.position.z - pos.z);
      if (d <= radius + this.boss.radius) {
        const res = this.boss.takeDamage(damage, this.boss.centerWorld(), this.particles);
        this.floaters.spawn(
          new THREE.Vector3(this.boss.group.position.x, this.boss.headY + 1.0, this.boss.group.position.z),
          `${res.dmg}!`,
          true,
        );
        if (res.killed) this.killBoss();
      }
    }

    // Damage nearby crates & chain-trigger nearby explosive barrels!
    if (chainBarrels) {
      this.damageNearbyObstacles(pos, radius + 0.5, 90, true);
    }
  }

  private damageNearbyObstacles(pos: THREE.Vector3, radius: number, dmg: number, staggeredChain = false) {
    if (!this.env) return;
    for (const obs of this.env.obstacles) {
      if (!obs.alive || !obs.destructible) continue;
      const d = Math.hypot(obs.x - pos.x, obs.z - pos.z);
      if (d <= radius) {
        if (obs.explosive && staggeredChain) {
          // Staggered boom-boom-BOOM chain reaction!
          this.schedule(() => {
            if (this.screen === 'playing' && obs.alive && this.env) {
              this.env.removeObstacle(obs);
              this.detonateBarrel(new THREE.Vector3(obs.x, 0.75, obs.z), true, true);
            }
          }, 115);
        } else {
          this.hitObstacle(obs, dmg, true);
        }
      }
    }
  }

  private registerComboKill(baseScore: number, baseCoins: number, pos: THREE.Vector3) {
    this.stageKills += 1;
    this.combo += 1;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;

    const mult = 1 + Math.min(3.0, (this.combo - 1) * 0.25);
    const gainedScore = Math.round(baseScore * mult * this.currentMutator.scoreMul);
    this.score += gainedScore;
    this.coins += baseCoins;
    this.stageCoinsEarned += baseCoins;

    if (this.combo >= 2) {
      this.audio.combo(this.combo);
      if (this.combo === 3 || this.combo >= 5) {
        this.emitRadio('comboStreak', 'combo', { combo: this.combo });
      } else {
        this.hud.toast(`${this.combo} 连击! x${mult.toFixed(2)}`, 'combo');
      }
      this.floaters.spawn(new THREE.Vector3(pos.x, 2.3, pos.z), `${this.combo}x COMBO!`, true, '#ffe14d');
    }
  }

  private killEnemy(e: Enemy) {
    const pos = e.group.position.clone();
    this.registerComboKill(e.scoreValue, e.coinValue, pos);
    e.dispose(this.scene, this.particles);
    this.audio.explosion(e.kind === 'heavy');
    this.player.addShake(e.kind === 'heavy' ? 0.34 : 0.2);
    this.hitStopTimer = Math.max(this.hitStopTimer, 0.026);

    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);

    // Chance to drop a glowing 3D power-up on enemy destruction (boosted by Grok WaveMutator dropBonus!)
    const dropChance = Math.min(0.95, (e.kind === 'heavy' ? 0.52 : 0.24) + this.currentMutator.dropBonus);
    if (Math.random() < dropChance) {
      const type = this.player.hp < this.player.hpMax * 0.5 && Math.random() < 0.55 ? 'heal' : undefined;
      this.pickups.spawn(pos, type);
    }
  }

  private killBoss() {
    if (!this.boss) return;
    const bossRef = this.boss;
    const pos = bossRef.group.position.clone();
    this.registerComboKill(1500 + this.levelIndex * 400, 80, pos);
    bossRef.explode(this.particles);
    this.audio.explosion(true);
    this.player.addShake(0.75);
    this.hitStopTimer = 0.07;

    // Clear any remaining summoned scouts
    for (const e of this.enemies) e.dispose(this.scene, this.particles);
    this.enemies = [];

    this.schedule(() => {
      if (this.boss === bossRef) {
        bossRef.dispose(this.scene);
        this.boss = null;
      }
      if (this.screen === 'playing') {
        this.stageCleared();
      }
    }, 950);
  }

  private damagePlayer(dmg: number) {
    const res = this.player.takeDamage(dmg);
    if (res === '') return;
    if (res === 'shield') {
      this.floaters.spawn(new THREE.Vector3(this.player.pos.x, 2.0, this.player.pos.z), 'SHIELD!', false, '#4ae6ff');
      return;
    }
    this.hud.flashDamage();
    if (res === 'life') {
      this.hud.toast(`装甲损毁! 剩余生命 ${this.player.lives}`, 'warn');
    } else if (res === 'dead') {
      this.triggerGameOver();
    }
  }

  private checkProgression() {
    if (this.screen !== 'playing') return;
    if (this.enemies.length > 0 || this.spawnsPending) return;
    if (this.boss) return;

    const cfg = LEVELS[this.levelIndex];
    if (this.waveIndex + 1 < cfg.waves.length) {
      this.spawnsPending = true;
      this.waveIndex += 1;
      this.schedule(() => {
        if (this.screen === 'playing') this.spawnWave();
      }, 1150);
    } else {
      this.spawnsPending = true;
      this.schedule(() => {
        if (this.screen === 'playing') this.spawnBoss();
      }, 950);
    }
  }

  // ------------------------------------------------------------------ HUD & Minimap
  private buildStagesMeta(): StageMeta[] {
    return LEVELS.map((cfg, idx) => ({
      id: cfg.id,
      name: cfg.name,
      enName: cfg.enName,
      biome: cfg.biome,
      waves: cfg.waves.length,
      hasBoss: true,
      bossName: cfg.bossName,
      stars: this.stageStars[idx] ?? 0,
      unlocked: true,
    }));
  }

  private syncHUD() {
    if (!this.player) return;
    const cfg = LEVELS[this.levelIndex];
    const state: HUDState = {
      screen: this.screen,
      hp: Math.ceil(this.player.hp),
      hpMax: this.player.hpMax,
      shield: Math.ceil(this.player.shield),
      shieldMax: this.player.shieldMax,
      lives: this.player.lives,
      livesMax: this.player.livesMax,
      score: this.score,
      coins: this.coins,
      combo: this.combo,
      comboTimerRatio: this.combo > 0 ? Math.max(0, this.comboTimer / COMBO_WINDOW) : 0,
      stageIndex: this.levelIndex,
      stageName: cfg.name,
      biome: cfg.biome,
      wave: Math.min(cfg.waves.length, this.waveIndex + 1),
      totalWaves: cfg.waves.length,
      enemiesLeft: this.enemies.length + (this.boss && this.boss.alive ? 1 : 0),
      boss:
        this.boss && this.boss.alive
          ? {
              name: this.boss.name,
              hp: Math.ceil(this.boss.hp),
              hpMax: this.boss.hpMax,
              phase: this.boss.phase,
            }
          : null,
      powerups: this.player.getActivePowerups(),
      cameraMode: this.player.cameraMode,
      muted: !this.audio.enabled,
      jumpCdRatio: this.player.jumpCdRatio,
      reloadRatio: this.player.reloadRatio,
      aimLocked: this.aimLocked,
      stages: this.buildStagesMeta(),
      upgrades: this.screen === 'upgrade' ? this.player.getUpgradeOptions() : undefined,
      pickedUpgrade: this.pickedUpgrade,
      stageResult: this.stageResult,
      mutator: {
        badge: this.currentMutator.badge,
        titleZh: this.currentMutator.titleZh,
        titleEn: this.currentMutator.titleEn,
        descriptionZh: this.currentMutator.descriptionZh,
        scoreMul: Math.round(this.currentMutator.scoreMul * 100) / 100,
      },
      grokApiEnabled: this.grokApiEnabled,
    };
    this.hud.sync(state);
  }

  private updateMinimap() {
    const dots: MiniDot[] = [];
    // Explosive barrels (bright orange dots)
    if (this.env) {
      for (const obs of this.env.obstacles) {
        if (!obs.alive) continue;
        if (obs.explosive) {
          dots.push({ x: obs.x, z: obs.z, color: '#ff6b35', size: 2.0 });
        }
      }
    }
    // Powerups (bright cyan/green dots)
    for (const p of this.pickups.items) {
      dots.push({ x: p.pos.x, z: p.pos.z, color: '#4af2a1', size: 2.4 });
    }
    // Enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const col = e.kind === 'sniper' ? '#c26bff' : e.kind === 'heavy' ? '#ff4242' : '#ffa830';
      dots.push({ x: e.group.position.x, z: e.group.position.z, color: col, size: e.kind === 'heavy' ? 3.5 : 2.8 });
    }
    if (this.boss && this.boss.alive) {
      dots.push({ x: this.boss.group.position.x, z: this.boss.group.position.z, color: '#ff2442', size: 5.2 });
    }
    this.hud.drawMinimap(
      { x: this.player.pos.x, z: this.player.pos.z, color: '#38e8ff', size: 4.2, yaw: this.player.aimYaw },
      dots,
      ARENA_RADIUS + 2,
    );
  }

  private onResize() {
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
