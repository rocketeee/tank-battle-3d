import * as THREE from 'three';

const _parentQuat = new THREE.Quaternion();
const _camQuat = new THREE.Quaternion();

/** Crisp stylized billboard health bar floating above enemy tanks. */
export class HealthBar3D {
  group: THREE.Group;
  private fill: THREE.Mesh;
  private width: number;

  constructor(width = 1.25, color = 0x5be866) {
    this.width = width;
    this.group = new THREE.Group();

    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.14, 0.24),
      new THREE.MeshBasicMaterial({
        color: 0x111522,
        transparent: true,
        opacity: 0.86,
        depthTest: false,
        depthWrite: false,
      }),
    );
    frame.renderOrder = 997;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 0.04, 0.15),
      new THREE.MeshBasicMaterial({
        color: 0x262d40,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
        depthWrite: false,
      }),
    );
    bg.position.z = 0.001;
    bg.renderOrder = 998;

    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      depthTest: false,
      depthWrite: false,
    });
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.13), fillMat);
    this.fill.renderOrder = 999;
    this.fill.position.z = 0.002;
    this.group.add(frame, bg, this.fill);
  }

  set(ratio: number) {
    const r = Math.max(0, Math.min(1, ratio));
    this.fill.scale.x = r || 0.0001;
    this.fill.position.x = -(this.width * (1 - r)) / 2;
    const mat = this.fill.material as THREE.MeshBasicMaterial;
    mat.color.setHex(r > 0.5 ? 0x5be866 : r > 0.25 ? 0xffd54a : 0xff4747);
  }

  faceCamera(cam: THREE.Camera) {
    cam.getWorldQuaternion(_camQuat);
    if (this.group.parent) {
      this.group.parent.getWorldQuaternion(_parentQuat);
      this.group.quaternion.copy(_parentQuat).invert().multiply(_camQuat);
    } else {
      this.group.quaternion.copy(_camQuat);
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
  }
}

function textTexture(text: string, color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.font = '900 72px "Segoe UI", system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(14, 18, 32, 0.92)';
  ctx.strokeText(text, 160, 64);
  ctx.fillStyle = color;
  ctx.fillText(text, 160, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface FloatText {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  vy: number;
  baseScale: number;
}

/** Manager for rising/bouncing cartoon damage numbers & callouts ("CRIT!", "BOOM!"). */
export class FloatingTextManager {
  private scene: THREE.Scene;
  private items: FloatText[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawn(pos: THREE.Vector3, text: string, crit: boolean, colorOverride?: string) {
    const color = colorOverride ?? (crit ? '#ffe14d' : '#ffffff');
    const tex = textTexture(text, color);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const baseScale = crit ? 1.65 : 1.05;
    sprite.scale.set(baseScale * 1.25, baseScale * 0.5, 1);
    sprite.position.copy(pos);
    sprite.renderOrder = 1000;
    this.scene.add(sprite);
    this.items.push({
      sprite,
      life: crit ? 0.95 : 0.78,
      maxLife: crit ? 0.95 : 0.78,
      vy: crit ? 3.5 : 2.4,
      baseScale,
    });
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      const t = 1 - Math.max(0, it.life / it.maxLife);
      it.sprite.position.y += it.vy * (1 - t * 0.65) * dt;
      const pop = t < 0.16 ? 0.6 + (t / 0.16) * 0.62 : 1.22 - (t - 0.16) * 0.3;
      it.sprite.scale.set(it.baseScale * 1.25 * pop, it.baseScale * 0.5 * pop, 1);
      const mat = it.sprite.material as THREE.SpriteMaterial;
      mat.opacity = t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1;
      if (it.life <= 0) {
        this.scene.remove(it.sprite);
        mat.map?.dispose();
        mat.dispose();
        this.items.splice(i, 1);
      }
    }
  }
}
