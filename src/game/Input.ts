import * as THREE from 'three';
import { ControlEls } from './UIContract';

const UI_BLOCK_SELECTOR =
  '.ui-interactive, button, .btn, .bigbtn, .controls, .modal, .overlay, .hud-panel, .stage-card, .upgrade-card';

/**
 * Unified Desktop + Mobile Twin-Stick + 1P Look input controller.
 * - Left virtual joystick / WASD / Arrow keys -> `move` (screen-space: +x right, +y down)
 * - Right virtual aim stick (`aimStick`) -> `aimDir` + auto-fire when pushed past deadzone
 * - Right drag zone (`aimZone`) -> fallback drag-aim & 1P swipe look delta
 * - Desktop mouse -> 3P ground raycast (`pointerNDC`) & 1P relative look delta (`consumeLookDelta`)
 * - Hotkeys: Space/E = Jump shockwave, V = Toggle 1P/3P camera, Esc/P = Pause, M = Mute
 */
export class Input {
  move = new THREE.Vector2(0, 0);
  aimDir = new THREE.Vector2(0, 0);
  aimActive = false;
  aimAutoFire = false;
  fireBtnHeld = false;
  mouseFireHeld = false;

  // Desktop mouse aim
  pointerNDC = new THREE.Vector2(0, 0);
  mouseAiming = false;

  // Accumulated 1P look deltas (in pixels)
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private lastMouseX: number | null = null;
  private lastMouseY: number | null = null;

  // One-shot action queues
  private jumpQueued = false;
  private cameraToggleQueued = false;
  private pauseToggleQueued = false;
  private muteToggleQueued = false;

  private els: ControlEls;
  private keys = new Set<string>();

  private joyId: number | null = null;
  private joyCenter = new THREE.Vector2();
  private joyRadius = 56;

  private aimStickId: number | null = null;
  private aimStickCenter = new THREE.Vector2();
  private aimStickRadius = 52;

  private aimZoneId: number | null = null;
  private aimZoneStart = new THREE.Vector2();
  private aimZoneLast = new THREE.Vector2();

  constructor(els: ControlEls) {
    this.els = els;
    this.bindJoystick();
    this.bindAimStick();
    this.bindAimZone();
    this.bindButtons();
    this.bindKeyboard();
    this.bindMouse();
  }

  get fireHeld(): boolean {
    return this.fireBtnHeld || this.mouseFireHeld || this.aimAutoFire || this.keys.has('f');
  }

  /** Keyboard yaw turn helper for 1P mode (Q/ArrowLeft -> +1 left, ArrowRight -> -1 right). */
  get keyTurnYaw(): number {
    let t = 0;
    if (this.keys.has('q')) t += 1;
    return t;
  }

  consumeJump(): boolean {
    if (this.jumpQueued) {
      this.jumpQueued = false;
      return true;
    }
    return false;
  }

  consumeCameraToggle(): boolean {
    if (this.cameraToggleQueued) {
      this.cameraToggleQueued = false;
      return true;
    }
    return false;
  }

  consumePauseToggle(): boolean {
    if (this.pauseToggleQueued) {
      this.pauseToggleQueued = false;
      return true;
    }
    return false;
  }

  consumeMuteToggle(): boolean {
    if (this.muteToggleQueued) {
      this.muteToggleQueued = false;
      return true;
    }
    return false;
  }

  consumeLookDelta(): { dx: number; dy: number } {
    const res = { dx: this.lookDeltaX, dy: this.lookDeltaY };
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return res;
  }

  resetTransient() {
    this.fireBtnHeld = false;
    this.mouseFireHeld = false;
    this.aimAutoFire = false;
    this.aimActive = false;
    this.jumpQueued = false;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
  }

