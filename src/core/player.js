import * as THREE from 'three';

const EYE_STAND = 1.58;
const EYE_CROUCH = 0.98;

/**
 * First-person player: capsule character controller, sprint / crouch, head bob,
 * footsteps with surface detection, and a shadow-casting flashlight.
 */
export class Player {
  constructor(game, start) {
    this.game = game;
    this.physics = game.physics;
    this.camera = game.camera;
    this.enabled = true;
    this.position = new THREE.Vector3(start.x, start.y, start.z);
    this.velocity = new THREE.Vector3();
    this.yaw = start.yaw ?? 0;
    this.pitch = 0;
    this.vy = 0;
    this.grounded = false;
    this.speedWalk = 2.45;
    this.speedSprint = 4.25;
    this.speedCrouch = 1.25;
    this.crouching = false;
    this.sprinting = false;
    this.bob = 0;
    this.bobAmount = 0;
    this.eyeY = EYE_STAND;
    this.stepPhase = 0;
    this.shake = 0;
    this.roll = 0;
    this.flashlightOn = false;
    this.flashlightFlicker = 0;
    this.footstepTimer = 0;
    this.surface = 'wood';
    this.landDip = 0;
    this.headBobEnabled = true;

    // the capsule body origin sits at its centre: keep `position` as the feet
    this.capsuleOffset = 0.30 + 0.55; // radius + half-height
    const char = this.physics.createCharacter({ x: start.x, y: start.y + this.capsuleOffset + 0.05, z: start.z });
    this.char = char;

    // flashlight
    const spot = new THREE.SpotLight(0xfff0d0, 0, 30, Math.PI / 6.5, 0.5, 1.15);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0025;
    spot.shadow.camera.near = 0.2;
    spot.shadow.camera.far = 26;
    spot.visible = false;
    game.scene.add(spot);
    game.scene.add(spot.target);
    this.flashlight = spot;

    // a soft personal light so the player is never fully blind
    const fill = new THREE.PointLight(0x9fb0c8, 1.4, 7, 2);
    fill.position.set(0, 0, 0);
    game.scene.add(fill);
    this.fill = fill;

    this.applyCamera();
  }

  get eyePosition() {
    return new THREE.Vector3(this.position.x, this.position.y + this.eyeY, this.position.z);
  }

  setPosition(p, yaw) {
    this.position.set(p.x, p.y, p.z);
    this.char.body.setTranslation({ x: p.x, y: p.y + this.capsuleOffset + 0.02, z: p.z }, true);
    if (yaw !== undefined) this.yaw = yaw;
    this.applyCamera();
  }

  setFlashlight(on) {
    this.flashlightOn = on;
    this.flashlight.visible = on && this.game.engine.quality.flashlightShadow !== false;
    this.flashlight.intensity = on ? 60 : 0;
    this.game.audio.play('switch', { volume: 0.7 });
    this.game.ui.setFlashIcon(on);
    this.game.touchUI?.syncFlash(on);
  }

  toggleFlashlight() { this.setFlashlight(!this.flashlightOn); }

  applyCamera() {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = this.roll;
    this.camera.position.set(this.position.x, this.position.y + this.eyeY + this.landDip, this.position.z);
  }

