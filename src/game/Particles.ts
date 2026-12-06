import * as THREE from 'three';

interface Effect {
  obj: THREE.Object3D;
  life: number;
  maxLife: number;
  update: (e: Effect, dt: number) => void;
}

// Shared reusable low-poly geometries for crisp 60fps mobile performance
const GEO_SPHERE = new THREE.SphereGeometry(1, 10, 8);
const GEO_BOX = new THREE.BoxGeometry(1, 1, 1);
const GEO_RING = new THREE.TorusGeometry(1, 0.12, 8, 28);
const GEO_CONE = new THREE.ConeGeometry(0.4, 1.0, 7);

/** Lightweight stylized cartoon VFX / particle manager with shared geometries. */
export class Particles {
  private scene: THREE.Scene;
  private effects: Effect[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private add(obj: THREE.Object3D, life: number, update: Effect['update']) {
    // Hard cap to guarantee 60fps on mobile devices even during huge chain explosions
    if (this.effects.length > 260) {
      const oldest = this.effects.shift()!;
      this.disposeEffect(oldest);
    }
    this.scene.add(obj);
    this.effects.push({ obj, life, maxLife: life, update });
  }

  /** Juicy stylized cartoon puff explosion: bright comic core + chunky fire clouds + smoke puffs + sparks + shock ring. */
  explosion(pos: THREE.Vector3, color = 0xff7b28, scale = 1) {
    // White-gold comic flash
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfff8cc,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const flash = new THREE.Mesh(GEO_SPHERE, flashMat);
    flash.position.copy(pos);
    flash.scale.setScalar(0.55 * scale);
    this.add(flash, 0.16, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.scale.setScalar((0.55 + t * 1.9) * scale);
      flashMat.opacity = 1 - t;
      e.life -= dt;
    });

    // Stylized chunky cartoon puff clouds (opaque-ish bright orange/yellow/white puffs expanding outward!)
    const puffColors = [0xff4520, color, 0xffd54a, 0xfff0b8];
    const puffCount = Math.min(10, Math.max(5, Math.round(6 * scale)));
    for (let i = 0; i < puffCount; i++) {
      const pColor = puffColors[i % puffColors.length];
      const pMat = new THREE.MeshStandardMaterial({
        color: pColor,
        emissive: pColor,
        emissiveIntensity: 0.65,
        roughness: 0.65,
        transparent: true,
        opacity: 0.96,
      });
      const puff = new THREE.Mesh(GEO_SPHERE, pMat);
      const a = (i / puffCount) * Math.PI * 2 + Math.random() * 0.5;
      const spd = (1.6 + Math.random() * 2.2) * scale;
      const vel = new THREE.Vector3(Math.cos(a) * spd, (1.2 + Math.random() * 2.0) * scale, Math.sin(a) * spd);
      puff.position.copy(pos);
      const baseR = (0.34 + Math.random() * 0.28) * scale;
      puff.scale.setScalar(baseR);
      this.add(puff, 0.42 + Math.random() * 0.22, (e, dt) => {
        const t = 1 - e.life / e.maxLife;
        e.obj.position.addScaledVector(vel, dt);
        vel.multiplyScalar(Math.pow(0.08, dt));
        const s = baseR * (1 + Math.sin(t * Math.PI * 0.85) * 1.45) * (1 - t * 0.45);
        e.obj.scale.setScalar(Math.max(0.01, s));
        pMat.opacity = 1 - t * t;
        e.life -= dt;
      });
    }

    // Soft cartoon smoke clouds rising after blast
    const smokeCount = Math.min(6, Math.max(3, Math.round(3.5 * scale)));
    for (let i = 0; i < smokeCount; i++) {
      const sMat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0x454954 : 0x626878,
        roughness: 0.95,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      });
      const smoke = new THREE.Mesh(GEO_SPHERE, sMat);
      smoke.position.set(
        pos.x + (Math.random() - 0.5) * 0.8 * scale,
        pos.y + 0.25,
        pos.z + (Math.random() - 0.5) * 0.8 * scale,
      );
      const drift = new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.8 + Math.random() * 1.4, (Math.random() - 0.5) * 1.5);
      const baseR = (0.42 + Math.random() * 0.26) * scale;
      this.add(smoke, 0.72 + Math.random() * 0.35, (e, dt) => {
        const t = 1 - e.life / e.maxLife;
        e.obj.position.addScaledVector(drift, dt);
        e.obj.scale.setScalar(baseR * (0.9 + t * 1.85));
        sMat.opacity = 0.68 * (1 - t);
        e.life -= dt;
      });
    }

    // Flying cartoon sparks/debris cubes
    const sparkCount = Math.min(12, Math.round(8 * scale));
    for (let i = 0; i < sparkCount; i++) {
      const spMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffe45e : 0xff7b28,
        transparent: true,
        opacity: 1,
      });
      const sp = new THREE.Mesh(GEO_BOX, spMat);
      sp.position.copy(pos);
      sp.scale.setScalar(0.14 * scale);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 9.5 * scale,
        (3.5 + Math.random() * 6.0) * scale,
        (Math.random() - 0.5) * 9.5 * scale,
      );
      this.add(sp, 0.45 + Math.random() * 0.3, (e, dt) => {
        vel.y -= 16 * dt;
        e.obj.position.addScaledVector(vel, dt);
        e.obj.rotation.x += 9 * dt;
        e.obj.rotation.y += 7 * dt;
        spMat.opacity = Math.max(0, e.life / e.maxLife);
        e.life -= dt;
      });
    }

    // Ground shockwave ring
    this.ring(new THREE.Vector3(pos.x, 0.08, pos.z), color, 2.8 * scale);
  }

  /** Wooden splinters / sandbag burst when a destructible crate or cover shatters. */
  debris(pos: THREE.Vector3, color = 0xc48b47, count = 10) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x8d5b28 : color,
        roughness: 0.78,
        transparent: true,
        opacity: 1,
      });
      const piece = new THREE.Mesh(GEO_BOX, mat);
      piece.position.set(
        pos.x + (Math.random() - 0.5) * 0.8,
        pos.y + 0.4 + Math.random() * 0.6,
        pos.z + (Math.random() - 0.5) * 0.8,
      );
      piece.scale.set(0.16 + Math.random() * 0.22, 0.1 + Math.random() * 0.12, 0.24 + Math.random() * 0.3);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 7.5, 3.2 + Math.random() * 4.5, (Math.random() - 0.5) * 7.5);
      this.add(piece, 0.55 + Math.random() * 0.3, (e, dt) => {
        vel.y -= 16 * dt;
        e.obj.position.addScaledVector(vel, dt);
        if (e.obj.position.y < 0.08) {
          e.obj.position.y = 0.08;
          vel.y *= -0.35;
          vel.x *= 0.6;
          vel.z *= 0.6;
        }
        e.obj.rotation.x += 8 * dt;
        e.obj.rotation.z += 6 * dt;
        const t = 1 - e.life / e.maxLife;
        if (t > 0.65) mat.opacity = (1 - t) / 0.35;
        e.life -= dt;
      });
    }
    this.ring(new THREE.Vector3(pos.x, 0.08, pos.z), color, 1.8);
  }

  /** Punchy muzzle flash: bright cartoon starburst + mini puff of cannon smoke. */
  muzzle(pos: THREE.Vector3, dir: THREE.Vector3, color = 0xffdf5a, scale = 1.0) {
    const spawnPos = pos.clone().addScaledVector(dir, 0.14);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xfff8cc,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glow = new THREE.Mesh(GEO_SPHERE, glowMat);
    glow.position.copy(spawnPos);
    glow.scale.setScalar(0.24 * scale);
    this.add(glow, 0.1, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.scale.setScalar((0.24 + t * 0.38) * scale);
      glowMat.opacity = 1 - t;
      e.life -= dt;
    });

    // Crisp cartoon cannon smoke puff moving briskly forward away from the barrel
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.9,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const puff = new THREE.Mesh(GEO_SPHERE, puffMat);
    puff.position.copy(spawnPos).addScaledVector(dir, 0.2);
    puff.scale.setScalar(0.14 * scale);
    const vel = dir.clone().multiplyScalar(5.5).add(new THREE.Vector3(0, 0.9, 0));
    this.add(puff, 0.24, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.position.addScaledVector(vel, dt);
      e.obj.scale.setScalar((0.14 + t * 0.24) * scale);
      puffMat.opacity = 0.48 * (1 - t);
      e.life -= dt;
    });

    // Quick sparks
    for (let i = 0; i < 4; i++) {
      const sMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const s = new THREE.Mesh(GEO_SPHERE, sMat);
      s.position.copy(spawnPos);
      s.scale.setScalar(0.065 * scale);
      const sv = dir
        .clone()
        .multiplyScalar(5.5 + Math.random() * 3.5)
        .add(new THREE.Vector3((Math.random() - 0.5) * 2.6, (Math.random() - 0.2) * 2.0, (Math.random() - 0.5) * 2.6));
      this.add(s, 0.15, (e, dt) => {
        e.obj.position.addScaledVector(sv, dt);
        sMat.opacity = Math.max(0, e.life / e.maxLife);
        e.life -= dt;
      });
    }
  }

  /** Glowing shell trail dot. */
  shellTrail(pos: THREE.Vector3, color: number, heavy: boolean) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(GEO_SPHERE, mat);
    m.position.copy(pos);
    const s0 = heavy ? 0.16 : 0.11;
    m.scale.setScalar(s0);
    this.add(m, heavy ? 0.22 : 0.16, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.scale.setScalar(s0 * (1 - t * 0.85));
      mat.opacity = 0.55 * (1 - t);
      e.life -= dt;
    });
  }

  /** Stylized tread dust puff behind moving tank tracks. */
  treadDust(pos: THREE.Vector3, tint = 0xdcd2be) {
    const mat = new THREE.MeshStandardMaterial({
      color: tint,
      roughness: 0.95,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const puff = new THREE.Mesh(GEO_SPHERE, mat);
    puff.position.set(pos.x, 0.15, pos.z);
    const s0 = 0.14 + Math.random() * 0.1;
    puff.scale.setScalar(s0);
    const drift = new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.55 + Math.random() * 0.4, (Math.random() - 0.5) * 0.7);
    this.add(puff, 0.38, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.position.addScaledVector(drift, dt);
      e.obj.scale.setScalar(s0 * (1 + t * 1.4));
      mat.opacity = 0.5 * (1 - t);
      e.life -= dt;
    });
  }

  /** Impact sparks; crit = golden comic flare, ricochet = cyan-white metallic spark. */
  hit(pos: THREE.Vector3, crit: boolean, colorOverride?: number) {
    const color = colorOverride ?? (crit ? 0xffdf4a : 0xff7b4a);
    const n = crit ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const pMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      });
      const p = new THREE.Mesh(GEO_SPHERE, pMat);
      p.position.copy(pos);
      p.scale.setScalar(crit ? 0.11 : 0.075);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * (crit ? 8 : 5),
        1.5 + Math.random() * (crit ? 5 : 3.2),
        (Math.random() - 0.5) * (crit ? 8 : 5),
      );
      this.add(p, 0.34, (e, dt) => {
        vel.y -= 10 * dt;
        e.obj.position.addScaledVector(vel, dt);
        pMat.opacity = Math.max(0, e.life / e.maxLife);
        e.life -= dt;
      });
    }
    if (crit) this.ring(pos.clone(), 0xffdf4a, 1.6);
  }

  /** Expanding shockwave ring on ground or impact. */
  ring(pos: THREE.Vector3, color = 0x67d2ff, maxR = 2.8) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(GEO_RING, mat);
    ring.position.set(pos.x, Math.max(0.08, pos.y), pos.z);
    ring.rotation.x = Math.PI / 2;
    ring.scale.setScalar(0.35);
    this.add(ring, 0.42, (e, dt) => {
      const t = 1 - e.life / e.maxLife;
      e.obj.scale.setScalar(0.35 + t * maxR);
      mat.opacity = 0.9 * (1 - t);
      e.life -= dt;
    });
  }

  /** Jet boost flames under the tank during a jump/hop. */
  jetFlame(pos: THREE.Vector3) {
    for (let i = 0; i < 4; i++) {
      const fMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x55d8ff : 0xffaa38,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const f = new THREE.Mesh(GEO_CONE, fMat);
      f.position.set(pos.x + (Math.random() - 0.5) * 0.7, pos.y, pos.z + (Math.random() - 0.5) * 0.7);
      f.rotation.x = Math.PI;
      f.scale.setScalar(0.45);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 1.4, -3.5 - Math.random() * 2, (Math.random() - 0.5) * 1.4);
      this.add(f, 0.24, (e, dt) => {
        const ratio = Math.max(0, e.life / e.maxLife);
        e.obj.position.addScaledVector(vel, dt);
        e.obj.scale.setScalar(0.45 * ratio);
        fMat.opacity = ratio;
        e.life -= dt;
      });
    }
  }

  /** Powerup pickup celebratory burst. */
  pickupBurst(pos: THREE.Vector3, color: number) {
    this.ring(new THREE.Vector3(pos.x, 0.12, pos.z), color, 2.4);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Mesh(GEO_SPHERE, m);
      sp.position.set(pos.x, pos.y + 0.4, pos.z);
      sp.scale.setScalar(0.11);
      const a = (i / 8) * Math.PI * 2;
      const vel = new THREE.Vector3(Math.cos(a) * 2.8, 3.2 + Math.random() * 1.5, Math.sin(a) * 2.8);
      this.add(sp, 0.45, (e, dt) => {
        e.obj.position.addScaledVector(vel, dt);
        m.opacity = Math.max(0, e.life / e.maxLife);
        e.life -= dt;
      });
    }
  }

  update(dt: number) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.update(e, dt);
      if (e.life <= 0) {
        this.disposeEffect(e);
        this.effects.splice(i, 1);
      }
    }
  }

  private disposeEffect(e: Effect) {
    this.scene.remove(e.obj);
    const mesh = e.obj as THREE.Mesh;
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
    else if (m) m.dispose();
  }
}
