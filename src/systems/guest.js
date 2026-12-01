import * as THREE from 'three';

/**
 * THE GUEST — a tall, quiet figure. It never chases. It waits in places where
 * the building's geometry is wrong, and it is gone the moment you stop looking
 * at it. Proximity and eye contact drive the audio/grade response.
 */
export class Guest {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.mode = 'vanish';        // 'vanish' | 'stay' | 'stare'
    this.lookedAwayTimer = 0;
    this.lookedAtTimer = 0;
    this.life = 0;
    this.maxLife = 26;
    this.position = new THREE.Vector3();
    this.facing = 0;
    this.dreadTarget = 0;
    this.dread = 0;
    this.despawnReason = null;
    this.onDespawn = null;
    this.blocking = false;

    this.group = new THREE.Group();
    this.group.visible = false;
    game.scene.add(this.group);
    this.build();
  }

  build() {
    const dark = new THREE.MeshStandardMaterial({
      color: 0x08080a, roughness: 0.94, metalness: 0.0
    });
    // robe / body: a lathe silhouette that reads as a person made of shadow
    const pts = [];
    const profile = [
      [0.00, 0.00], [0.20, 0.02], [0.24, 0.35], [0.21, 0.85],
      [0.17, 1.25], [0.19, 1.55], [0.15, 1.78], [0.10, 1.88], [0.00, 1.92]
    ];
    for (const [r, h] of profile) pts.push(new THREE.Vector2(r, h));
    const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), dark);
    body.castShadow = true;
    this.group.add(body);

    // head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), dark);
    head.scale.set(0.92, 1.18, 1.0);
    head.position.y = 2.02;
    this.group.add(head);

    // hollow face: a slightly lighter void
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0x14100e, roughness: 1, emissive: 0x0a0706, emissiveIntensity: 0.6 })
    );
    face.position.set(0, 2.02, 0.02);
    face.rotation.x = 0.2;
    this.group.add(face);

    // eyes: two faint points
    this.eyes = [];
    for (const ex of [-0.045, 0.045]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.011, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xd9d2c4, transparent: true, opacity: 0.75 })
      );
      eye.position.set(ex, 2.05, 0.108);
      this.group.add(eye);
      this.eyes.push(eye);
    }

    // arms, unnaturally long
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.95, 4, 8), dark);
      arm.position.set(side * 0.19, 1.28, 0.02);
      arm.rotation.z = side * 0.09;
      this.group.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), dark);
      hand.position.set(side * 0.235, 0.74, 0.05);
      this.group.add(hand);
    }

    this.bodyMesh = body;
    this.group.scale.setScalar(1.03);
  }

  spawn(pos, opts = {}) {
    this.position.set(pos.x, pos.y, pos.z);
    this.facing = opts.facing ?? 0;
    this.mode = opts.mode || 'vanish';
    this.life = 0;
    this.maxLife = opts.duration || 26;
    this.lookedAwayTimer = 0;
    this.lookedAtTimer = 0;
    this.despawnReason = null;
    this.onDespawn = opts.onDespawn || null;
    this.blocking = !!opts.blocking;
    this.stopAt = opts.stopAt ?? 2.6;
    this.active = true;
    this.group.visible = true;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facing;
    this.group.scale.setScalar(0.001);
    this.spawnTime = performance.now();
    this.game.audio.play('whisper', { ...pos, volume: 0.9 });
    if (opts.stinger !== false) this.game.audio.play('stinger', { volume: 0.5 });
  }

  despawn(reason = 'look', silent = false) {
    if (!this.active) return;
    this.active = false;
    this.despawnReason = reason;
    this.group.visible = false;
    if (!silent) {
      this.game.audio.play('whisper', {
        x: this.position.x, y: this.position.y + 1.4, z: this.position.z, volume: 0.85
      });
      if (reason === 'near') {
        this.game.audio.play('stinger', { volume: 0.8 });
        this.game.player.addShake(0.6);
      }
    }
    this.onDespawn?.(reason);
  }

  update(dt) {
    const game = this.game;
    if (!this.active) {
      this.dreadTarget = 0;
      this.dread += (0 - this.dread) * Math.min(1, dt * 2);
      return;
    }
    this.life += dt;
    const cam = game.camera;
    const camPos = cam.position;
    const toGuest = new THREE.Vector3().subVectors(this.position, camPos);
    toGuest.y += 1.6;
    const dist = toGuest.length();

    // visibility: is the figure inside the view cone, unobstructed?
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const dot = camDir.dot(toGuest.clone().normalize());
    const inView = dot > 0.62;
    const blocked = game.physics.ray(camPos, toGuest.clone().normalize(), Math.max(0.2, dist - 0.4));
    const visible = inView && !blocked && dist < 24;

    // grow in
    const t = Math.min(1, (performance.now() - this.spawnTime) / 700);
    this.group.scale.setScalar(1.03 * (0.86 + t * 0.14));

    // breathing sway
    this.group.position.y = this.position.y + Math.sin(performance.now() * 0.0011) * 0.012;
    this.group.rotation.y = this.facing + Math.sin(performance.now() * 0.0007) * 0.05;

    // eyes fade with distance
    for (const e of this.eyes) e.material.opacity = THREE.MathUtils.clamp(1.2 - dist / 16, 0.15, 0.8);

    // face the player slowly when staring
    if (this.mode === 'stay') {
      const target = Math.atan2(camPos.x - this.position.x, camPos.z - this.position.z);
      let d = target - this.group.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.group.rotation.y += d * Math.min(1, dt * 0.8);
    }

    if (dist < 12 && visible) {
      this.dreadTarget = THREE.MathUtils.clamp(1.2 - dist / 11, 0.1, 1);
    } else if (dist < 18) {
      this.dreadTarget = 0.22;
    } else {
      this.dreadTarget = 0;
    }
    this.dread += (this.dreadTarget - this.dread) * Math.min(1, dt * 2.4);

    game.audio.setHeartbeat(visible && dist < 8);

    // ---- behavioural rules ----
    if (this.mode === 'vanish') {
      if (visible) { this.lookedAtTimer += dt; this.lookedAwayTimer = 0; }
      else { this.lookedAwayTimer += dt; }
      if (this.lookedAwayTimer > 0.45 && this.lookedAtTimer > 0.12) this.despawn('look');
      if (dist < 1.5) this.despawn('near');
    } else if (this.mode === 'approach') {
      // drifts toward the player and stops at a polite, unbearable distance
      const stopAt = this.stopAt;
      if (dist > stopAt) {
        const dir = new THREE.Vector3().subVectors(camPos, this.position);
        dir.y = 0;
        const len = dir.length() || 1;
        dir.divideScalar(len);
        this.position.addScaledVector(dir, Math.min(0.52 * dt, Math.max(0, dist - stopAt)));
        this.group.position.x = this.position.x;
        this.group.position.z = this.position.z;
        this.facing = Math.atan2(camPos.x - this.position.x, camPos.z - this.position.z);
      }
      if (dist < 1.5) this.despawn('near');
      if (this.life > this.maxLife) this.despawn('timeout');
    } else if (this.mode === 'stare') {
      if (dist < 1.4) this.despawn('near');
      if (this.life > this.maxLife) this.despawn('timeout');
    }
    // 'stay' never despawns on its own
  }
}
