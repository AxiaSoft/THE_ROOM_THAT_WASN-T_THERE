import * as THREE from 'three';

/**
 * Interaction: a centre-screen raycast against registered objects, with
 * contextual prompts and a locked/keyed state.
 */
export class Interaction {
  constructor(camera, input, ui, audio) {
    this.camera = camera;
    this.input = input;
    this.ui = ui;
    this.audio = audio;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 3.2;
    this.targets = [];
    this.entries = new Map();  // mesh -> entry
    this.current = null;
    this.enabled = true;
    this.holdingUI = false;
  }

  register(object, opts) {
    if (!object) return null;
    const entry = {
      object,
      label: opts.label || (() => 'Use'),
      onUse: opts.onUse || (() => {}),
      enabled: opts.enabled || (() => true),
      locked: opts.locked || (() => false),
      radius: opts.radius ?? 2.6,
      kind: opts.kind || 'default'
    };
    object.traverse((o) => {
      if (o.isMesh) {
        o.userData.ih = entry;
        this.targets.push(o);
      }
    });
    if (object.isMesh && !this.targets.includes(object)) {
      object.userData.ih = entry;
      this.targets.push(object);
    }
    this.entries.set(object, entry);
    return entry;
  }

  unregister(object) {
    if (!object) return;
    this.targets = this.targets.filter((m) => {
      if (m.userData.ih && m.userData.ih.object === object) { m.userData.ih = null; return false; }
      return true;
    });
    this.entries.delete(object);
  }

  clear() {
    this.targets = [];
    this.entries.clear();
    this.current = null;
  }

  update() {
    const wantUse = this.input.pressed('KeyE');   // always consumed, never queued
    if (!this.enabled || this.holdingUI) {
      this.ui.setPrompt(null);
      return;
    }
    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera);
    this.raycaster.far = 3.2;
    let hit = null;
    let best = Infinity;
    const intersects = this.raycaster.intersectObjects(this.targets, false);
    for (const it of intersects) {
      const e = it.object.userData.ih;
      if (!e) continue;
      if (!e.enabled()) continue;
      if (it.distance > e.radius) continue;
      if (it.distance < best) { best = it.distance; hit = { entry: e, distance: it.distance }; }
      break;
    }
    this.current = hit ? hit.entry : null;
    if (this.current) {
      const label = this.current.label();
      if (!label) { this.ui.setPrompt(null); this.current = null; return; }
      this.ui.setPrompt(label, this.current.locked());
      if (wantUse) {
        this.audio.play('ui_click', { volume: 0.5 });
        this.current.onUse();
      }
    } else {
      this.ui.setPrompt(null);
    }
  }
}