  private bindJoystick() {
    const { joystick, knob } = this.els;
    if (!joystick || !knob) return;
    const rectCenter = () => {
      const r = joystick.getBoundingClientRect();
      this.joyCenter.set(r.left + r.width / 2, r.top + r.height / 2);
      this.joyRadius = Math.max(24, r.width / 2 - 8);
    };
    joystick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.joyId = e.pointerId;
      try {
        joystick.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events without active pointer capture
      }
      rectCenter();
      this.updateJoystick(e.clientX, e.clientY, knob);
    });
    joystick.addEventListener('pointermove', (e) => {
      if (this.joyId !== e.pointerId) return;
      this.updateJoystick(e.clientX, e.clientY, knob);
    });
    const end = (e: PointerEvent) => {
      if (this.joyId !== e.pointerId) return;
      this.joyId = null;
      this.move.set(0, 0);
      knob.style.transform = 'translate(0px, 0px)';
    };
    joystick.addEventListener('pointerup', end);
    joystick.addEventListener('pointercancel', end);
  }

  private updateJoystick(cx: number, cy: number, knob: HTMLElement) {
    const dx = cx - this.joyCenter.x;
    const dy = cy - this.joyCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyRadius);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    knob.style.transform = `translate(${kx}px, ${ky}px)`;
    const nx = (Math.cos(ang) * clamped) / this.joyRadius;
    const ny = (Math.sin(ang) * clamped) / this.joyRadius;
    this.move.set(nx, ny);
  }

  private bindAimStick() {
    const { aimStick, aimKnob } = this.els;
    if (!aimStick || !aimKnob) return;
    const rectCenter = () => {
      const r = aimStick.getBoundingClientRect();
      this.aimStickCenter.set(r.left + r.width / 2, r.top + r.height / 2);
      this.aimStickRadius = Math.max(24, r.width / 2 - 8);
    };
    aimStick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.aimStickId = e.pointerId;
      try {
        aimStick.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      rectCenter();
      this.aimActive = true;
      this.mouseAiming = false;
      this.updateAimStick(e.clientX, e.clientY, aimKnob);
    });
    aimStick.addEventListener('pointermove', (e) => {
      if (this.aimStickId !== e.pointerId) return;
      this.updateAimStick(e.clientX, e.clientY, aimKnob);
    });
    const end = (e: PointerEvent) => {
      if (this.aimStickId !== e.pointerId) return;
      this.aimStickId = null;
      this.aimActive = false;
      this.aimAutoFire = false;
      this.aimDir.set(0, 0);
      aimKnob.style.transform = 'translate(0px, 0px)';
    };
    aimStick.addEventListener('pointerup', end);
    aimStick.addEventListener('pointercancel', end);
  }

  private updateAimStick(cx: number, cy: number, knob: HTMLElement) {
    const dx = cx - this.aimStickCenter.x;
    const dy = cy - this.aimStickCenter.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.aimStickRadius);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    knob.style.transform = `translate(${kx}px, ${ky}px)`;
    const norm = clamped / this.aimStickRadius;
    if (norm > 0.14) {
      this.aimDir.set(Math.cos(ang) * norm, Math.sin(ang) * norm);
      this.aimAutoFire = norm > 0.42;
    } else {
      this.aimDir.set(0, 0);
      this.aimAutoFire = false;
    }
  }

  private bindAimZone() {
    const { aimZone } = this.els;
    if (!aimZone) return;
    aimZone.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement | null)?.closest(UI_BLOCK_SELECTOR)) return;
      e.preventDefault();
      this.aimZoneId = e.pointerId;
      try {
        aimZone.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.aimZoneStart.set(e.clientX, e.clientY);
      this.aimZoneLast.set(e.clientX, e.clientY);
      this.aimActive = true;
      this.mouseAiming = false;
      this.aimDir.set(0, 0);
    });
    aimZone.addEventListener('pointermove', (e) => {
      if (this.aimZoneId !== e.pointerId) return;
      const stepDx = e.clientX - this.aimZoneLast.x;
      const stepDy = e.clientY - this.aimZoneLast.y;
      this.aimZoneLast.set(e.clientX, e.clientY);
      this.lookDeltaX += stepDx * 1.45;
      this.lookDeltaY += stepDy * 1.1;

      const dx = e.clientX - this.aimZoneStart.x;
      const dy = e.clientY - this.aimZoneStart.y;
      if (Math.hypot(dx, dy) > 8) this.aimDir.set(dx, dy).normalize();
    });
    const end = (e: PointerEvent) => {
      if (this.aimZoneId !== e.pointerId) return;
      this.aimZoneId = null;
      if (this.aimStickId === null) {
        this.aimActive = false;
        this.aimDir.set(0, 0);
      }
    };
    aimZone.addEventListener('pointerup', end);
    aimZone.addEventListener('pointercancel', end);
  }

  private bindButtons() {
    const { fireBtn, jumpBtn } = this.els;
    const press = (el: HTMLElement | undefined, down: () => void, up?: () => void) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('pressed');
        down();
      });
      const release = (e: Event) => {
        e.preventDefault();
        el.classList.remove('pressed');
        up?.();
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };
    press(
      fireBtn,
      () => {
        this.fireBtnHeld = true;
      },
      () => {
        this.fireBtnHeld = false;
      },
    );
    press(jumpBtn, () => {
      this.jumpQueued = true;
    });
  }

  private bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      const firstPress = !this.keys.has(k);
      this.keys.add(k);

      if (e.key === ' ' || (k === 'e' && firstPress)) {
        this.jumpQueued = true;
        if (e.key === ' ') e.preventDefault();
      } else if (k === 'v' && firstPress) {
        this.cameraToggleQueued = true;
      } else if ((e.key === 'Escape' || k === 'p') && firstPress) {
        this.pauseToggleQueued = true;
      } else if (k === 'm' && firstPress) {
        this.muteToggleQueued = true;
      }
      this.syncKeyboardMove();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      this.syncKeyboardMove();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.move.set(0, 0);
      this.resetTransient();
    });
  }

  private syncKeyboardMove() {
    let x = 0;
    let y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (x || y) {
      this.move.set(x, y).normalize();
    } else if (this.joyId === null) {
      this.move.set(0, 0);
    }
  }

  private bindMouse() {
    window.addEventListener('mousemove', (e) => {
      this.pointerNDC.set(
        (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1,
        -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1,
      );
      if (this.lastMouseX !== null && this.lastMouseY !== null) {
        const dx = typeof e.movementX === 'number' && Math.abs(e.movementX) > 0 ? e.movementX : e.clientX - this.lastMouseX;
        const dy = typeof e.movementY === 'number' && Math.abs(e.movementY) > 0 ? e.movementY : e.clientY - this.lastMouseY;
        this.lookDeltaX += dx;
        this.lookDeltaY += dy;
      }
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.mouseAiming = true;
    });
    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(UI_BLOCK_SELECTOR)) return;
      this.mouseFireHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFireHeld = false;
    });
  }
}
