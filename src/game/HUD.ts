import {
  ActivePowerup,
  ControlEls,
  GameHUD,
  HUDState,
  MiniDot,
  ScreenState,
  StageMeta,
  ToastTone,
  UICallbacks,
  UpgradeId,
  UpgradeOption,
} from './UIContract';
import { ICONS, biomeIcon, powerupIcon, starSvg, upgradeIcon } from '../ui/icons';

export type { MiniDot } from './UIContract';

const RETICLE_CIRCUMFERENCE = 2 * Math.PI * 44;

export class HUD implements GameHUD {
  readonly controls: ControlEls;

  private callbacks: UICallbacks;
  private uiRoot: HTMLElement;

  // Player top-left status
  private playerCard: HTMLElement;
  private hpFill: HTMLElement;
  private hpTrail: HTMLElement;
  private hpVal: HTMLElement;
  private shieldRow: HTMLElement;
  private shieldFill: HTMLElement;
  private shieldVal: HTMLElement;
  private livesHearts: HTMLElement;
  private powerupBar: HTMLElement;

  // Top-center stage / mutator / boss
  private stageBiomeIco: HTMLElement;
  private stageTitleEl: HTMLElement;
  private stageShortEl: HTMLElement;
  private waveBadgeEl: HTMLElement;
  private enemiesLeftEl: HTMLElement;
  private mutatorPillEl: HTMLElement;
  private mutatorBadgeEl: HTMLElement;
  private mutatorTitleEl: HTMLElement;
  private mutatorMulEl: HTMLElement;
  private bossWrap: HTMLElement;
  private bossNameEl: HTMLElement;
  private bossPhaseEl: HTMLElement;
  private bossFill: HTMLElement;
  private bossTrail: HTMLElement;
  private bossHpNum: HTMLElement;

  // Top-right score / actions / combo
  private scoreValEl: HTMLElement;
  private coinsValEl: HTMLElement;
  private camBtn: HTMLButtonElement;
  private camBtnIco: HTMLElement;
  private camBtnLbl: HTMLElement;
  private muteBtn: HTMLButtonElement;
  private pauseBtn: HTMLButtonElement;
  private comboBadge: HTMLElement;
  private comboText: HTMLElement;
  private comboTimerFill: HTMLElement;

  // 1P reticle & hit marker
  private reticleWrap: HTMLElement;
  private reloadArc: SVGCircleElement;
  private hitMarkerEl: HTMLElement;

  // Touch controls
  private jumpBtn: HTMLElement;
  private jumpCdMask: HTMLElement;

  // Menu screen
  private menuStarsVal: HTMLElement;
  private menuCoinsVal: HTMLElement;
  private menuMuteBtn: HTMLButtonElement;
  private grokApiBtn: HTMLButtonElement;
  private grokApiDot: HTMLElement;
  private grokPopover: HTMLElement;
  private grokStatusBadge: HTMLElement;
  private grokKeyInput: HTMLInputElement;
  private grokSaveBtn: HTMLButtonElement;
  private grokClearBtn: HTMLButtonElement;
  private grokCloseBtn: HTMLButtonElement;
  private stageGrid: HTMLElement;
  private playCtaBtn: HTMLButtonElement;
  private playCtaSub: HTMLElement;

  // Modals
  private upgradeBackdrop: HTMLElement;
  private upgradeStarsEl: HTMLElement;
  private upgradeStatsEl: HTMLElement;
  private upgradeGridEl: HTMLElement;
  private upgradePromptEl: HTMLElement;
  private upgradeContinueBtn: HTMLButtonElement;

  private resultBackdrop: HTMLElement;
  private resultRibbon: HTMLElement;
  private resultSub: HTMLElement;
  private resultStarsEl: HTMLElement;
  private resultStatsEl: HTMLElement;
  private resultPrimaryBtn: HTMLButtonElement;
  private resultMenuBtn: HTMLButtonElement;

  private pauseBackdrop: HTMLElement;
  private pauseResumeBtn: HTMLButtonElement;
  private pauseCamBtn: HTMLButtonElement;
  private pauseMuteBtn: HTMLButtonElement;
  private pauseRetryBtn: HTMLButtonElement;
  private pauseMenuBtn: HTMLButtonElement;

  // FX + Minimap
  private toastEl: HTMLElement;
  private vignetteEl: HTMLElement;
  private miniCanvas: HTMLCanvasElement;
  private miniCtx: CanvasRenderingContext2D;

  // Diffing caches (keep 60fps sync DOM writes minimal & animation-safe)
  private selectedStage = 0;
  private stageSelectionInitialized = false;
  private lastScreen: ScreenState | null = null;
  private lastCameraMode: '1p' | '3p' | null = null;
  private lastMuted: boolean | null = null;
  private lastHp = -1;
  private lastHpKey = '';
  private lastShieldKey = '';
  private lastLivesKey = '';
  private lastStagePillKey = '';
  private lastMutatorKey = '';
  private lastGrokEnabled: boolean | null = null;
  private grokPopoverOpen = false;
  private lastBossActive = false;
  private lastBossKey = '';
  private lastScore = -1;
  private lastCoins = -1;
  private lastCombo = 0;
  private lastPowerupKey = '';
  private lastStagesKey = '';
  private lastUpgradeKey = '';
  private lastResultKey = '';
  private dmgTimeout: number | null = null;
  private hitMarkerTimeout: number | null = null;
  private activeResultMode: 'victory' | 'gameover' = 'victory';

