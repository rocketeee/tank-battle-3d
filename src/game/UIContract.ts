export type BiomeId = 'meadow' | 'desert' | 'snow' | 'volcano';
export type CameraMode = '3p' | '1p';
export type PowerupType = 'heal' | 'rapid' | 'shield' | 'speed';
export type UpgradeId = 'armor' | 'fireRate' | 'speed' | 'power';
export type ScreenState = 'menu' | 'intro' | 'playing' | 'paused' | 'upgrade' | 'victory' | 'gameover';
export type ToastTone = 'info' | 'warn' | 'boss' | 'combo';

export interface MiniDot {
  x: number;
  z: number;
  color: string;
  size: number;
  yaw?: number;
}

export interface StageMeta {
  id: number;
  name: string;         // e.g. '青草训练营'
  enName: string;       // e.g. 'GRASSLAND'
  biome: BiomeId;
  waves: number;
  hasBoss: boolean;
  bossName?: string;
  stars: number;        // 0..3 best earned
  unlocked: boolean;
}

export interface ActivePowerup {
  type: PowerupType;
  remaining: number;    // seconds
  duration: number;     // seconds
}

export interface UpgradeOption {
  id: UpgradeId;
  name: string;
  desc: string;
  level: number;        // current 0..5
  maxLevel: number;
  statText: string;     // e.g. '100 -> 130'
}

export interface BossHUDState {
  name: string;
  hp: number;
  hpMax: number;
  phase?: number;
}

export interface StageResult {
  stars: number;
  score: number;
  coinsEarned: number;
  kills: number;
  maxCombo: number;
  isFinal: boolean;
}

export interface HUDMutator {
  badge: string;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  scoreMul: number;
}

export interface HUDState {
  screen: ScreenState;
  hp: number;
  hpMax: number;
  shield: number;
  shieldMax: number;
  lives: number;
  livesMax: number;
  score: number;
  coins: number;
  combo: number;
  comboTimerRatio: number; // 0..1
  stageIndex: number;
  stageName: string;
  biome: BiomeId;
  wave: number;
  totalWaves: number;
  enemiesLeft: number;
  boss: BossHUDState | null;
  powerups: ActivePowerup[];
  cameraMode: CameraMode;
  muted: boolean;
  jumpCdRatio: number;     // 0..1 (0 = ready)
  reloadRatio: number;     // 0..1 (1 = ready to fire, for 1P reticle)
  aimLocked?: boolean;     // true when 1P crosshair is lined up on a target
  stages: StageMeta[];
  upgrades?: UpgradeOption[];
  pickedUpgrade?: UpgradeId | null;
  stageResult?: StageResult;
  mutator?: HUDMutator;
  grokApiEnabled?: boolean;
}

export interface UICallbacks {
  onStartStage(stageIndex: number): void;
  onPreviewStage?(stageIndex: number): void;
  onToggleCamera(): void;
  onToggleMute(): void;
  onTogglePause(): void;
  onSelectUpgrade(id: UpgradeId): void;
  onContinueNext(): void;
  onRetryStage(): void;
  onBackToMenu(): void;
  onSetGrokApiKey?(key: string): void;
}

export interface ControlEls {
  joystick: HTMLElement;
  knob: HTMLElement;
  aimZone: HTMLElement;
  aimStick: HTMLElement;
  aimKnob: HTMLElement;
  fireBtn: HTMLElement;
  jumpBtn: HTMLElement;
}

export interface GameHUD {
  readonly controls: ControlEls;
  sync(state: HUDState): void;
  toast(text: string, tone?: ToastTone): void;
  flashDamage(): void;
  flashHitMarker(crit?: boolean, kill?: boolean): void;
  drawMinimap(player: MiniDot & { yaw?: number }, dots: MiniDot[], worldRadius: number): void;
}
