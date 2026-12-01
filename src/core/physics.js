import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
export { RAPIER };

/**
 * Rapier wrapper: static building geometry, kinematic doors, and a
 * kinematic capsule character controller with autostep + slope handling.
 */
export class Physics {
  constructor(game = null) {
    /* back-reference so world code (doors pushing the player aside) can reach
       the player/room without threading it through every call */
    this.game = game;
    this.world = null;
    this.ready = false;
    this.accumulator = 0;
    this.fixedStep = 1 / 60;
    this.bodies = [];
  }

  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -18.5, z: 0 });
    this.ready = true;
    return this;
  }

  step(dt) {
    if (!this.ready) return;
    this.accumulator += Math.min(dt, 0.1);
    let guard = 0;
    while (this.accumulator >= this.fixedStep && guard < 5) {
      this.world.step();
      this.accumulator -= this.fixedStep;
      guard++;
    }
  }

  /** Static box collider (no rigid body -> fixed). half = half extents. */
  addBox(pos, half, yaw = 0) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const desc = RAPIER.ColliderDesc.cuboid(
      Math.max(half.x, 0.005), Math.max(half.y, 0.005), Math.max(half.z, 0.005)
    )
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setFriction(0.85)
      .setRestitution(0.02);
    const col = this.world.createCollider(desc);
    this.bodies.push(col);
    if (!this.colliderInfo) this.colliderInfo = new Map();
    /* `half` alone describes an axis-aligned box; keep the yaw so build-time
       checks (door swing arcs) can ask the same question Rapier answers. */
    this.colliderInfo.set(col.handle, {
      pos, half, yaw,
      minY: pos.y - half.y,
      maxY: pos.y + half.y
    });
    return col;
  }

  addBoxQuat(pos, half, quat) {
    const desc = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
      .setFriction(0.8);
    return this.world.createCollider(desc);
  }

  /** Kinematic body suitable for door panels / moving props. */
  addKinematic(pos, half, yaw = 0) {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z)
    );
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const col = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0.7),
      body
    );
    body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    return { body, collider: col };
  }

  removeCollider(col) {
    if (!col) return;
    try { this.world.removeCollider(col, true); } catch (e) { /* already gone */ }
  }

  createCharacter(position) {
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(position.x, position.y, position.z);
    const body = this.world.createRigidBody(bodyDesc);
    const radius = 0.30;
    const halfHeight = 0.55; // capsule total height = 2*(0.55+0.30) = 1.7
    const colDesc = RAPIER.ColliderDesc.capsule(halfHeight, radius).setFriction(0.0);
    const collider = this.world.createCollider(colDesc, body);

    const controller = this.world.createCharacterController(0.02);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.enableAutostep(0.42, 0.22, true);
    controller.enableSnapToGround(0.45);
    controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((32 * Math.PI) / 180);
    controller.setApplyImpulsesToDynamicBodies(true);
    controller.setCharacterMass(78);

    return { body, collider, controller, radius, halfHeight };
  }

  /** Returns { movement:Vector3, grounded:boolean } */
  moveCharacter(char, desiredTranslation) {
    const c = char.controller;
    c.computeColliderMovement(char.collider, desiredTranslation);
    const m = c.computedMovement();
    const grounded = c.computedGrounded();
    const hits = [];
    const n = c.numComputedCollisions();
    for (let i = 0; i < n; i++) {
      const cc = c.computedCollision(i);
      if (!cc) continue;
      const col = cc.collider;
      const info = col && this.colliderInfo ? this.colliderInfo.get(col.handle) : null;
      hits.push({ h: col?.handle, info });
    }
    const t = char.body.translation();
    const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
    char.body.setNextKinematicTranslation(next);
    return { movement: new THREE.Vector3(m.x, m.y, m.z), grounded, hits };
  }

  /** Simple ray test against the physics world. */
  ray(origin, dir, maxToi = 40, ignoreCollider = null) {
    if (!this.ready) return null;
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRay(ray, maxToi, true, undefined, undefined, ignoreCollider || undefined);
    if (!hit) return null;
    return { distance: hit.timeOfImpact };
  }

  dispose() {
    try { this.world?.free(); } catch (e) { /* noop */ }
    this.ready = false;
  }
}