  constructor(root: HTMLElement, callbacks: UICallbacks) {
    this.callbacks = callbacks;

    const wrapper = document.createElement('div');
    wrapper.className = 'ui-root';
    wrapper.dataset.screen = 'menu';
    wrapper.dataset.camera = '3p';
    wrapper.innerHTML = TEMPLATE;
    root.appendChild(wrapper);
    this.uiRoot = wrapper;

    // Top-left status
    this.playerCard = wrapper.querySelector('.player-card')!;
    this.hpFill = wrapper.querySelector('.hp-fill')!;
    this.hpTrail = wrapper.querySelector('.hp-fill-trail')!;
    this.hpVal = wrapper.querySelector('.hp-val')!;
    this.shieldRow = wrapper.querySelector('.shield-row')!;
    this.shieldFill = wrapper.querySelector('.shield-fill')!;
    this.shieldVal = wrapper.querySelector('.shield-val')!;
    this.livesHearts = wrapper.querySelector('.lives-hearts')!;
    this.powerupBar = wrapper.querySelector('.powerup-bar')!;

    // Top-center stage + mutator + boss
    this.stageBiomeIco = wrapper.querySelector('.stage-biome-ico')!;
    this.stageTitleEl = wrapper.querySelector('.stage-title')!;
    this.stageShortEl = wrapper.querySelector('.stage-short')!;
    this.waveBadgeEl = wrapper.querySelector('.wave-badge')!;
    this.enemiesLeftEl = wrapper.querySelector('.enemies-left')!;
    this.mutatorPillEl = wrapper.querySelector('.mutator-pill')!;
    this.mutatorBadgeEl = wrapper.querySelector('.mutator-badge')!;
    this.mutatorTitleEl = wrapper.querySelector('.mutator-title')!;
    this.mutatorMulEl = wrapper.querySelector('.mutator-mul')!;
    this.bossWrap = wrapper.querySelector('.boss-bar-wrap')!;
    this.bossNameEl = wrapper.querySelector('.boss-name-txt')!;
    this.bossPhaseEl = wrapper.querySelector('.boss-phase')!;
    this.bossFill = wrapper.querySelector('.boss-fill')!;
    this.bossTrail = wrapper.querySelector('.boss-fill-trail')!;
    this.bossHpNum = wrapper.querySelector('.boss-hp-num')!;

    // Top-right score / controls / combo
    this.scoreValEl = wrapper.querySelector('.score-num')!;
    this.coinsValEl = wrapper.querySelector('.coins-num')!;
    this.camBtn = wrapper.querySelector('.cam-toggle-btn')!;
    this.camBtnIco = wrapper.querySelector('.cam-btn-ico')!;
    this.camBtnLbl = wrapper.querySelector('.cam-btn-lbl')!;
    this.muteBtn = wrapper.querySelector('.hud-mute-btn')!;
    this.pauseBtn = wrapper.querySelector('.hud-pause-btn')!;
    this.comboBadge = wrapper.querySelector('.combo-badge')!;
    this.comboText = wrapper.querySelector('.combo-text')!;
    this.comboTimerFill = wrapper.querySelector('.combo-timer-fill')!;

    // 1P reticle
    this.reticleWrap = wrapper.querySelector('.reticle-1p')!;
    this.reloadArc = wrapper.querySelector('.scope-reload-arc')!;
    this.reloadArc.style.strokeDasharray = `${RETICLE_CIRCUMFERENCE.toFixed(2)}`;
    this.reloadArc.style.strokeDashoffset = '0';
    this.hitMarkerEl = wrapper.querySelector('.hit-marker')!;

    // Touch controls
    this.jumpBtn = wrapper.querySelector('.btn.jump')!;
    this.jumpCdMask = wrapper.querySelector('.btn.jump .cdmask')!;
    this.controls = {
      joystick: wrapper.querySelector('.joystick')!,
      knob: wrapper.querySelector('.joystick .knob')!,
      aimZone: wrapper.querySelector('.aim-zone')!,
      aimStick: wrapper.querySelector('.aim-stick')!,
      aimKnob: wrapper.querySelector('.aim-knob')!,
      fireBtn: wrapper.querySelector('.btn.fire')!,
      jumpBtn: this.jumpBtn,
    };

    // Menu elements
    this.menuStarsVal = wrapper.querySelector('.menu-stars-val')!;
    this.menuCoinsVal = wrapper.querySelector('.menu-coins-val')!;
    this.menuMuteBtn = wrapper.querySelector('.menu-mute-btn')!;
    this.grokApiBtn = wrapper.querySelector('.grok-api-btn')!;
    this.grokApiDot = wrapper.querySelector('.grok-api-dot')!;
    this.grokPopover = wrapper.querySelector('.grok-popover')!;
    this.grokStatusBadge = wrapper.querySelector('.grok-status-badge')!;
    this.grokKeyInput = wrapper.querySelector('.grok-key-input')!;
    this.grokSaveBtn = wrapper.querySelector('.grok-save-btn')!;
    this.grokClearBtn = wrapper.querySelector('.grok-clear-btn')!;
    this.grokCloseBtn = wrapper.querySelector('.grok-close-btn')!;
    this.stageGrid = wrapper.querySelector('.stage-grid')!;
    this.playCtaBtn = wrapper.querySelector('.play-cta')!;
    this.playCtaSub = wrapper.querySelector('.play-cta-sub')!;

    // Upgrade modal
    this.upgradeBackdrop = wrapper.querySelector('.upgrade-backdrop')!;
    this.upgradeStarsEl = wrapper.querySelector('.upgrade-stars')!;
    this.upgradeStatsEl = wrapper.querySelector('.upgrade-stats')!;
    this.upgradeGridEl = wrapper.querySelector('.upgrade-grid')!;
    this.upgradePromptEl = wrapper.querySelector('.upgrade-prompt')!;
    this.upgradeContinueBtn = wrapper.querySelector('.upgrade-continue-btn')!;

    // Result (Victory / Defeat) modal
    this.resultBackdrop = wrapper.querySelector('.result-backdrop')!;
    this.resultRibbon = wrapper.querySelector('.result-ribbon')!;
    this.resultSub = wrapper.querySelector('.result-sub')!;
    this.resultStarsEl = wrapper.querySelector('.result-stars-slot')!;
    this.resultStatsEl = wrapper.querySelector('.result-stats-slot')!;
    this.resultPrimaryBtn = wrapper.querySelector('.result-primary-btn')!;
    this.resultMenuBtn = wrapper.querySelector('.result-menu-btn')!;

    // Pause modal
    this.pauseBackdrop = wrapper.querySelector('.pause-backdrop')!;
    this.pauseResumeBtn = wrapper.querySelector('.pause-resume-btn')!;
    this.pauseCamBtn = wrapper.querySelector('.pause-cam-btn')!;
    this.pauseMuteBtn = wrapper.querySelector('.pause-mute-btn')!;
    this.pauseRetryBtn = wrapper.querySelector('.pause-retry-btn')!;
    this.pauseMenuBtn = wrapper.querySelector('.pause-menu-btn')!;

    // FX + Minimap
    this.toastEl = wrapper.querySelector('.toast')!;
    this.vignetteEl = wrapper.querySelector('.vignette')!;
    this.miniCanvas = wrapper.querySelector('.minimap canvas')!;
    this.miniCanvas.width = 160;
    this.miniCanvas.height = 160;
    this.miniCtx = this.miniCanvas.getContext('2d')!;

    this.bindEvents();
    this.updateTouchMode();
    window.addEventListener('resize', () => this.updateTouchMode());
    window.addEventListener('touchstart', () => this.uiRoot.classList.add('touch-controls-on'), {
      once: true,
      passive: true,
    });
  }