  update(dt, input) {
    if (!this.enabled) {
      this.applyCamera();
      return;
    }
    // ---- look ----
    const m = input.consumeMouse();
    const sens = 0.0021;
    this.yaw -= m.dx * sens;
    this.pitch -= m.dy * sens;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));

    // ---- crouch / sprint ----
    const wantCrouch = input.isDown('ControlLeft') || input.isDown('ControlRight');
    this.crouching = wantCrouch;
    this.sprinting = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const targetEye = this.crouching ? EYE_CROUCH : EYE_STAND;
    this.eyeY += (targetEye - this.eyeY) * Math.min(1, dt * 9);

    // ---- movement ----
    let ix = 0, iz = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) iz -= 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) iz += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) ix -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) ix += 1;

    // analog stick (touch): y is forward, so it maps to -z
    let stickMag = 0;
    if (input.stick) {
      stickMag = Math.hypot(input.stick.x, input.stick.y);
      if (stickMag > 0.08) { ix += input.stick.x; iz -= input.stick.y; }
      if (stickMag > 0.93 && !this.crouching) this.sprinting = true;
    }

    let mag = Math.hypot(ix, iz);
    if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }

    const baseSpeed = this.crouching ? this.speedCrouch : (this.sprinting ? this.speedSprint : this.speedWalk);
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // forward is -Z rotated by yaw
    // forward = (-sin yaw, 0, -cos yaw), right = (cos yaw, 0, -sin yaw)
    const wishX = (iz * sinY + ix * cosY) * baseSpeed * mag;
    const wishZ = (iz * cosY - ix * sinY) * baseSpeed * mag;

    const accel = this.grounded ? 15 : 5;
    this.velocity.x += (wishX - this.velocity.x) * Math.min(1, dt * accel);
    this.velocity.z += (wishZ - this.velocity.z) * Math.min(1, dt * accel);
    if (Math.abs(this.velocity.x) < 0.002) this.velocity.x = 0;
    if (Math.abs(this.velocity.z) < 0.002) this.velocity.z = 0;

    // ---- gravity ----
    this.vy -= 18.5 * dt;
    if (this.vy < -24) this.vy = -24;

    const desired = {
      x: this.velocity.x * dt,
      y: this.vy * dt,
      z: this.velocity.z * dt
    };
    const res = this.physics.moveCharacter(this.char, desired);
    this._dbg = { dt, desired: { ...desired }, m: { x: res.movement.x, y: res.movement.y, z: res.movement.z }, grounded: res.grounded, hits: res.hits };
    const t = this.char.body.translation();
    this.position.set(t.x, t.y - this.capsuleOffset, t.z);

    const wasGrounded = this.grounded;
    this.grounded = res.grounded;
    if (this.grounded) {
      if (!wasGrounded && this.vy < -4) {
        this.landDip = Math.max(-0.09, this.vy * 0.012);
        this.game.audio.play('foot_concrete', { volume: 0.7 });
      }
      this.vy = -1.2;
    } else if (res.movement.y > 0 && this.vy > 0) {
      this.vy = 0;
    }
    this.landDip += (0 - this.landDip) * Math.min(1, dt * 8);

    // ---- head bob & footsteps ----
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = horizSpeed > 0.35 && this.grounded;
    if (moving && this.headBobEnabled) {
      const freq = this.sprinting ? 9.2 : (this.crouching ? 4.0 : 6.4);
      this.stepPhase += dt * freq * Math.PI;
      this.bob = Math.sin(this.stepPhase) * (this.sprinting ? 0.052 : 0.032);
      this.bobAmount += (1 - this.bobAmount) * dt * 6;
    } else {
      this.bobAmount += (0 - this.bobAmount) * dt * 6;
      this.bob += (0 - this.bob) * dt * 6;
    }
    this.roll += ((-ix * 0.012) - this.roll) * Math.min(1, dt * 5);

    // footstep on each half cycle
    const stepIndex = Math.floor(this.stepPhase / Math.PI);
    if (stepIndex !== this._lastStep) {
      this._lastStep = stepIndex;
      if (moving) this.footstep();
    }

    // ---- surface detection by height ----
    this.surface = this.position.y < -2 ? 'concrete' : (this.position.y < 1.2 ? 'tile' : 'wood');

    // ---- camera ----
    this.camera.position.set(
      this.position.x + Math.cos(this.stepPhase * 0.5) * 0.012 * this.bobAmount,
      this.position.y + this.eyeY + this.bob + this.landDip,
      this.position.z + Math.sin(this.stepPhase * 0.5) * 0.01 * this.bobAmount
    );
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch + this.shake * (Math.random() - 0.5) * 0.02;
    this.camera.rotation.z = this.roll + this.shake * (Math.random() - 0.5) * 0.03;
    this.shake *= Math.max(0, 1 - dt * 3);

    // ---- flashlight follows the camera with a lag ----
    const eye = this.camera.position;
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    this.flashlight.position.set(eye.x + dir.x * 0.1, eye.y - 0.06, eye.z + dir.z * 0.1);
    this.flashlight.target.position.set(eye.x + dir.x * 8, eye.y + dir.y * 8, eye.z + dir.z * 8);
    this.flashlight.target.updateMatrixWorld();

    this.fill.position.copy(eye);

    // flashlight instability near the guest
    if (this.flashlightOn) {
      this.flashlightFlicker = Math.max(0, this.flashlightFlicker - dt * 1.5);
      const base = 60;
      const f = this.flashlightFlicker;
      this.flashlight.intensity = base * (1 - f * 0.75 * (0.5 + 0.5 * Math.sin(performance.now() * 0.04)));
    }
  }

  footstep() {
    const map = { wood: 'foot_wood', concrete: 'foot_concrete', tile: 'foot_tile' };
    this.game.audio.play(map[this.surface] || 'foot_wood', {
      volume: this.crouching ? 0.35 : (this.sprinting ? 1.0 : 0.75)
    });
  }

  addShake(v) { this.shake = Math.min(1.2, this.shake + v); }

  serialize() {
    return { x: this.position.x, y: this.position.y, z: this.position.z, yaw: this.yaw, pitch: this.pitch, flash: this.flashlightOn };
  }

  deserialize(d) {
    if (!d) return;
    this.setPosition({ x: d.x, y: d.y, z: d.z }, d.yaw ?? 0);
    this.pitch = d.pitch ?? 0;
    if (d.flash) this.setFlashlight(true);
  }
}