  private bindEvents(): void {
    const onTap = (el: HTMLElement, fn: () => void) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement | null)?.blur?.();
        fn();
      });
    };

    onTap(this.camBtn, () => this.callbacks.onToggleCamera());
    onTap(this.muteBtn, () => this.callbacks.onToggleMute());
    onTap(this.menuMuteBtn, () => this.callbacks.onToggleMute());
    onTap(this.pauseBtn, () => this.callbacks.onTogglePause());

    onTap(this.playCtaBtn, () => this.callbacks.onStartStage(this.selectedStage));
    onTap(this.upgradeContinueBtn, () => this.callbacks.onContinueNext());

    onTap(this.resultPrimaryBtn, () => {
      if (this.activeResultMode === 'victory') {
        this.callbacks.onStartStage(0);
      } else {
        this.callbacks.onRetryStage();
      }
    });
    onTap(this.resultMenuBtn, () => this.callbacks.onBackToMenu());

    onTap(this.pauseResumeBtn, () => this.callbacks.onTogglePause());
    onTap(this.pauseCamBtn, () => this.callbacks.onToggleCamera());
    onTap(this.pauseMuteBtn, () => this.callbacks.onToggleMute());
    onTap(this.pauseRetryBtn, () => this.callbacks.onRetryStage());
    onTap(this.pauseMenuBtn, () => this.callbacks.onBackToMenu());

    // Grok Tactical Radio API popover
    const setGrokOpen = (open: boolean) => {
      this.grokPopoverOpen = open;
      this.grokPopover.classList.toggle('open', open);
      this.grokApiBtn.setAttribute('aria-expanded', String(open));
      if (open) {
        this.grokKeyInput.value = '';
      }
    };
    onTap(this.grokApiBtn, () => setGrokOpen(!this.grokPopoverOpen));
    onTap(this.grokCloseBtn, () => setGrokOpen(false));
    onTap(this.grokSaveBtn, () => {
      const val = this.grokKeyInput.value.trim();
      if (val.length > 0) {
        this.callbacks.onSetGrokApiKey?.(val);
        this.grokKeyInput.value = '';
        this.toast('Grok API 实时电台已启用 ⚡', 'info');
        setGrokOpen(false);
      } else {
        this.grokKeyInput.focus();
      }
    });
    onTap(this.grokClearBtn, () => {
      this.grokKeyInput.value = '';
      this.callbacks.onSetGrokApiKey?.('');
      this.toast('已切换回离线战术词库', 'info');
    });
    // Prevent typing inside API key input from triggering game hotkeys (WASD/V/Space/Esc)
    this.grokKeyInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        this.grokSaveBtn.click();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setGrokOpen(false);
      }
    });
    this.grokKeyInput.addEventListener('keyup', (e) => e.stopPropagation());
    this.grokPopover.addEventListener('click', (e) => e.stopPropagation());
    window.addEventListener('click', (e) => {
      if (!this.grokPopoverOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest('.grok-popover') || t.closest('.grok-api-btn'))) return;
      setGrokOpen(false);
    });

    // Event delegation for stage cards
    this.stageGrid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.stage-card');
      if (!card || card.classList.contains('locked')) return;
      const id = Number(card.dataset.stageId);
      if (Number.isNaN(id)) return;
      this.selectedStage = id;
      this.lastStagesKey = ''; // force highlight refresh on next sync or immediate update
      this.stageGrid.querySelectorAll<HTMLElement>('.stage-card').forEach((c) => {
        c.classList.toggle('selected', Number(c.dataset.stageId) === id);
      });
      const stageName = card.dataset.stageName ?? '';
      if (stageName) this.playCtaSub.textContent = `第${id + 1}关 · ${stageName}`;
      this.callbacks.onPreviewStage?.(id);
    });

    // Event delegation for upgrade cards
    this.upgradeGridEl.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLButtonElement>('.upgrade-card');
      if (!card || card.disabled) return;
      const id = card.dataset.upgradeId as UpgradeId | undefined;
      if (!id) return;
      this.callbacks.onSelectUpgrade(id);
    });
  }

  private updateTouchMode(): void {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const touchCapable = navigator.maxTouchPoints > 0;
    const compactViewport = window.innerWidth <= 960 || window.innerHeight <= 520;
    this.uiRoot.classList.toggle('touch-controls-on', coarse || touchCapable || compactViewport);
  }

  sync(state: HUDState): void {
    // 1. Screen & Modals visibility
    if (state.screen !== this.lastScreen) {
      this.lastScreen = state.screen;
      this.uiRoot.dataset.screen = state.screen;
      this.upgradeBackdrop.classList.toggle('open', state.screen === 'upgrade');
      this.pauseBackdrop.classList.toggle('open', state.screen === 'paused');
      this.resultBackdrop.classList.toggle('open', state.screen === 'victory' || state.screen === 'gameover');
      if (state.screen === 'menu') {
        if (!this.stageSelectionInitialized) {
          this.selectedStage = state.stageIndex;
          this.stageSelectionInitialized = true;
        }
        this.lastStagesKey = '';
      }
      if (state.screen !== 'menu' && this.grokPopoverOpen) {
        this.grokPopoverOpen = false;
        this.grokPopover.classList.remove('open');
        this.grokApiBtn.setAttribute('aria-expanded', 'false');
      }
      if (state.screen === 'upgrade') this.lastUpgradeKey = '';
      if (state.screen === 'victory' || state.screen === 'gameover') this.lastResultKey = '';
    }

    // 2. Camera mode (1P / 3P)
    if (state.cameraMode !== this.lastCameraMode) {
      this.lastCameraMode = state.cameraMode;
      this.uiRoot.dataset.camera = state.cameraMode;
      const is1p = state.cameraMode === '1p';
      this.camBtn.classList.toggle('cbtn-gold', is1p);
      this.camBtn.classList.toggle('cbtn-cyan', !is1p);
      this.camBtnIco.innerHTML = is1p ? ICONS.cam1p : ICONS.cam3p;
      this.camBtnLbl.textContent = is1p ? '1P 炮手' : '3P 视角';
      this.pauseCamBtn.innerHTML = `<span class="svg-ico">${is1p ? ICONS.cam1p : ICONS.cam3p}</span><span>视角: ${is1p ? '1P 炮手' : '3P 战术'}</span>`;
    }

    // 3. Mute state
    if (state.muted !== this.lastMuted) {
      this.lastMuted = state.muted;
      const ico = state.muted ? ICONS.soundOff : ICONS.soundOn;
      this.muteBtn.innerHTML = `<span class="svg-ico">${ico}</span>`;
      this.menuMuteBtn.innerHTML = `<span class="svg-ico">${ico}</span>`;
      this.muteBtn.setAttribute('aria-label', state.muted ? '开启音效' : '静音');
      this.menuMuteBtn.setAttribute('aria-label', state.muted ? '开启音效' : '静音');
      this.pauseMuteBtn.innerHTML = `<span class="svg-ico">${ico}</span><span>音效: ${state.muted ? '已静音' : '开启'}</span>`;
    }

    // 4. HP & Shield & Lives
    this.syncVitals(state);

    // 5. Power-ups
    this.syncPowerups(state.powerups);

    // 6. Stage / Wave pill, Grok Mutator pill & Boss bar
    this.syncStageAndBoss(state);

    // 6b. Grok API status badge
    const grokOn = Boolean(state.grokApiEnabled);
    if (grokOn !== this.lastGrokEnabled) {
      this.lastGrokEnabled = grokOn;
      this.grokApiBtn.classList.toggle('live', grokOn);
      this.grokApiDot.classList.toggle('live', grokOn);
      this.grokStatusBadge.classList.toggle('live', grokOn);
      this.grokStatusBadge.textContent = grokOn ? '● Grok API 实时连线' : '● 离线战术词库';
      this.grokKeyInput.placeholder = grokOn ? '已配置密钥（输入新 Key 可覆盖）' : '输入 xAI API Key（可选，xai-...）';
    }

    // 7. Score, Coins, Combo
    this.syncScoreAndCombo(state);

    // 8. 1P Reticle reload & lock-on
    this.syncReticle(state);

    // 9. Jump cooldown ring
    const cd = Math.max(0, Math.min(1, state.jumpCdRatio));
    this.jumpBtn.classList.toggle('cd', cd > 0.005);
    this.jumpCdMask.style.setProperty('--cd', `${(cd * 360).toFixed(1)}deg`);

    // 10. Menu stage selector
    if (state.screen === 'menu') {
      this.syncMenuStages(state.stages, state.coins);
    }

    // 11. Upgrade modal
    if (state.screen === 'upgrade') {
      this.syncUpgradeModal(state);
    }

    // 12. Victory / Defeat modal
    if (state.screen === 'victory' || state.screen === 'gameover') {
      this.syncResultModal(state);
    }
  }

  private syncVitals(state: HUDState): void {
    const hp = Math.max(0, Math.ceil(state.hp));
    const hpMax = Math.max(1, Math.ceil(state.hpMax));
    const hpKey = `${hp}/${hpMax}`;
    if (hpKey !== this.lastHpKey) {
      this.lastHpKey = hpKey;
      const ratio = Math.max(0, Math.min(1, state.hp / hpMax));
      this.hpFill.style.transform = `scaleX(${ratio})`;
      this.hpTrail.style.transform = `scaleX(${ratio})`;
      this.hpFill.classList.toggle('mid', ratio <= 0.55 && ratio > 0.28);
      this.hpFill.classList.toggle('low', ratio <= 0.28);
      this.hpVal.textContent = `${hp} / ${hpMax}`;
      if (this.lastHp >= 0 && state.hp < this.lastHp - 0.1) {
        this.playerCard.classList.remove('dmg-flash');
        void this.playerCard.offsetWidth;
        this.playerCard.classList.add('dmg-flash');
      }
      this.lastHp = state.hp;
    }

    const shield = Math.max(0, Math.ceil(state.shield));
    const shieldMax = Math.max(1, Math.ceil(state.shieldMax));
    const shieldKey = `${shield}/${shieldMax}`;
    if (shieldKey !== this.lastShieldKey) {
      this.lastShieldKey = shieldKey;
      const active = state.shield > 0.1 && state.shieldMax > 0;
      this.shieldRow.classList.toggle('active', active);
      if (active) {
        const ratio = Math.max(0, Math.min(1, state.shield / shieldMax));
        this.shieldFill.style.transform = `scaleX(${ratio})`;
        this.shieldVal.textContent = `${shield}`;
      }
    }

    const livesKey = `${state.lives}/${state.livesMax}`;
    if (livesKey !== this.lastLivesKey) {
      this.lastLivesKey = livesKey;
      let html = '';
      for (let i = 0; i < state.livesMax; i++) {
        const alive = i < state.lives;
        html += `<span class="svg-ico life-heart${alive ? '' : ' lost'}">${alive ? ICONS.heart : ICONS.heartEmpty}</span>`;
      }
      this.livesHearts.innerHTML = html;
    }
  }

  private syncPowerups(list: ActivePowerup[]): void {
    const key = list.map((p) => p.type).join(',');
    if (key !== this.lastPowerupKey) {
      this.lastPowerupKey = key;
      this.powerupBar.innerHTML = list
        .map(
          (p) => `
          <div class="pu-pill pu-${p.type}" data-pu="${p.type}">
            <span class="svg-ico pu-ico">${powerupIcon(p.type)}</span>
            <div class="pu-meta">
              <span class="pu-sec">${p.remaining.toFixed(1)}s</span>
              <div class="pu-track"><div class="pu-fill"></div></div>
            </div>
          </div>`,
        )
        .join('');
    }
    for (const p of list) {
      const pill = this.powerupBar.querySelector<HTMLElement>(`.pu-pill[data-pu="${p.type}"]`);
      if (!pill) continue;
      const sec = pill.querySelector<HTMLElement>('.pu-sec');
      const fill = pill.querySelector<HTMLElement>('.pu-fill');
      if (sec) sec.textContent = `${Math.max(0, p.remaining).toFixed(1)}s`;
      if (fill) {
        const ratio = p.duration > 0 ? Math.max(0, Math.min(1, p.remaining / p.duration)) : 0;
        fill.style.transform = `scaleX(${ratio})`;
      }
    }
  }

  private syncStageAndBoss(state: HUDState): void {
    const isBoss = state.boss !== null;
    const pillKey = `${state.stageIndex}|${state.biome}|${state.stageName}|${state.wave}|${state.totalWaves}|${state.enemiesLeft}|${isBoss}`;
    if (pillKey !== this.lastStagePillKey) {
      this.lastStagePillKey = pillKey;
      this.stageBiomeIco.innerHTML = biomeIcon(state.biome);
      const sNum = state.stageIndex + 1;
      const wCur = Math.max(1, state.wave);
      const wTot = Math.max(1, state.totalWaves);
      this.stageTitleEl.textContent = `第${sNum}关`;
      this.stageShortEl.textContent = `${sNum}-${isBoss ? 'BOSS' : `${wCur}/${wTot}`}`;
      this.waveBadgeEl.classList.toggle('boss-wave', isBoss);
      this.waveBadgeEl.textContent = isBoss ? 'BOSS' : `${wCur}/${wTot}波`;
      this.enemiesLeftEl.textContent = isBoss
        ? '首领'
        : state.enemiesLeft > 0
          ? `剩${state.enemiesLeft}`
          : '备战';
    }

    // Grok Tactical Wave Mutator pill
    const mut = state.mutator;
    const mutKey = mut ? `${mut.badge}|${mut.titleZh}|${mut.scoreMul}|${mut.descriptionZh}` : '';
    if (mutKey !== this.lastMutatorKey) {
      const hadPrev = this.lastMutatorKey.length > 0;
      this.lastMutatorKey = mutKey;
      this.mutatorPillEl.classList.toggle('show', Boolean(mut));
      if (mut) {
        this.mutatorBadgeEl.textContent = mut.badge;
        this.mutatorTitleEl.textContent = mut.titleZh;
        const mulStr = mut.scoreMul.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
        this.mutatorMulEl.textContent = `×${mulStr}`;
        this.mutatorPillEl.title = `${mut.titleEn}: ${mut.descriptionZh}`;
        if (hadPrev) {
          this.mutatorPillEl.classList.remove('pop');
          void this.mutatorPillEl.offsetWidth;
          this.mutatorPillEl.classList.add('pop');
        }
      }
    }

    if (isBoss !== this.lastBossActive) {
      this.lastBossActive = isBoss;
      this.bossWrap.classList.toggle('show', isBoss);
    }

    if (state.boss) {
      const hp = Math.max(0, Math.ceil(state.boss.hp));
      const max = Math.max(1, Math.ceil(state.boss.hpMax));
      const bKey = `${state.boss.name}|${hp}|${max}|${state.boss.phase ?? 1}`;
      if (bKey !== this.lastBossKey) {
        this.lastBossKey = bKey;
        this.bossNameEl.textContent = state.boss.name;
        const p2 = Boolean(state.boss.phase && state.boss.phase > 1);
        this.bossPhaseEl.textContent = p2 ? `P${state.boss.phase}` : '';
        this.bossPhaseEl.classList.toggle('show', p2);
        const ratio = Math.max(0, Math.min(1, state.boss.hp / max));
        this.bossFill.style.transform = `scaleX(${ratio})`;
        this.bossTrail.style.transform = `scaleX(${ratio})`;
        this.bossHpNum.textContent = `${hp}/${max}`;
      }
    }
  }

  private syncScoreAndCombo(state: HUDState): void {
    const sc = Math.floor(state.score);
    if (sc !== this.lastScore) {
      this.lastScore = sc;
      this.scoreValEl.textContent = sc.toLocaleString();
    }
    const cn = Math.floor(state.coins);
    if (cn !== this.lastCoins) {
      this.lastCoins = cn;
      this.coinsValEl.textContent = cn.toLocaleString();
    }

    const showCombo = state.combo >= 2 && state.comboTimerRatio > 0.01;
    this.comboBadge.classList.toggle('show', showCombo);
    if (showCombo) {
      if (state.combo !== this.lastCombo) {
        this.comboText.textContent = `${state.combo}x COMBO!`;
        if (state.combo > this.lastCombo) {
          this.comboBadge.classList.remove('pop');
          void this.comboBadge.offsetWidth;
          this.comboBadge.classList.add('pop');
        }
      }
      this.comboTimerFill.style.transform = `scaleX(${Math.max(0, Math.min(1, state.comboTimerRatio))})`;
    }
    this.lastCombo = state.combo;
  }

  private syncReticle(state: HUDState): void {
    if (state.cameraMode !== '1p') return;
    const r = Math.max(0, Math.min(1, state.reloadRatio));
    const offset = RETICLE_CIRCUMFERENCE * (1 - r);
    this.reloadArc.style.strokeDashoffset = offset.toFixed(1);
    this.reticleWrap.classList.toggle('ready', r >= 0.98);
    this.reticleWrap.classList.toggle('locked', Boolean(state.aimLocked));
  }

  private syncMenuStages(stages: StageMeta[], coins: number): void {
    if (!stages.length) return;
    // Clamp selected stage to an unlocked stage
    const chosen = stages.find((s) => s.id === this.selectedStage && s.unlocked) ?? stages.find((s) => s.unlocked) ?? stages[0];
    this.selectedStage = chosen.id;

    const totalStars = stages.reduce((acc, s) => acc + s.stars, 0);
    const maxStars = stages.length * 3;
    const key =
      stages.map((s) => `${s.id}:${s.stars}:${s.unlocked ? 1 : 0}:${s.name}`).join('|') +
      `#${this.selectedStage}#${coins}`;

    if (key === this.lastStagesKey) return;
    this.lastStagesKey = key;

    this.menuStarsVal.textContent = `${totalStars} / ${maxStars}`;
    this.menuCoinsVal.textContent = coins.toLocaleString();
    this.playCtaSub.textContent = `第${chosen.id + 1}关 · ${chosen.name}`;

    this.stageGrid.innerHTML = stages
      .map((s) => {
        const isSel = s.id === this.selectedStage;
        const starsHtml = [0, 1, 2].map((i) => `<span class="svg-ico">${starSvg(i < s.stars)}</span>`).join('');
        const bossPip = s.hasBoss
          ? `<div class="stage-boss-pip" title="${s.bossName ?? 'BOSS'}"><span class="svg-ico">${ICONS.skullCrown}</span></div>`
          : '';
        const lockHtml = !s.unlocked
          ? `<div class="stage-lock-overlay"><span class="svg-ico">${ICONS.lock}</span></div>`
          : '';
        return `
          <div class="stage-card ui-interactive biome-${s.biome}${isSel ? ' selected' : ''}${s.unlocked ? '' : ' locked'}"
               data-stage-id="${s.id}" data-stage-name="${s.name}" role="button" tabindex="0">
            ${bossPip}
            <div class="stage-card-banner">
              <span class="stage-num">0${s.id + 1}</span>
              <span class="svg-ico stage-card-ico">${biomeIcon(s.biome)}</span>
            </div>
            <div class="stage-card-name">${s.name}</div>
            <div class="stage-card-en">${s.enName}</div>
            <div class="stage-stars">${starsHtml}</div>
            ${lockHtml}
          </div>
        `;
      })
      .join('');
  }

  private syncUpgradeModal(state: HUDState): void {
    const upgrades: UpgradeOption[] = state.upgrades ?? [];
    const picked = state.pickedUpgrade ?? null;
    const res = state.stageResult;
    const key =
      `${picked ?? ''}|${res?.stars ?? 3}|${res?.score ?? state.score}|${res?.coinsEarned ?? 0}|${res?.kills ?? 0}|${res?.maxCombo ?? 0}|` +
      upgrades.map((u) => `${u.id}:${u.level}:${u.statText}`).join(',');

    if (key === this.lastUpgradeKey) return;
    this.lastUpgradeKey = key;

    const stars = res?.stars ?? 3;
    this.upgradeStarsEl.innerHTML = [0, 1, 2]
      .map(
        (i) =>
          `<span class="svg-ico result-star${i === 1 ? ' mid' : ''}${i < stars ? ' earned' : ''}">${starSvg(i < stars)}</span>`,
      )
      .join('');

    this.upgradeStatsEl.innerHTML = `
      <div class="rstat"><span class="rstat-label">当前得分</span><span class="rstat-val">${Math.floor(res?.score ?? state.score).toLocaleString()}</span></div>
      <div class="rstat"><span class="rstat-label">获得金币</span><span class="rstat-val">+${res?.coinsEarned ?? 0}</span></div>
      <div class="rstat"><span class="rstat-label">本关击毁</span><span class="rstat-val">${res?.kills ?? 0}</span></div>
      <div class="rstat"><span class="rstat-label">最高连击</span><span class="rstat-val">${res?.maxCombo ?? 0}x</span></div>
    `;

    this.upgradePromptEl.textContent = picked
      ? '战车强化完成！准备开赴下一战场'
      : '选择一项战车强化 · CHOOSE AN UPGRADE';

    this.upgradeGridEl.innerHTML = upgrades
      .map((u) => {
        const isPicked = picked === u.id;
        const isDimmed = picked !== null && !isPicked;
        const isMaxed = u.level >= u.maxLevel && !isPicked;
        const pips = Array.from({ length: u.maxLevel }, (_, idx) => {
          if (idx < u.level) return '<i class="up-pip filled"></i>';
          if (idx === u.level && !picked) return '<i class="up-pip next"></i>';
          return '<i class="up-pip"></i>';
        }).join('');
        return `
          <button type="button"
                  class="upgrade-card ui-interactive${isPicked ? ' picked' : ''}${isDimmed ? ' dimmed' : ''}"
                  data-upgrade-id="${u.id}"
                  ${picked !== null || isMaxed ? 'disabled' : ''}>
            ${isPicked ? '<span class="up-picked-tag">已强化 ✓</span>' : ''}
            <span class="svg-ico up-ico">${upgradeIcon(u.id)}</span>
            <span class="up-name">${u.name}</span>
            <span class="up-desc">${u.desc}</span>
            <span class="up-stat">${u.statText}</span>
            <div class="up-pips">${pips}</div>
          </button>
        `;
      })
      .join('');

    const nextLabel = res?.isFinal ? '查看最终战绩' : '进入下一关 · NEXT';
    if (picked) {
      this.upgradeContinueBtn.className = 'cbtn cbtn-green cta-sheen ui-interactive upgrade-continue-btn';
      this.upgradeContinueBtn.innerHTML = `<span class="svg-ico">${ICONS.play}</span><span>${nextLabel}</span>`;
    } else {
      this.upgradeContinueBtn.className = 'cbtn cbtn-cyan ui-interactive upgrade-continue-btn';
      this.upgradeContinueBtn.innerHTML = `<span class="svg-ico">${ICONS.play}</span><span>跳过强化 · 继续</span>`;
    }
  }

  private syncResultModal(state: HUDState): void {
    const isVictory = state.screen === 'victory';
    this.activeResultMode = isVictory ? 'victory' : 'gameover';
    const res = state.stageResult;
    const key = `${state.screen}|${state.score}|${state.coins}|${state.stageIndex}|${state.wave}|${res?.stars ?? 0}|${res?.kills ?? 0}|${res?.maxCombo ?? 0}`;
    if (key === this.lastResultKey) return;
    this.lastResultKey = key;

    if (isVictory) {
      this.resultRibbon.className = 'modal-ribbon gold result-ribbon';
      this.resultRibbon.innerHTML = `<span class="svg-ico" style="width:28px;height:28px">${ICONS.trophy}</span><span>荣耀通关! VICTORY</span>`;
      this.resultSub.textContent = '你指挥萌坦突破了全部战场，击败终极钢铁霸王！';
      const stars = res?.stars ?? 3;
      this.resultStarsEl.style.display = 'flex';
      this.resultStarsEl.innerHTML = [0, 1, 2]
        .map(
          (i) =>
            `<span class="svg-ico result-star${i === 1 ? ' mid' : ''}${i < stars ? ' earned' : ''}">${starSvg(i < stars)}</span>`,
        )
        .join('');
      this.resultPrimaryBtn.className = 'cbtn cbtn-gold cta-sheen ui-interactive result-primary-btn';
      this.resultPrimaryBtn.innerHTML = `<span class="svg-ico">${ICONS.replay}</span><span>再玩一次 · PLAY AGAIN</span>`;
    } else {
      this.resultRibbon.className = 'modal-ribbon red result-ribbon';
      this.resultRibbon.innerHTML = `<span class="svg-ico" style="width:28px;height:28px">${ICONS.skullCrown}</span><span>战车损毁 · DEFEAT</span>`;
      this.resultSub.textContent = `止步于第 ${state.stageIndex + 1} 关 · ${state.stageName}（第 ${Math.max(1, state.wave)} 波）`;
      this.resultStarsEl.style.display = 'none';
      this.resultPrimaryBtn.className = 'cbtn cbtn-green cta-sheen ui-interactive result-primary-btn';
      this.resultPrimaryBtn.innerHTML = `<span class="svg-ico">${ICONS.replay}</span><span>重新挑战 · RETRY</span>`;
    }

    this.resultStatsEl.innerHTML = `
      <div class="rstat"><span class="rstat-label">总得分</span><span class="rstat-val">${Math.floor(res?.score ?? state.score).toLocaleString()}</span></div>
      <div class="rstat"><span class="rstat-label">累计金币</span><span class="rstat-val">${Math.floor(state.coins).toLocaleString()}</span></div>
      <div class="rstat"><span class="rstat-label">击毁敌坦</span><span class="rstat-val">${res?.kills ?? 0}</span></div>
      <div class="rstat"><span class="rstat-label">最高连击</span><span class="rstat-val">${res?.maxCombo ?? 0}x</span></div>
    `;
  }

  toast(text: string, tone: ToastTone = 'info'): void {
    this.toastEl.textContent = text;
    this.toastEl.className = `toast comic-text tone-${tone}`;
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
  }

  flashDamage(): void {
    this.vignetteEl.classList.add('hit');
    if (this.dmgTimeout !== null) window.clearTimeout(this.dmgTimeout);
    this.dmgTimeout = window.setTimeout(() => {
      this.vignetteEl.classList.remove('hit');
      this.dmgTimeout = null;
    }, 150);
  }

  flashHitMarker(crit = false, kill = false): void {
    this.hitMarkerEl.classList.remove('flash', 'crit', 'kill');
    if (kill) this.hitMarkerEl.classList.add('kill');
    else if (crit) this.hitMarkerEl.classList.add('crit');
    void this.hitMarkerEl.offsetWidth;
    this.hitMarkerEl.classList.add('flash');
    if (this.hitMarkerTimeout !== null) window.clearTimeout(this.hitMarkerTimeout);
    this.hitMarkerTimeout = window.setTimeout(() => {
      this.hitMarkerEl.classList.remove('flash', 'crit', 'kill');
      this.hitMarkerTimeout = null;
    }, 240);
  }

  drawMinimap(player: MiniDot & { yaw?: number }, dots: MiniDot[], worldRadius: number): void {
    const ctx = this.miniCtx;
    const w = this.miniCanvas.width;
    const c = w / 2;
    const rMax = c - 8;
    const scale = rMax / Math.max(1, worldRadius);

    ctx.clearRect(0, 0, w, w);

    // Subtle radar grid rings & crosshairs
    ctx.strokeStyle = 'rgba(116, 224, 255, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(c, c, rMax, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(c, c, rMax * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(116, 224, 255, 0.12)';
    ctx.beginPath();
    ctx.moveTo(c, 8);
    ctx.lineTo(c, w - 8);
    ctx.moveTo(8, c);
    ctx.lineTo(w - 8, c);
    ctx.stroke();

    const mapPt = (x: number, z: number) => [c + x * scale, c + z * scale] as const;

    // Entity dots
    for (const d of dots) {
      const [px, pz] = mapPt(d.x, d.z);
      const rad = Math.max(2.5, d.size * 1.25);
      ctx.fillStyle = d.color;
      ctx.strokeStyle = '#0c1428';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(px, pz, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player cone + directional arrow
    const [px, pz] = mapPt(player.x, player.z);
    if (typeof player.yaw === 'number') {
      // World forward is (+sin(yaw), +cos(yaw)) -> canvas (+dx, +dy)
      const angle = Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw));
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(angle);

      // View cone
      const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
      cone.addColorStop(0, 'rgba(98, 240, 255, 0.42)');
      cone.addColorStop(1, 'rgba(98, 240, 255, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 26, -0.48, 0.48);
      ctx.closePath();
      ctx.fill();

      // Player chevron arrow
      ctx.fillStyle = player.color || '#66f56c';
      ctx.strokeStyle = '#0c1428';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(7.5, 0);
      ctx.lineTo(-5.5, -5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-5.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = player.color || '#66f56c';
      ctx.strokeStyle = '#0c1428';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, pz, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

const TEMPLATE = `
  <div class="vignette"></div>

  <!-- ================= BATTLE HUD ================= -->
  <div class="battle-hud">
    <!-- Top-Left: HP, Shield, Lives, Powerups -->
    <div class="hud-top-left">
      <div class="player-card cartoon-panel">
        <div class="gauge-row">
          <span class="svg-ico gauge-ico">${ICONS.heart}</span>
          <div class="hp-track">
            <div class="hp-fill-trail"></div>
            <div class="hp-fill"></div>
            <div class="hp-segments"></div>
            <div class="hp-val">100 / 100</div>
          </div>
        </div>
        <div class="shield-row">
          <span class="svg-ico gauge-ico" style="width:18px;height:18px">${ICONS.shield}</span>
          <div class="shield-track"><div class="shield-fill"></div></div>
          <span class="shield-val">0</span>
        </div>
        <div class="lives-row">
          <div class="lives-hearts"></div>
          <span class="lives-tag">ARMOR</span>
        </div>
      </div>
      <div class="powerup-bar"></div>
    </div>

    <!-- Top-Center: Single Ultra-Slim Stage/Wave/Mutator Strip + Slim Boss Bar -->
    <div class="hud-top-center">
      <div class="stage-pill">
        <span class="svg-ico stage-biome-ico">${biomeIcon('meadow')}</span>
        <span class="stage-title">第1关</span>
        <span class="stage-short">1-1/2</span>
        <span class="wave-badge">1/2波</span>
        <span class="enemies-left">备战</span>
        <span class="mutator-pill" title="">
          <span class="strip-sep">|</span>
          <span class="mutator-grok-tag">GROK</span>
          <span class="mutator-badge">⚡</span>
          <span class="mutator-title">突击加速</span>
          <span class="mutator-mul">×1.2</span>
        </span>
      </div>

      <div class="boss-bar-wrap">
        <span class="svg-ico boss-emblem-ico">${ICONS.skullCrown}</span>
        <span class="boss-name-txt">钢铁霸王</span>
        <span class="boss-phase"></span>
        <div class="boss-track">
          <div class="boss-fill-trail"></div>
          <div class="boss-fill"></div>
        </div>
        <span class="boss-hp-num">0/0</span>
      </div>
    </div>

    <!-- Top-Right: Score, Coins, 1P/3P Toggle, Mute, Pause, Combo -->
    <div class="hud-top-right">
      <div class="hud-top-right-row">
        <div class="score-pill cartoon-panel">
          <div class="stat-item">
            <span class="svg-ico">${ICONS.trophy}</span>
            <span class="score-num">0</span>
          </div>
          <div class="stat-item coins">
            <span class="svg-ico">${ICONS.coin}</span>
            <span class="coins-num">0</span>
          </div>
        </div>

        <div class="hud-actions">
          <button type="button" tabindex="-1" class="cbtn cbtn-cyan cam-toggle-btn ui-interactive" title="切换第一人称/第三人称视角 (V)">
            <span class="svg-ico cam-btn-ico">${ICONS.cam3p}</span>
            <span class="cam-btn-lbl">3P 视角</span>
            <span class="key-hint">V</span>
          </button>
          <button type="button" tabindex="-1" class="cbtn cbtn-navy icon-btn hud-mute-btn ui-interactive" aria-label="静音">
            <span class="svg-ico">${ICONS.soundOn}</span>
          </button>
          <button type="button" tabindex="-1" class="cbtn cbtn-navy icon-btn hud-pause-btn ui-interactive" aria-label="暂停">
            <span class="svg-ico">${ICONS.pause}</span>
          </button>
        </div>
      </div>

      <div class="combo-badge">
        <span class="svg-ico combo-ico">${ICONS.flame}</span>
        <div class="combo-body">
          <span class="combo-text comic-text">2x COMBO!</span>
          <div class="combo-timer-track"><div class="combo-timer-fill"></div></div>
        </div>
      </div>
    </div>

    <!-- Tactical Minimap -->
    <div class="minimap"><canvas></canvas></div>

    <!-- Desktop Controls Hint Strip -->
    <div class="desktop-hint-bar">
      <span><kbd>WASD</kbd>移动</span>
      <span><kbd>鼠标左键</kbd>瞄准开炮</span>
      <span><kbd>Space</kbd>冲击跳跃</span>
      <span><kbd>V</kbd>1P/3P 视角</span>
      <span><kbd>Esc</kbd>暂停</span>
    </div>
  </div>

  <!-- ================= FIRST-PERSON (1P) GUNNER SCOPE ================= -->
  <div class="reticle-1p">
    <div class="scope-corner tl"></div>
    <div class="scope-corner tr"></div>
    <div class="scope-corner bl"></div>
    <div class="scope-corner br"></div>

    <div class="scope-center">
      <svg class="scope-svg" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
        <circle class="scope-ring-bg" cx="60" cy="60" r="44"/>
        <circle class="scope-reload-arc" cx="60" cy="60" r="44"/>
        <g class="scope-ticks">
          <line x1="60" y1="6" x2="60" y2="20"/>
          <line x1="60" y1="100" x2="60" y2="114"/>
          <line x1="6" y1="60" x2="20" y2="60"/>
          <line x1="100" y1="60" x2="114" y2="60"/>
          <line x1="48" y1="74" x2="72" y2="74" stroke-opacity="0.6" stroke-width="2"/>
          <line x1="53" y1="84" x2="67" y2="84" stroke-opacity="0.45" stroke-width="2"/>
        </g>
        <circle class="scope-dot" cx="60" cy="60" r="4"/>
      </svg>
    </div>

    <div class="scope-lock-pill">LOCK</div>
    <div class="scope-mode-chip">1P 炮手瞄准镜 · GUNNER VIEW</div>

    <!-- Reactive Hit-Marker Flash (aligned directly on 1P crosshair) -->
    <div class="hit-marker">
      <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <line x1="12" y1="12" x2="24" y2="24" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
        <line x1="52" y1="12" x2="40" y2="24" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
        <line x1="12" y1="52" x2="24" y2="40" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
        <line x1="52" y1="52" x2="40" y2="40" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
      </svg>
    </div>
  </div>

  <!-- ================= MOBILE TOUCH CONTROLS ================= -->
  <div class="aim-zone"></div>
  <div class="controls">
    <div class="joystick">
      <div class="knob"></div>
      <span class="stick-label">移动 MOVE</span>
    </div>
    <div class="btns">
      <div class="aim-stick">
        <div class="aim-knob"></div>
        <span class="stick-label">瞄准连射</span>
      </div>
      <div class="btn fire" role="button" aria-label="开炮">
        <span class="svg-ico btn-ico">${ICONS.fireBlast}</span>
        <span class="lbl">开炮</span>
      </div>
      <div class="btn jump" role="button" aria-label="冲击跳跃">
        <span class="svg-ico btn-ico">${ICONS.jumpBoost}</span>
        <span class="lbl">跳跃</span>
        <div class="cdmask"></div>
      </div>
    </div>
  </div>

  <!-- ================= CENTER TOAST ================= -->
  <div class="toast comic-text"></div>

  <!-- ================= MAIN TITLE & STAGE SELECT ================= -->
  <div class="menu-screen ui-interactive">
    <div class="menu-top-group">
      <div class="menu-topbar">
        <div class="menu-badges">
          <span class="version-pill">v2.2 卡通3D</span>
          <span class="total-stars-pill">
            <span class="svg-ico">${starSvg(true)}</span>
            <span class="menu-stars-val">0 / 15</span>
          </span>
          <span class="total-stars-pill">
            <span class="svg-ico">${ICONS.coin}</span>
            <span class="menu-coins-val">0</span>
          </span>
        </div>
        <div class="menu-top-actions">
          <div class="legend-pill">
            <span><b>WASD</b> 移动</span>
            <span><b>左键</b> 开炮</span>
            <span><b>Space</b> 跳跃</span>
            <span><b>V</b> 第一人称</span>
          </div>
          <button type="button" class="cbtn cbtn-navy grok-api-btn ui-interactive" aria-expanded="false" title="Grok 战术电台设置">
            <span class="grok-bolt">⚡</span>
            <span>Grok API</span>
            <span class="grok-api-dot"></span>
          </button>
          <button type="button" class="cbtn cbtn-navy icon-btn menu-mute-btn ui-interactive" aria-label="音效开关">
            <span class="svg-ico">${ICONS.soundOn}</span>
          </button>
        </div>
      </div>

      <div class="grok-popover cartoon-panel ui-interactive" role="dialog" aria-label="Grok 战术电台设置">
        <div class="grok-pop-head">
          <div class="grok-pop-title"><span>⚡</span><span>Grok 战术电台</span></div>
          <button type="button" class="grok-close-btn ui-interactive" aria-label="关闭">✕</button>
        </div>
        <div class="grok-status-row">
          <span class="grok-status-badge">● 离线战术词库</span>
          <span class="grok-model-tag">grok-3-mini</span>
        </div>
        <p class="grok-pop-note">可选填入你自己的 xAI API Key 开启实时战报语音词条，仅存本机 localStorage，默认离线词库免配即玩。</p>
        <input
          type="password"
          class="grok-key-input ui-interactive"
          autocomplete="off"
          spellcheck="false"
          placeholder="输入 xAI API Key（可选，xai-...）"
        />
        <div class="grok-pop-actions">
          <button type="button" class="cbtn cbtn-cyan grok-save-btn ui-interactive">保存启用</button>
          <button type="button" class="cbtn cbtn-navy grok-clear-btn ui-interactive">清除离线</button>
        </div>
      </div>

      <div class="menu-hero">
        <div class="hero-brand">
          <span class="svg-ico hero-emblem">${ICONS.tankEmblem}</span>
          <div class="hero-titles">
            <h1 class="hero-cn">萌坦大战</h1>
            <div class="hero-en-ribbon">TANK BATTLE 3D</div>
          </div>
        </div>
      </div>
    </div>

    <div class="menu-bottom">
      <div class="stage-strip-header comic-text">选择战场 · SELECT STAGE</div>
      <div class="stage-grid"></div>
      <div class="menu-cta-row">
        <button type="button" class="cbtn cbtn-gold cta-sheen play-cta ui-interactive">
          <span class="play-cta-main">
            <span class="svg-ico">${ICONS.play}</span>
            <span>开始战斗 · PLAY</span>
          </span>
          <span class="play-cta-sub"></span>
        </button>
      </div>
    </div>
  </div>

  <!-- ================= BETWEEN-STAGE UPGRADE MODAL ================= -->
  <div class="modal-backdrop upgrade-backdrop ui-interactive">
    <div class="modal-card">
      <div class="modal-ribbon gold">关卡完成! STAGE CLEAR</div>
      <div class="result-stars upgrade-stars"></div>
      <div class="result-stats upgrade-stats"></div>
      <div class="upgrade-prompt">选择一项战车强化 · CHOOSE AN UPGRADE</div>
      <div class="upgrade-grid"></div>
      <div class="modal-actions">
        <button type="button" class="cbtn cbtn-cyan ui-interactive upgrade-continue-btn">
          <span class="svg-ico">${ICONS.play}</span>
          <span>进入下一关</span>
        </button>
      </div>
    </div>
  </div>

  <!-- ================= VICTORY / DEFEAT MODAL ================= -->
  <div class="modal-backdrop result-backdrop ui-interactive">
    <div class="modal-card">
      <div class="modal-ribbon gold result-ribbon"></div>
      <div class="modal-sub result-sub"></div>
      <div class="result-stars result-stars-slot"></div>
      <div class="result-stats result-stats-slot"></div>
      <div class="modal-actions">
        <button type="button" class="cbtn cbtn-gold cta-sheen ui-interactive result-primary-btn">
          <span class="svg-ico">${ICONS.replay}</span>
          <span>重新挑战</span>
        </button>
        <button type="button" class="cbtn cbtn-navy ui-interactive result-menu-btn">
          <span class="svg-ico">${ICONS.home}</span>
          <span>主菜单 · MENU</span>
        </button>
      </div>
    </div>
  </div>

  <!-- ================= PAUSE MODAL ================= -->
  <div class="modal-backdrop pause-backdrop ui-interactive">
    <div class="modal-card compact">
      <div class="modal-ribbon cyan">游戏暂停 · PAUSED</div>
      <div class="pause-stack">
        <button type="button" class="cbtn cbtn-green cta-sheen ui-interactive pause-resume-btn">
          <span class="svg-ico">${ICONS.play}</span>
          <span>继续战斗 · RESUME</span>
        </button>
        <div class="pause-row-pair">
          <button type="button" class="cbtn cbtn-cyan ui-interactive pause-cam-btn">
            <span class="svg-ico">${ICONS.cam3p}</span>
            <span>3P 视角</span>
          </button>
          <button type="button" class="cbtn cbtn-navy ui-interactive pause-mute-btn">
            <span class="svg-ico">${ICONS.soundOn}</span>
            <span>音效: 开启</span>
          </button>
        </div>
        <button type="button" class="cbtn cbtn-gold ui-interactive pause-retry-btn">
          <span class="svg-ico">${ICONS.replay}</span>
          <span>重玩本关 · RESTART</span>
        </button>
        <button type="button" class="cbtn cbtn-red ui-interactive pause-menu-btn">
          <span class="svg-ico">${ICONS.home}</span>
          <span>返回主菜单 · MENU</span>
        </button>
      </div>
    </div>
  </div>
`;
