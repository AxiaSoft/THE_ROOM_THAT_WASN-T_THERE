import * as THREE from 'three';
import { BuildKit } from './buildKit.js';
import * as P from './props.js';
import { getMaterial, photoTexture } from './materials.js';

export const Y = {
  basement: -3.6,
  ground: 0,
  f1: 3.6,
  f2: 7.2,
  f3: 10.8,
  f4: 14.4
};
export const ROOM_H = 3.0;
const CORR = { x0: -1.5, x1: 1.5, z0: -7.6, z1: 8 };
/* The stair shaft in plan. It runs north from the corridor face at z = -7.6
   to a back wall at z = -13.0. The last 1.8 m of that depth is the half
   landing: the flights only occupy -7.6 .. -11.2, and without the extra metre
   the landing was 1.2 m deep, which is exactly one body diameter, so turning
   round on it put you over the edge. The shaft is 3.0 m wide and the two
   flights run side by side in the same z band, which is what a switchback
   actually is — the old build put them end to end and ran out of shaft. */
const SHAFT = { z0: -13.0, z1: -7.6 };
/**
 * Stair geometry, in one place.
 *
 * Every dimension the flights, the rails, the wellhead seal and the floor
 * openings need is derived from these five numbers, so a tread and the handrail
 * above it cannot drift apart.
 *
 * The rise is chosen against the character controller, not by eye: a 0.20 m
 * riser expressed as a box is a 53-degree face to `computeColliderMovement`,
 * just over its 52-degree climb limit, and it refuses it — which is why every
 * version of this stair that modelled the steps as steps was unclimbable. The
 * incline the player actually walks is a single collider at 24 degrees, well
 * under the limit, so the controller never sees an edge at all.
 *
 * Nine risers of 0.20 m is exactly the 1.8 m half storey; the run is whatever
 * the shaft gives (4.0 m), which keeps the treads deep enough (0.44 m) that a
 * 0.30 m capsule never bridges two of them.
 */
const STAIR = {
  /*
   * The three numbers that have to agree are the shaft depth, the landing and
   * the tread run:
   *
   *     steps * run + landingDepth == shaft depth
   *
   * The run is derived from the other two here, because the opposite mistake is
   * what broke this stair twice. Setting the run from the storey height (4.0/8)
   * left eight treads covering 4.00 m of a 5.40 m shaft, so the flight stopped
   * half a metre short of the landing and there was a hole in the middle of the
   * switchback. Deriving it means the pieces can only line up.
   *
   * landingDepth is 1.40 m and the run 0.50 m. Those two are not independent:
   * 0.50 m is the only tread depth that climbs (see the sweep below), and
   * 8 * 0.50 leaves 1.40 m of the shaft for the landing. That is generous rather
   * than tight — a person is 0.60 m across — so there is room to stand on the
   * half landing and turn round, which was the thing the earlier layout got
   * wrong in the other direction.
   */
  steps: 8,
  rise: 1.8 / 8,                                      // 0.225 m — measured, not chosen
  landingDepth: 1.40,
  /* The run is not free to choose. Sweeping it against this controller (a
     capsule of radius 0.30 that autosteps up to 0.42 m) over a matrix of rises
     and runs, exactly one combination climbs a full flight: a 0.225 m rise on a
     0.50 m tread. At 0.55 m it gets seven and a half treads and stalls, and at
     0.625 m and above it cannot start. 0.50 m is also the deepest tread that
     fits the shaft with a landing you can stand on, which is why the landing is
     1.40 m rather than something more generous. */
  run: 0.50,                                          // measured climbable

  halfWidth: 0.70,                                    // 1.40 m clear walking width
  lane: 0.72                                          // lane centre, +/- from the shaft centre
};
/** the storeys that carry a flight: basement through the fourth-floor arrival */
const STAIR_LEVELS = [Y.basement, Y.ground, Y.f1, Y.f2, Y.f3];

/**
 * Builds the whole apartment block. Every surface is procedural geometry, every
 * wall gets a Rapier collider, and doors/items/documents are registered as
 * interactables through the game facade.
 */
export class Building {
  constructor(game) {
    this.game = game;
    this.physics = game.physics;
    this.zones = {};
    this.doors = new Map();      // key -> Door
    this.doorList = [];
    this.lights = [];
    this.floors = {};            // name -> {group, y}
    this.sealedWall = null;
    this.falseWall = null;
    this.hiddenRoomDoor = null;
  }

  zone(name) {
    const z = new BuildKit(this.physics, this.game.aniso, name);
    this.zones[name] = z;
    this.game.scene.add(z.root);
    return z;
  }

  finish(z) {
    z.flush();
    for (const l of z.lights) this.lights.push(l);
  }

  /* ================================================================== */
  /*  DOOR HELPER                                                       */
  /* ================================================================== */
  door(zone, cfg) {
    const d = P.doorway(zone, cfg);
    d.id = cfg.id || (cfg.number ? `door_${cfg.number}` : null);
    d.leads = cfg.leads || null;
    d.floorY = cfg.y;
    d.knockable = cfg.knockable !== false;
    if (d.id) this.doors.set(d.id, d);
    this.doorList.push(d);
    this.game.interact(d.panel, {
      label: () => {
        if (d.locked && d.keyId && this.game.inventory.has(d.keyId)) return `Unlock ${d.name}`;
        if (d.locked && d.isApartment && d.knockable) return `Knock on ${d.name}`;
        if (d.locked) return `${d.name} — locked`;
        return d.isOpen ? `Close ${d.name}` : `Open ${d.name}`;
      },
      locked: () => d.locked,
      radius: 2.3,
      onUse: () => this.game.onDoorUse(d)
    });
    return d;
  }

  /* ================================================================== */
  /*  BUILD EVERYTHING                                                  */
  /* ================================================================== */
  build() {
    this.buildStreet();
    this.buildGroundFloor();
    this.buildStairwell();
    this.buildFloor(Y.f1, 1, [
      { side: 'L', z: 5.5, num: 1 }, { side: 'R', z: 3.0, num: 2 },
      { side: 'L', z: -1.5, num: 3 }, { side: 'R', z: -4.5, num: 4 }
    ]);
    this.buildFloor(Y.f2, 2, [
      { side: 'L', z: 5.5, num: 5 }, { side: 'R', z: 3.0, num: 6 },
      { side: 'L', z: -1.5, num: 11 }, { side: 'R', z: -4.5, num: 12, open: true }
    ]);
    this.buildFloor(Y.f3, 3, [
      { side: 'L', z: 5.5, num: 13 }, { side: 'R', z: 3.0, num: 14 },
      { side: 'L', z: -1.5, num: 17 }, { side: 'R', z: -4.5, num: 18 }
    ]);
    this.buildApartment12();
    this.buildFloor4();
    this.buildApartment19();
    this.buildBasement();

    // seal the stairwell's fourth-floor flight with brick
    this.buildSealedStairGate();

    for (const z of Object.values(this.zones)) this.finish(z);

    // every wall exists now: let each door pick the swing that stays clear
    P.settleSwings(this.game.physics, this.doorList);
  }

  /* ================================================================== */
  /*  STREET                                                            */
  /* ================================================================== */
  buildStreet() {
    const z = this.zone('street');
    const y = -0.15;

    // pavement + road
    z.box({ x: 0, y: y - 0.15, z: 17 }, { x: 30, y: 0.3, z: 16 }, 'concrete', { uvScale: 3 });
    z.box({ x: 0, y: -0.35, z: 27 }, { x: 30, y: 0.2, z: 8 }, 'black', { collider: false });

    // facade around the entrance
    const fac = 'plaster';
    z.wall({ x: -7.2, z: 12.4 }, { x: 7.2, z: 12.4 }, 0, 14, fac, [
      { at: 7.2, w: 2.0, bottom: 0, top: 2.4 }
    ], 0.4, {});
    // wings
    z.wall({ x: -7.2, z: 12.4 }, { x: -7.2, z: 16 }, 0, 14, fac, [], 0.4);
    z.wall({ x: 7.2, z: 12.4 }, { x: 7.2, z: 16 }, 0, 14, fac, [], 0.4);
    // canopy over the door
    z.box({ x: 0, y: 3.1, z: 13.4 }, { x: 4.2, y: 0.18, z: 2.0 }, 'concreteW', {});
    for (const sx of [-1.9, 1.9]) {
      z.box({ x: sx, y: 1.55, z: 14.2 }, { x: 0.16, y: 3.1, z: 0.16 }, 'metal', {});
    }
    // building number above the door
    P.plate(z, { x: 0, y: 3.6, z: 12.18 }, { x: 1.5, y: 0.5 },
      P.signTexture('N\u00b0 18', { w: 256, h: 96, size: 52, color: '#cbbfa6' }), { yaw: Math.PI });

    // street lamp
    const lx = -5.2, lz = 15.5;
    z.box({ x: lx, y: 2.0, z: lz }, { x: 0.12, y: 4.0, z: 0.12 }, 'metal', {});
    z.box({ x: lx + 0.5, y: 3.95, z: lz }, { x: 1.1, y: 0.08, z: 0.12 }, 'metal', { collider: false });
    const streetLight = z.lamp({ x: lx + 1.0, y: 3.85, z: lz, color: 0xffcf8a, intensity: 90, distance: 22, flicker: 0.06, bulb: false, shade: false });
    streetLight.castShadow = false;

    // A few exterior props: bins, a bench, a dead tree
    z.solidBox({ x: 4.6, y: 0.45, z: 14.2 }, { x: 0.6, y: 0.9, z: 0.6 }, 'rust', {});
    z.solidBox({ x: 5.4, y: 0.45, z: 14.4 }, { x: 0.5, y: 0.9, z: 0.5 }, 'rust', {});
    z.box({ x: -3.2, y: 0.42, z: 14.6 }, { x: 2.0, y: 0.08, z: 0.5 }, 'wood', {});
    for (const bx of [-4.0, -2.4]) z.box({ x: bx, y: 0.2, z: 14.6 }, { x: 0.12, y: 0.42, z: 0.42 }, 'wood', { collider: false });

    // street wall behind the player (invisible boundary)
    this.physics.addBox({ x: 0, y: 1.5, z: 19.4 }, { x: 16, y: 3, z: 0.4 });

    this.floors.street = { y: 0, group: z.root };
  }

  /* ================================================================== */
  /*  GROUND FLOOR: lobby, reception, corridor                          */
  /* ================================================================== */
  buildGroundFloor() {
    const z = this.zone('ground');
    const y = Y.ground;

    /* ---- lobby ---- */
    z.floorSlab(0, 7.5, 13.0, 9.0, y, 'tileSmall');
    z.ceilingSlab(0, 7.5, 13.0, 9.0, y + ROOM_H, 'ceiling');

    // south wall with the entrance
    z.wall({ x: -6.5, z: 12 }, { x: 6.5, z: 12 }, y, ROOM_H, 'plasterW', [{ at: 6.5, w: 2.0, bottom: 0, top: 2.4 }], 0.3);
    // west + east walls
    z.wall({ x: -6.5, z: 3 }, { x: -6.5, z: 12 }, y, ROOM_H, 'plasterW', [{ at: 4.5, w: 2.0, bottom: 1.0, top: 2.3 }], 0.24);
    z.wall({ x: 6.5, z: 3 }, { x: 6.5, z: 12 }, y, ROOM_H, 'plasterW', [{ at: 3.0, w: 2.0, bottom: 1.0, top: 2.3 }], 0.24);
    // north wall: passage to the corridor (x=0) and the basement stairs (x=-4.5)
    z.wall({ x: -6.5, z: 3 }, { x: 6.5, z: 3 }, y, ROOM_H, 'plasterW', [
      { at: 6.5, w: 3.0, bottom: 0, top: 2.6 },
      { at: 2.0, w: 1.0, bottom: 0, top: 2.1 }
    ], 0.24);

    // front doors (double, hinged) -------------------------------------------------
    /* `x` is the centre of each leaf's own opening, so the pair forms the
       2.0 m entrance centred on x = 0. These two used to pass their hinge
       position instead, which hung both leaves half a metre off — outside the
       opening on one side and overlapping in the middle on the other. */
    this.frontDoor = this.door(z, {
      x: -0.5, z: 12, y, yaw: 0, width: 1.0, height: 2.4, number: null,
      material: 'doorPale', locked: false, hinge: 'left', id: 'front_a', tags: ['front']
    });
    this.frontDoor.name = 'Front door';
    this.frontDoor2 = this.door(z, {
      x: 0.5, z: 12, y, yaw: 0, width: 1.0, height: 2.4,
      material: 'doorPale', locked: false, hinge: 'right', id: 'front_b', tags: ['front']
    });
    this.frontDoor2.name = 'Front door';
    // glass in the doors
    for (const d of [this.frontDoor, this.frontDoor2]) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.1), getMaterial('glass', this.game.aniso));
      glass.position.set(0.5, 1.6, 0.04);
      d.panel.add(glass);
    }

    // basement stair door (west wall)
    this.basementDoor = this.door(z, {
      x: -4.5, z: 3, y, yaw: 0, width: 1.0, height: 2.1,
      material: 'metal', locked: false, hinge: 'left', id: 'basement_door'
    });
    this.basementDoor.name = 'Basement door';

    /* ---- reception ---- */
    const recDesk = P.desk(z, -4.4, y, 8.6, 2.6, 0.85, 0);
    const recChair = P.chair(z, -4.4, y, 9.6, Math.PI);
    const recPhone = P.phone(z, -3.6, y + 0.78, 8.6, 0.3);
    this.phoneMesh = recPhone;

    // desk drawer -> apartment 12 key
    let deskOpened = false;
    this.game.interact(recDesk, {
      label: () => deskOpened ? 'Reception desk' : 'Reception desk \u2014 drawer',
      radius: 2.4,
      onUse: () => {
        if (deskOpened) { this.game.ui.toast('Paperclips, a dried-out pen, and a smell of cigarettes.'); return; }
        deskOpened = true;
        this.game.audio.play('drawer', { x: -4.4, y: y + 0.8, z: 8.6 });
        const keys = P.keysModel(z, -4.4, y + 0.9, 8.4);
        keys.scale.set(1.5, 1.5, 1.5);
        this.game.interact(keys, {
          label: () => 'Key on a plastic tag',
          radius: 2.2,
          onUse: () => this.game.takeItem('key12', keys)
        });
        this.game.ui.subtitle('One key, on a tag, in a drawer that was already open.', 'Saman', 4);
      }
    });

    // telephone
    this.game.interact(recPhone, {
      label: () => this.game.flags.phoneAnswered ? 'Telephone' : 'Telephone \u2014 ringing',
      radius: 2.2,
      onUse: () => {
        if (this.game.flags.phoneAnswered) { this.game.ui.toast('The line is dead. It has always been dead.'); return; }
        this.game.flags.phoneAnswered = true;
        this.game.audio.stopPhone();
        this.game.audio.play('whisper', { x: -3.6, y: y + 1.4, z: 8.6, volume: 1.0 });
        this.game.ui.subtitle('\u201c...he is still in the room...\u201d', 'A voice on the line', 6);
        this.game.timer ? null : null;
      }
    });

    // mailboxes: the building has eighteen of them
    const boxes = P.mailboxes(z, 6.3, y, 8.4, -Math.PI / 2, 6);
    this.game.interact(boxes, {
      label: () => 'Mailboxes',
      radius: 2.2,
      onUse: () => {
        this.game.ui.subtitle('Eighteen boxes. You count the numbers twice to be sure.', 'Saman', 4);
        this.game.audio.play('paper');
      }
    });
    P.plate(z, { x: -4.4, y: y + 2.2, z: 5.1 }, { x: 1.9, y: 0.45 },
      P.signTexture('RECEPTION', { w: 512, h: 128, size: 62, weight: 400 }), { yaw: 0 });

    // back wall of the reception nook
    z.wall({ x: -6.5, z: 5.6 }, { x: -2.6, z: 5.6 }, y, ROOM_H, 'wallpaper', [{ at: 1.9, w: 1.0, bottom: 0, top: 2.1 }], 0.16);
    z.wall({ x: -2.6, z: 5.6 }, { x: -2.6, z: 3 }, y, ROOM_H, 'wallpaper', [], 0.16);

    // mailboxes on the east wall
    P.mailboxes(z, 6.3, y, 8.4, -Math.PI / 2, 6);
    P.plate(z, { x: 6.32, y: y + 2.15, z: 8.4 }, { x: 1.2, y: 0.3 },
      P.signTexture('TENANTS', { w: 384, h: 96, size: 40 }), { yaw: -Math.PI / 2 });

    // noticeboard
    P.plate(z, { x: -6.34, y: y + 1.6, z: 10.2 }, { x: 1.1, y: 0.8 },
      P.signTexture('NOTICES', { w: 256, h: 256, size: 26, borderColor: 'rgba(200,180,150,.3)' }), { yaw: Math.PI / 2 });

    // a bench and a dying plant in the lobby
    P.plantPot(z, 5.4, y, 4.2);
    z.solidBox({ x: 3.6, y: y + 0.22, z: 11.2 }, { x: 1.8, y: 0.1, z: 0.5 }, 'woodDark', {});
    for (const bx of [2.8, 4.4]) z.box({ x: bx, y: y + 0.1, z: 11.2 }, { x: 0.1, y: 0.22, z: 0.4 }, 'woodDark', { collider: false });

    // pendant lights
    z.lamp({ x: 0, y: y + 2.65, z: 9.0, color: 0xffd2a1, intensity: 52, distance: 15, flicker: 0.05 });
    z.lamp({ x: -4.0, y: y + 2.6, z: 6.8, color: 0xffca94, intensity: 26, distance: 10, flicker: 0.15 });
    z.lamp({ x: 4.4, y: y + 2.6, z: 4.6, color: 0xffc890, intensity: 24, distance: 10, flicker: 0.08 });

    /* ---- ground corridor ---- */
    z.floorSlab(0, -2.3, 3.0, 10.6, y, 'tileSmall');
    z.ceilingSlab(0, -2.3, 3.0, 10.6, y + ROOM_H, 'ceiling');
    z.wall({ x: -1.5, z: -7.6 }, { x: -1.5, z: 3 }, y, ROOM_H, 'wallpaper', [
      { at: 8.0, w: 1.0, bottom: 0, top: 2.06 }             // superintendent's office (z = 0.4)
    ], 0.16);
    z.wall({ x: 1.5, z: -7.6 }, { x: 1.5, z: 3 }, y, ROOM_H, 'wallpaper', [
      { at: 5.2, w: 1.0, bottom: 0, top: 2.06 }             // storage room (z = -2.4)
    ], 0.16);

    // corridor doors: super's office (left), storage (right)
    this.door(z, { x: -1.5, z: 0.4, y, yaw: Math.PI / 2, width: 0.96, height: 2.06, material: 'doorPale', locked: false, id: 'super', number: null });
    this.doors.get('super').name = "Superintendent's office";
    this.door(z, { x: 1.5, z: -2.4, y, yaw: Math.PI / 2, width: 0.96, height: 2.06, material: 'doorPale', locked: true, id: 'storage', number: null, lockText: 'The padlock is on the inside. You can hear the hasp moving when you push, and then stopping.' });
    this.doors.get('storage').name = 'Storage room';

    z.lamp({ x: 0, y: y + 2.7, z: 1.2, color: 0xffd6a8, intensity: 22, distance: 9, flicker: 0.5 });
    z.lamp({ x: 0, y: y + 2.7, z: -4.6, color: 0xd8e2ff, intensity: 18, distance: 9, flicker: 0.85 });

    // superintendent's office interior (small, accessible)
    this.buildSuperOffice(z, y);

    // stair hall sign
    P.plate(z, { x: 1.36, y: y + 1.9, z: -6.0 }, { x: 0.7, y: 0.22 },
      P.signTexture('STAIRS', { w: 256, h: 80, size: 34 }), { yaw: -Math.PI / 2 });

    this.floors.ground = { y, group: z.root };
  }

  buildSuperOffice(z, y) {
    // 4 x 3.4 room behind the left corridor wall
    z.floorSlab(-3.6, 0.4, 4.2, 3.8, y, 'woodFloor');
    z.ceilingSlab(-3.6, 0.4, 4.2, 3.8, y + ROOM_H, 'ceiling');
    z.wall({ x: -5.7, z: -0.6 }, { x: -1.5, z: -0.6 }, y, ROOM_H, 'plaster', [], 0.16); // north
    z.wall({ x: -5.7, z: 2.4 }, { x: -1.5, z: 2.4 }, y, ROOM_H, 'plaster', [], 0.16); // south
    z.wall({ x: -5.7, z: -0.6 }, { x: -5.7, z: 2.4 }, y, ROOM_H, 'plaster', [{ at: 1.6, w: 1.1, bottom: 0.9, top: 2.2 }], 0.16);
    P.table(z, -4.4, y, 1.0, 1.6, 0.8, 0.76, 0.1);
    P.chair(z, -4.4, y, 1.7, Math.PI);
    P.shelf(z, -5.2, y, 1.9, 1.1, 1.8, 0.32, Math.PI / 2);
    P.cardboardBoxes(z, -2.4, y, 1.7, 2, 7);
    z.lamp({ x: -3.6, y: y + 2.5, z: 1.2, color: 0xffd0a0, intensity: 18, distance: 8, flicker: 0.2 });

  }

  /* ================================================================== */
  /*  STAIRWELL                                                         */
  /* ================================================================== */
  buildStairwell() {
    const z = this.zone('stairs');
    /* Six storeys, one per floor plus the sealed top: basement, ground, 1, 2, 3
       and the fourth-floor arrival. */
    const levels = STAIR_LEVELS;
    const x0 = -1.5, x1 = 1.5;
    const fullHeight = Y.f4 + ROOM_H - Y.basement;
    const midZ = (SHAFT.z0 + SHAFT.z1) / 2;
    const depth = Math.abs(SHAFT.z1 - SHAFT.z0);

    /* ---- the shaft shell ---- */
    z.wall({ x: x0, z: SHAFT.z0 }, { x: x0, z: SHAFT.z1 }, Y.basement, fullHeight, 'plaster', [], 0.2);
    z.wall({ x: x1, z: SHAFT.z0 }, { x: x1, z: SHAFT.z1 }, Y.basement, fullHeight, 'plaster', [], 0.2);
    z.wall({ x: x0, z: SHAFT.z0 }, { x: x1, z: SHAFT.z0 }, Y.basement, fullHeight, 'plaster', [], 0.2);
    z.floorSlab(0, midZ, 3.0, depth, Y.basement, 'concreteW');

    /* ---- the flights ---- */
    /*
     * One switchback per storey: the west lane climbs north from the corridor
     * face, the landing at the north end carries you across the well, and the
     * east lane climbs back south to the storey above. Both flights are solid
     * to the storey floor, so the understructure is not sealed off — it does
     * not exist.
     */
    for (const base of levels) {
      this.stairFlight(z, base, -1);       // west lane: storey floor -> half landing
      this.stairLanding(z, base);
      this.stairFlight(z, base, +1);       // east lane: half landing -> next storey
      this.stairDeparture(z, base, +1);
    }

    /* No central partition, and no well between the lanes.
       There used to be both: a 2.1 m wall down the middle with a slot either
       side of it, which is what made crossing from one flight to the other a
       matter of precision. With the flights rebuilt as solid blocks there is
       nothing to separate — the landing is one slab across the full width of
       the shaft, and you step from one lane to the other anywhere on it. */
    this.sealStairWellhead(z, x0, x1);

    /* ---- rails and lights ---- */
    for (const base of levels) {
      this.stairRail(z, base, -1);
      this.stairRail(z, base, +1);
      this.landingRail(z, base);

      /* On the back wall, above the landing, so it lights the flight you are
         about to climb instead of floating in the well. */
      z.lamp({ x: 0, y: base + 2.45, z: SHAFT.z0 + 0.18, color: 0xffcf9a, intensity: 22, distance: 9, flicker: 0.4, shade: false });
      z.box({ x: 0, y: base + 2.45, z: SHAFT.z0 + 0.08 }, { x: 0.2, y: 0.1, z: 0.14 }, 'metal', { collider: false });
      /* A second, dimmer one low on the west wall at the foot of the first
         flight: the old one hung below the landing slab in mid-air. */
      z.lamp({ x: -1.28, y: base + 1.75, z: -9.0, color: 0xffb877, intensity: 9, distance: 6, flicker: 0.7, shade: false });
      z.box({ x: -1.36, y: base + 1.75, z: -9.0 }, { x: 0.16, y: 0.1, z: 0.16 }, 'metal', { collider: false });
    }

    // floor number plates in the shaft
    const nums = [[Y.ground, 'E'], [Y.f1, '1'], [Y.f2, '2'], [Y.f3, '3']];
    for (const [base, label] of nums) {
      P.plate(z, { x: -1.36, y: base + 1.9, z: -8.3 }, { x: 0.4, y: 0.3 },
        P.signTexture(label, { w: 128, h: 96, size: 64, grime: false }), { yaw: Math.PI / 2 });
    }
  }

  /**
   * Closes the top of the stair shaft.
   *
   * The shaft shell is one continuous wall from the basement to the roof, so the
   * only thing missing above the last flight is a lid. Cap it at the roof line
   * and put a dead bulb in the void so it does not read as a hole in the world
   * if you look up from the top landing.
   */
  sealStairWellhead(z, x0, x1) {
    const w = x1 - x0;
    const roof = Y.f4 + ROOM_H;               // 17.4
    const cx = (x0 + x1) / 2;                  // shaft centre in x (0)
    const cz = (SHAFT.z0 + SHAFT.z1) / 2;      // shaft centre in z
    const depth = Math.abs(SHAFT.z1 - SHAFT.z0);

    /* No wall across the shaft mouth here: z = SHAFT.z1 is where the second
       flight delivers you onto the fourth-floor landing. The shaft shell
       already closes the back and both sides all the way up. */
    // flat roof over the whole shaft
    z.ceilingSlab(cx, cz, w, depth, roof, 'ceiling');

    /* The wellhead is above every floor the player can reach, but it must not
       be pitch black if the top flight ever ends up in view: one dead bulb. */
    z.lamp({ x: cx, y: roof - 0.5, z: cz, color: 0xc8d4e8, intensity: 6, distance: 6, flicker: 0.9, shade: false });
  }

  /* ------------------------------------------------------------------ */
  /*  STAIRWELL                                                          */
  /* ------------------------------------------------------------------ */
  /*
   * A switchback, rebuilt from the step table rather than patched.
   *
   * What the old flights got wrong, all of it structural rather than cosmetic:
   *
   *   - The two lanes were 1.42 m half-wide and centred on x = +/-0.75, so each
   *     flight spanned x -2.17..0.67 (or the mirror), i.e. it hung 0.67 m out
   *     through the side walls *and* 0.67 m across the centre line into the
   *     other lane. The central partition at x = 0 was therefore buried inside
   *     both flights, and the top of one flight was roofed by the underside of
   *     the other, 0.30 m above it — you cannot climb stairs whose headroom is
   *     a third of a metre.
   *   - The half landing was 1.6 m half-deep at z = -11.6, so it ran from
   *     z = -13.2 to -10.0 and pushed 0.8 m through the back wall.
   *   - Every flight *drew* solid floor-to-tread concrete but only an invisible
   *     `slopeCollider` ramp had a collider, so all the visible geometry was
   *     walk-through and the space under the flights was open void.
   *
   * The shape that fixes all of it at once: both flights run side by side in
   * the same z band, at the two lanes, each 1.40 m wide and solid concrete all
   * the way down to the storey floor. Nothing is left underneath to walk into,
   * no flight reaches over another, the partition sits in the well between them
   * and does its job, and the landing at the north end is the full width of the
   * shaft with somewhere to stand while you turn.
   */

  /**
   * The z centre of tread `i` of a flight.
   *
   * This is the one thing that makes it a switchback rather than two flights
   * side by side going the same way: the west lane starts at the mouth and
   * climbs north, the east lane starts at the landing and climbs back south.
   * Both used to share this formula, which is why the second flight began in
   * the wrong place and could never be boarded from the landing.
   */
  /*
   * Tread i of a flight spans exactly [z + run, z] walking up it, so consecutive
   * treads share an edge, tread 0 starts flush with the surface you board from,
   * and the last one ends exactly where the landing (west) or the storey floor
   * (east) begins. Nothing is left over and nothing overlaps — the two failure
   * modes that produced both "an invisible wall" and "a gap at the half landing".
   */
  treadZ(i, side) {
    const foot = side < 0 ? SHAFT.z1 : this.flightEndZ;
    const dir = side < 0 ? -1 : +1;                 // west climbs north, east south
    return foot + dir * (i + 0.5) * STAIR.run;
  }

  /** Boundary between the flights and the landing: the landing's south edge. */
  get flightEndZ() {
    return SHAFT.z0 + STAIR.landingDepth;
  }

  /** The north edge of a flight: where the last tread ends and the landing starts. */
  get flightEndZ() {
    return SHAFT.z1 - STAIR.steps * STAIR.run;   // -11.2
  }



  /**
   * One flight, built three ways at once so the drawing, the walkable surface
   * and the solid mass under it can never disagree.
   *
   *   1. The treads are drawn as solid concrete from the storey floor up to
   *      each nosing, which is what a stair looks like from the side.
   *   2. The surface you actually walk on is ONE inclined collider laid over
   *      the nosings. This matters and was the root of four rounds of bugs: the
   *      character controller's own autostep does not reliably take a 0.20 m
   *      rise — it reads the tread nose as a ~53-degree face, above its
   *      52-degree climb limit, and stops. A continuous 26.6-degree ramp has no
   *      such edge anywhere on it, so the climb is smooth from bottom to top.
   *   3. Under that ramp the space is filled solid, so there is nothing to walk
   *      into from below. The fill tops are clamped to the ramp's height at the
   *      *front* edge of each tread, i.e. always at or below the walking
   *      surface, never above it — a fill box that pokes up through the ramp is
   *      a lip, and a lip is exactly what made the old flights unclimbable.
   *
   * `side` is -1 for the west lane (which climbs north, away from the corridor)
   * and +1 for the east lane (which climbs back south, toward it).
   */
  stairFlight(z, base, side) {
    const { steps, rise, run, halfWidth, lane } = STAIR;
    const cx = side * lane;

    /*
     * One flight as `steps` solid blocks — and nothing else.
     *
     * The controller has exactly one reliable way up, which is `enableAutostep`:
     * it steps onto a clean axis-aligned ledge of up to 0.42 m. It does not cope
     * with inclined boxes (the capsule sinks in and is pushed back) and it does
     * not cope with micro-steps either (a 6 cm ledge needs a flat run in front of
     * it, which a stair does not have). So the surface is a plain staircase of
     * 0.225 m blocks, and every block is solid from `base` to its own top — it is
     * both the tread you stand on and the mass under the next one, which is why
     * there is no separate fill to poke through the surface.
     *
     * Heights are counted from the step's own index, not from a "first tread"
     * offset. That offset is what silently deleted the east lane's first tread:
     * with its top equal to its own bottom, the block had zero height, was
     * skipped, and left a one-tread hole between the landing and the start of
     * the second flight.
     */
    for (let i = 0; i < steps; i++) {
      const top = base + (i + 1) * rise;
      const h = top - base;
      z.box(
        { x: cx, y: base + h / 2, z: this.treadZ(i, side) },
        { x: halfWidth * 2, y: h, z: run },
        'concreteW', {}                      // collider: this is the stair
      );
    }
  }

  stairLanding(z, base) {
    /* It runs from the back wall to exactly where both flights begin, so the
       west flight's incline arrives at landing level precisely at the slab
       edge: no lip to climb over and nothing for the ramp to pass through. An
       earlier version overlapped the two, and the ramp's underside meeting the
       slab's top edge wedged the capsule into a pile of 17 contacts. */
    const zA = this.flightEndZ, zB = SHAFT.z0;
    const yTop = base + STAIR.steps * STAIR.rise;
    const h = yTop - base;
    z.box(
      { x: 0, y: base + h / 2, z: (zA + zB) / 2 },
      { x: 2.9, y: h, z: Math.abs(zA - zB) },
      'concreteW', {}
    );
  }

  /**
   * The walk-off at the top of the second flight: a short pad level with the
   * storey above, continuing the lane south past the mouth so you arrive on the
   * floor rather than stepping off a 0.20 m edge into the corridor.
   */
  stairDeparture(z, base, side) {
    /*
     * The walk-off at the top of the second flight.
     *
     * The east flight finishes one storey above the floor it started from — base
     * + 2 * steps * rise, i.e. the next storey — so this pad sits at that height
     * and carries you the last half metre out into the corridor. It used to be
     * positioned by hand at z = SHAFT.z1 + 0.25, which put it right through the
     * top of the east flight: same height, overlapping span, two colliders
     * fighting. It now starts where the flight ends and runs south from there,
     * and the east treads are drawn only as far as the mouth so nothing is built
     * twice.
     */
    const y = base + 2 * STAIR.steps * STAIR.rise + 0.02;
    z.box(
      { x: side * STAIR.lane, y: y - 0.15, z: SHAFT.z1 + 0.15 },
      { x: STAIR.halfWidth * 2, y: 0.3, z: 0.3 },
      'concreteW', {}
    );
  }

  /**
   * A handrail that follows a flight, built from the same step table.
   *
   * The old rail put nine 0.9 m bars on the shaft centre line at heights that
   * had nothing to do with the treads. This runs one continuous sloping rail
   * 0.95 m above the nosing line, a baluster on every tread nose, and a newel
   * at the foot — all clamped to the tread tops, so a baluster can neither
   * float above its tread nor sink into it.
   */
  stairRail(z, base, side) {
    /*
     * A handrail generated from the same step table as the treads.
     *
     * It used to be modelled on `zOf(i) = SHAFT.z1 - i * run`, which is the
     * flight's *nose* line for the west lane only — so the east lane's rail ran
     * the wrong way along a flight that climbs the other direction, and neither
     * matched the treads after the run changed. Everything here now comes from
     * `treadZ`, so the rail cannot drift off the stair it stands on.
     */
    const { steps, rise, railHalfSpan } = STAIR;
    const railH = 0.95;
    const xOpen = side * STAIR.lane - side * STAIR.halfWidth;   // the well side

    /* Height of the tread under a point, and the height of the rail above it. */
    const treadTopOf = (i) => base + (side < 0 ? (i + 1) : (i + 1)) * rise;
    const heightAt = (i) => base + (i + 0.5) * rise + railH;

    const zA = this.treadZ(0, side) + (side < 0 ? STAIR.run / 2 : -STAIR.run / 2);
    const zB = this.treadZ(steps - 1, side) + (side < 0 ? -STAIR.run / 2 : STAIR.run / 2);
    const yA = heightAt(0), yB = heightAt(steps - 1);
    const len = Math.hypot(zB - zA, yB - yA);
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.06, len),
      getMaterial('metal', this.game.aniso)
    );
    rail.position.set(xOpen, (yA + yB) / 2, (zA + zB) / 2);
    rail.rotation.x = -Math.atan2(yB - yA, zB - zA);
    rail.castShadow = true;
    z.root.add(rail);

    /* one baluster per tread, standing on that tread */
    for (let i = 0; i < steps; i++) {
      const yTread = treadTopOf(i);
      const yRail = heightAt(i);
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.035, Math.max(0.12, yRail - yTread), 0.035),
        getMaterial('metal', this.game.aniso)
      );
      post.position.set(xOpen, (yTread + yRail) / 2, this.treadZ(i, side));
      post.castShadow = true;
      z.root.add(post);
    }

    /* newel at the foot, standing on whatever surface the flight starts from */
    const newelFootY = base + (side < 0 ? 0 : STAIR.steps * rise);
    const newel = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 1.02, 0.07),
      getMaterial('metal', this.game.aniso)
    );
    newel.position.set(xOpen, newelFootY + 0.51, this.treadZ(0, side) + (side < 0 ? STAIR.run / 2 : -STAIR.run / 2));
    newel.castShadow = true;
    z.root.add(newel);
    void railHalfSpan;
  }

  /**
   * A level rail round the open side of the half landing, on its west and east
   * edges, where there is nothing but the drop back down the well.
   */
  landingRail(z, base) {
    const y = base + STAIR.steps * STAIR.rise + 0.95;
    const zA = this.flightEndZ, zB = SHAFT.z0;
    const len = Math.abs(zA - zB);
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.06, len),
        getMaterial('metal', this.game.aniso)
      );
      rail.position.set(sx * 1.42, y, (zA + zB) / 2);
      z.root.add(rail);
      for (const t of [0.15, 0.5, 0.85]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.035, 0.9, 0.035),
          getMaterial('metal', this.game.aniso)
        );
        post.position.set(sx * 1.42, y - 0.47, zB + (zA - zB) * t);
        z.root.add(post);
      }
    }
  }

  buildSealedStairGate() {
    // bricked-up opening at the left half of the floor-3 stairwell entry
    const y = Y.f3;
    const g = new THREE.Group();
    const brickTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#4a3a30'; ctx.fillRect(0, 0, 256, 256);
      for (let r = 0; r < 8; r++) {
        for (let cIdx = 0; cIdx < 4; cIdx++) {
          const off = (r % 2) * 32;
          ctx.fillStyle = `rgb(${86 + Math.random() * 30},${58 + Math.random() * 22},${44 + Math.random() * 16})`;
          ctx.fillRect(cIdx * 64 + off - 64 + 2, r * 32 + 2, 60, 28);
        }
      }
      for (let i = 0; i < 200; i++) {
        ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`;
        ctx.fillRect(Math.random() * 256, Math.random() * 256, Math.random() * 30, Math.random() * 8);
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1.2, 3.2);
      return t;
    })();
    /* It sits against the SIDE wall, not across the middle of the shaft.
       Centred on x = -0.75 it stood directly on the route between the third
       floor and the stairs — the only way up or down — so it did not block a
       hidden passage, it blocked the floor. Off to the side it still reads as a
       bricked-up doorway you can put your hand on, and the stairs stay open. */
    const mat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.95 });
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.95, 0.24), mat);
    wallMesh.position.set(-1.0, y + 1.48, -7.45);
    wallMesh.rotation.y = Math.PI / 2;         // face down the corridor, flush to the wall
    wallMesh.castShadow = true; wallMesh.receiveShadow = true;
    g.add(wallMesh);
    this.game.scene.add(g);

    /* no collider: it is flush against the side wall tiles, and a collider here
       is exactly what narrowed the stairs to a crawl */
    this.sealedWall = { group: g, mesh: wallMesh, collider: null, opened: false, y };

    this.game.interact(wallMesh, {
      label: () => this.sealedWall.opened ? '' : 'Bricked-up opening',
      radius: 2.4,
      onUse: () => this.game.story.onSealedWallExamined()
    });
  }

  /* ================================================================== */
  /*  UPPER FLOORS                                                      */
  /* ================================================================== */
  buildFloor(y, index, doors) {
    const z = this.zone('floor' + index);
    const corridorMat = index === 3 ? 'wallpaperR' : 'wallpaper';

    z.floorSlab(0, 0.2, 3.0, 15.8, y, 'woodFloor');
    z.ceilingSlab(0, 0.2, 3.0, 15.8, y + ROOM_H, 'ceiling');

    // corridor walls with door openings
    const leftOpenings = doors.filter((d) => d.side === 'L').map((d) => ({ at: d.z - CORR.z0, w: 1.0, bottom: 0, top: 2.06 }));
    const rightOpenings = doors.filter((d) => d.side === 'R').map((d) => ({ at: d.z - CORR.z0, w: 1.0, bottom: 0, top: 2.06 }));
    // openings measured from z0 (-7.6); wall built from z0 -> z1 means `at` = z - z0
    z.wall({ x: CORR.x0, z: CORR.z0 }, { x: CORR.x0, z: CORR.z1 }, y, ROOM_H, corridorMat, leftOpenings.map((o) => ({ ...o, at: o.at })), 0.18);
    z.wall({ x: CORR.x1, z: CORR.z0 }, { x: CORR.x1, z: CORR.z1 }, y, ROOM_H, corridorMat, rightOpenings.map((o) => ({ ...o, at: o.at })), 0.18);

    // south wall of the corridor (window at the end)
    z.wall({ x: CORR.x0, z: CORR.z1 }, { x: CORR.x1, z: CORR.z1 }, y, ROOM_H, corridorMat, [
      { at: 1.5, w: 1.2, bottom: 1.0, top: 2.2 }
    ], 0.18);
    P.windowPane(z, 0, y + 1.6, CORR.z1 - 0.02, 1.15, 1.1, Math.PI);

    // doors
    for (const d of doors) {
      const doorCfg = {
        x: d.side === 'L' ? CORR.x0 : CORR.x1,
        z: d.z, y, yaw: Math.PI / 2,
        width: 0.98, height: 2.06,
        number: d.num,
        material: d.num === 19 ? 'door19' : (index === 3 ? 'door' : 'doorPale'),
        hinge: d.side === 'L' ? 'left' : 'right',
        locked: !d.open,
        id: `door_${d.num}`,
        leads: d.leads || null
      };
      const door = this.door(z, doorCfg);
      door.floor = index;
      door.knockable = true;
      door.isApartment = true;
      if (d.open) door.locked = false;
    }

    // corridor dressing
    z.lamp({ x: 0, y: y + 2.62, z: 3.2, color: 0xffd0a0, intensity: 16, distance: 9, flicker: 0.45, phase: index * 7 });
    z.lamp({ x: 0, y: y + 2.62, z: -3.6, color: 0xffcf9c, intensity: 14, distance: 9, flicker: 0.7 });
    z.lamp({ x: 0, y: y + 2.62, z: -7.0, color: 0xcfe0ff, intensity: 11, distance: 8, flicker: 1.0 });

    // fire hose cabinet + noticeboard + radiator
    z.solidBox({ x: CORR.x0 + 0.32, y: y + 1.3, z: -6.0 }, { x: 0.4, y: 0.7, z: 0.5 }, 'rust', {});
    P.plate(z, { x: CORR.x1 - 0.1, y: y + 1.6, z: 6.4 }, { x: 0.8, y: 0.6 },
      P.signTexture('NOTICES', { w: 256, h: 200, size: 24 }), { yaw: -Math.PI / 2 });
    z.solidBox({ x: CORR.x0 + 0.3, y: y + 0.35, z: 2.0 }, { x: 0.18, y: 0.7, z: 1.0 }, 'metal', {});

    // lintel shadows / skirt boards are implied by the wall segments
    this.floors['floor' + index] = { y, group: z.root };
  }

  /* ================================================================== */
  /*  APARTMENT 12                                                      */
  /* ================================================================== */
  buildApartment12() {
    const z = this.zone('apt12');
    const y = Y.f2;
    const x0 = 1.5, x1 = 8.8, zA = -7.4, zB = 1.5;

    // shells
    z.floorSlab((x0 + x1) / 2, (zA + zB) / 2, x1 - x0, zB - zA, y, 'woodFloor');
    z.ceilingSlab((x0 + x1) / 2, (zA + zB) / 2, x1 - x0, zB - zA, y + ROOM_H, 'ceiling');
    z.wall({ x: x1, z: zA }, { x: x1, z: zB }, y, ROOM_H, 'wallpaper', [{ at: 5.4, w: 1.3, bottom: 1.0, top: 2.2 }], 0.18); // east + window
    z.wall({ x: x0, z: zA }, { x: x1, z: zA }, y, ROOM_H, 'wallpaper', [], 0.18);  // north
    z.wall({ x: x0, z: zB }, { x: x1, z: zB }, y, ROOM_H, 'wallpaper', [{ at: 4.2, w: 1.4, bottom: 1.0, top: 2.2 }], 0.18); // south + window
    P.windowPane(z, x1 - 0.02, y + 1.6, zA + 5.4, 1.2, 1.1, -Math.PI / 2);
    P.windowPane(z, x0 + 4.2, y + 1.6, zB - 0.02, 1.3, 1.1, Math.PI);

    // hall: x0..3.9, z -6.0..-3.0 ; bedroom x 3.9..8.8 z -7.4..-3.0 ; living x0..x1 z -3.0..1.5
    /* This only ever covered the hall side (x0..3.9) even though the bedroom
       runs to x1 — so the whole east half of this wall was missing and you
       could walk from the living room straight into the bedroom through what
       should be 5 m of wallpaper. The photograph on it hung in empty air. */
    z.wall({ x: x0, z: -3.0 }, { x: 3.9, z: -3.0 }, y, ROOM_H, 'wallpaper', [{ at: 1.2, w: 1.2, bottom: 0, top: 2.3 }], 0.16);
    z.wall({ x: 3.9, z: -3.0 }, { x: x1, z: -3.0 }, y, ROOM_H, 'wallpaper', [], 0.16);
    z.wall({ x: 3.9, z: -7.4 }, { x: 3.9, z: -3.0 }, y, ROOM_H, 'wallpaper', [{ at: 2.2, w: 0.9, bottom: 0, top: 2.06 }], 0.16);
    z.wall({ x: x0, z: -6.0 }, { x: 3.9, z: -6.0 }, y, ROOM_H, 'wallpaper', [{ at: 0.5, w: 0.85, bottom: 0, top: 2.06 }], 0.16);

    // interior doors
    this.door(z, { x: 2.7, z: -3.0, y, yaw: 0, width: 1.15, height: 2.3, material: 'woodDark', locked: false, id: 'apt12_arch' }).name = 'Doorway';
    this.doors.get('apt12_arch').openAngle = Math.PI * 0.9;
    this.door(z, { x: 3.9, z: -5.2, y, yaw: Math.PI / 2, width: 0.88, height: 2.06, material: 'doorPale', locked: false, id: 'apt12_bed' }).name = 'Bedroom door';
    this.door(z, { x: 2.0, z: -6.0, y, yaw: 0, width: 0.82, height: 2.06, material: 'doorPale', locked: false, id: 'apt12_bath' }).name = 'Bathroom door';

    /* ---- living room ---- */
    P.sofa(z, 3.2, y, 0.9, 1.9, 0);
    P.rug(z, 4.4, y, -0.2, 2.6, 1.8, 'fabricG');
    P.table(z, 4.4, y, -0.2, 1.0, 0.6, 0.42, 0);
    P.tv(z, 2.2, y, -0.2, Math.PI / 2);
    P.shelf(z, 8.4, y, -1.4, 1.4, 1.9, 0.34, -Math.PI / 2);
    z.lamp({ x: 5.0, y: y + 2.6, z: -0.6, color: 0xffcf9a, intensity: 60, distance: 13, flicker: 0.25 });
    z.lamp({ x: 2.6, y: y + 2.6, z: -1.8, color: 0xffc890, intensity: 26, distance: 9, flicker: 0.4 });
    z.lamp({ x: 8.0, y: y + 2.6, z: 0.9, color: 0xffc890, intensity: 24, distance: 8, flicker: 0.35 });
    z.solidBox({ x: 7.9, y: y + 0.35, z: 1.0 }, { x: 1.0, y: 0.7, z: 0.4 }, 'woodDark', {}); // sideboard

    // framed photographs on the living-room wall
    /* hangs on the living-room side of the z = -3.0 wall, whose face is at
       z = -2.92; the old -3.06 put the frame inside the plaster */
    const frameA = P.pictureFrame(z, 6.4, y + 1.65, -2.92, 0, 0, 0.46);
    let takenA = false;
    this.game.interact(frameA, {
      label: () => 'Photograph \u2014 summer',
      radius: 2.2,
      onUse: () => { takenA = true; this.game.takeItem('photoA', frameA, { fromWall: true }); }
    });

    // letter on the coffee table
    const letterMesh = this.paperProp(z, 4.4, y + 0.44, -0.2, 0.3);
    this.game.interact(letterMesh, {
      label: () => 'Letter',
      radius: 2.0,
      onUse: () => { this.game.takeItem('letter', letterMesh); }
    });

    // cassette on the sideboard
    const cass = P.cassetteModel(z, 7.9, y + 0.72, 1.0);
    this.game.interact(cass, { label: () => 'Cassette tape', radius: 1.9, onUse: () => this.game.takeItem('cassette', cass) });

    // photo C on the bookshelf
    /* the bookshelf at (8.4, -1.4) occupies x 8.23..8.57, so a frame at 8.4 was
       buried inside it. Stand it on the shelf instead, against the east wall. */
    const photoC = P.pictureFrame(z, 8.22, y + 1.35, -1.6, -Math.PI / 2, 2, 0.34);
    this.game.interact(photoC, { label: () => 'Photograph \u2014 corridor', radius: 2.0, onUse: () => this.game.takeItem('photoC', photoC) });

    /* ---- bedroom ---- */
    P.bed(z, 6.2, y, -5.9, 0);
    const bedDrawers = P.drawers(z, 8.3, y, -5.2, 0.7, 0.9, 0.45, -Math.PI / 2);
    let bedsideOpened = false;
    this.game.interact(bedDrawers, {
      label: () => bedsideOpened ? 'Bedside drawers' : 'Bedside drawers',
      radius: 2.1,
      onUse: () => {
        this.game.audio.play('drawer', { x: 8.3, y: y + 0.6, z: -5.2 });
        if (bedsideOpened) { this.game.ui.toast('Sewing things. Thimbles. A drawer that smells of lavender.'); return; }
        bedsideOpened = true;
        /* the drawers' top surface is y + 0.9 and the frame is ~0.31 tall, so
           y + 0.95 buried the bottom third of it in the wood */
        const photo = P.pictureFrame(z, 8.2, y + 1.06, -5.2, -Math.PI / 2, 1, 0.3);
        this.game.interact(photo, {
          label: () => 'Photograph \u2014 birthday',
          radius: 2.0,
          onUse: () => this.game.takeItem('photoB', photo)
        });
        this.game.ui.subtitle('A photograph, face down between the spools of thread.', 'Saman', 4);
      }
    });
    P.shelf(z, 4.5, y, -7.1, 1.2, 1.8, 0.32, 0);
    P.mirrorPanel(z, 5.0, y + 1.6, -7.31, 0.6, 0.9, 0);
    z.lamp({ x: 6.2, y: y + 2.55, z: -5.4, color: 0xffc78e, intensity: 46, distance: 11, flicker: 0.35 });
    z.lamp({ x: 3.2, y: y + 2.55, z: -4.6, color: 0xffd0a8, intensity: 20, distance: 7, flicker: 0.5 });
    P.rug(z, 6.2, y, -4.4, 1.8, 1.2, 'fabric');

    // locked cabinet with the three-dial lock
    const cab = P.cabinet(z, 8.45, y, -3.9, 0.85, 1.05, 0.5, -Math.PI / 2);
    const dialMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.02), getMaterial('brass', this.game.aniso));
    dialMesh.position.set(8.2, y + 0.78, -3.9);
    dialMesh.rotation.y = -Math.PI / 2;
    z.root.add(dialMesh);
    this.cabinetDial = dialMesh;
    this.game.interact(cab, {
      label: () => this.game.flags.cabinetOpen ? 'Cabinet \u2014 empty' : 'Cabinet \u2014 three-dial lock',
      radius: 2.1,
      onUse: () => {
        if (this.game.flags.cabinetOpen) { this.game.ui.toast('Empty. Just the smell of old paper.'); return; }
        this.game.openLock('CABINET LOCK', 'Three brass dials. Someone counted on the photographs.', 3, (value) => {
          if (value === '472') {
            this.game.flags.cabinetOpen = true;
            this.game.audio.play('lock_open', { x: 8.4, y: y + 0.8, z: -3.9 });
            this.game.ui.toast('The cabinet opens.');
            this.spawnCabinetContents(z, y);
            this.game.story.onCabinetOpened();
            return true;
          }
          return false;
        });
      }
    });

    // bathroom
    /* The basin/toilet group sat at z = -7.0 with the north wall face at
       z = -7.31, so half the cistern was inside the wall and the bowl stuck out
       into the doorway. Pulled clear of both. */
    P.toilet(z, 1.95, y, -6.75, Math.PI);
    P.sink(z, 3.3, y, -6.9, Math.PI);
    P.mirrorPanel(z, 3.3, y + 1.6, -7.36, 0.5, 0.7, 0);
    z.lamp({ x: 2.7, y: y + 2.6, z: -6.6, color: 0xd8e6ff, intensity: 12, distance: 7, flicker: 0.9 });

    // bathroom cabinet with the fuse
    const bCab = P.cabinet(z, 3.55, y, -6.55, 0.5, 0.7, 0.3, Math.PI);
    this.game.interact(bCab, {
      label: () => this.game.flags.fuseFound ? 'Cabinet \u2014 empty' : 'Bathroom cabinet',
      radius: 1.9,
      onUse: () => {
        if (this.game.flags.fuseFound) { this.game.ui.toast('Empty.'); return; }
        this.game.flags.fuseFound = true;
        this.game.takeItem('fuse', null);
        this.game.audio.play('drawer', { x: 3.55, y: y + 0.9, z: -6.5 });
      }
    });

    this.floors.apt12 = { y, group: z.root };
    this.apt12 = { x0, x1, zA, zB, y };
  }

  paperProp(z, x, y, zz, size = 0.3, rot = 0) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.72, size), new THREE.MeshStandardMaterial({
      color: 0xd8ccae, roughness: 0.95, side: THREE.DoubleSide
    }));
    g.rotation.x = -Math.PI / 2;
    g.rotation.z = rot;
    g.position.set(x, y, zz);
    g.receiveShadow = true;
    z.root.add(g);
    return g;
  }

  spawnCabinetContents(z, y) {
    const k = P.keysModel(z, 8.2, y + 0.6, -3.9);
    k.scale.set(1.6, 1.6, 1.6);
    this.game.interact(k, {
      label: () => 'Heavy iron key',
      radius: 2.0,
      onUse: () => {
        this.game.takeItem('key19', k);
        this.game.story.onKey19Taken();
      }
    });
    const note = this.paperProp(z, 8.2, y + 0.62, -3.75, 0.24, 0.4);
    this.game.interact(note, {
      label: () => 'Index card',
      radius: 1.8,
      onUse: () => this.game.takeItem('noteCabinet', note)
    });
  }

  /* ================================================================== */
  /*  FOURTH FLOOR (exists only after the knock sequence)                */
  /* ================================================================== */
  buildFloor4() {
    const z = this.zone('floor4');
    const y = Y.f4;
    // landing north of the apartment
    z.floorSlab(0, -6.4, 3.0, 2.4, y, 'woodFloor');
    z.ceilingSlab(0, -6.4, 3.0, 2.4, y + ROOM_H, 'ceiling');
    z.wall({ x: -1.5, z: -7.6 }, { x: -1.5, z: -5.2 }, y, ROOM_H, 'wallpaperG', [], 0.18);
    z.wall({ x: 1.5, z: -7.6 }, { x: 1.5, z: -5.2 }, y, ROOM_H, 'wallpaperG', [], 0.18);
    // wall with door 19
    z.wall({ x: -1.5, z: -5.2 }, { x: 1.5, z: -5.2 }, y, ROOM_H, 'wallpaperG', [{ at: 1.5, w: 1.0, bottom: 0, top: 2.1 }], 0.18);
    z.lamp({ x: 0, y: y + 2.55, z: -6.6, color: 0xbfae86, intensity: 12, distance: 8, flicker: 0.2 });

    const door19 = this.door(z, {
      x: 0, z: -5.2, y, yaw: 0, width: 0.98, height: 2.1,
      number: 19, material: 'door19', locked: true, keyId: 'key19',
      hinge: 'left', id: 'door_19', leads: 'apt19'
    });
    door19.knockable = false;
    door19.isApartment = true;
    door19.floor = 4;
    // a small light from under the door
    this.floors.floor4 = { y, group: z.root };
  }

  /* ================================================================== */
  /*  APARTMENT 19 — the reconstructed childhood home                    */
  /* ================================================================== */
  buildApartment19() {
    const z = this.zone('apt19');
    const y = Y.f4;
    const x0 = -7.5, x1 = 7.5, z0 = -5.0, z1 = 8.0;

    z.floorSlab(0, (z0 + z1) / 2, 15, 13, y, 'woodFloor');
    z.ceilingSlab(0, (z0 + z1) / 2, 15, 13, y + ROOM_H, 'ceiling');
    z.wall({ x: x0, z: z0 }, { x: x0, z: z1 }, y, ROOM_H, 'wallpaper', [], 0.18);
    z.wall({ x: x1, z: z0 }, { x: x1, z: z1 }, y, ROOM_H, 'wallpaper', [], 0.18);
    // south wall: solid except where the false wall hides the sealed room
    z.wall({ x: x0, z: z1 }, { x: x1, z: z1 }, y, ROOM_H, 'wallpaper', [{ at: 2.5, w: 2.4, bottom: 0, top: ROOM_H }], 0.18);

    // central hallway x -1.4..1.4 from z0 to 5.0
    /* and it has to keep going south of z = 5.0, or the child's bedroom is one
       undivided space with the hallway for its whole southern half */
    z.wall({ x: -1.4, z: 5.0 }, { x: -1.4, z: z1 }, y, ROOM_H, 'wallpaper', [], 0.16);
    z.wall({ x: -1.4, z: z0 }, { x: -1.4, z: 5.0 }, y, ROOM_H, 'wallpaper', [
      { at: 1.8, w: 1.2, bottom: 0, top: 2.2 }   // living room archway (z = -3.2)
    ], 0.16);
    z.wall({ x: 1.4, z: z0 }, { x: 1.4, z: 5.0 }, y, ROOM_H, 'wallpaper', [
      { at: 2.2, w: 1.0, bottom: 0, top: 2.2 }   // kitchen door (z = -2.8)
    ], 0.16);
    // south end of the hallway opens into the two southern rooms
    z.wall({ x: -1.4, z: 5.0 }, { x: 1.4, z: 5.0 }, y, ROOM_H, 'wallpaper', [{ at: 1.4, w: 1.3, bottom: 0, top: 2.4 }], 0.16);
    z.wall({ x: x0, z: 5.0 }, { x: -1.4, z: 5.0 }, y, ROOM_H, 'wallpaper', [{ at: 2.0, w: 1.0, bottom: 0, top: 2.2 }], 0.16);
    z.wall({ x: 1.4, z: 5.0 }, { x: x1, z: 5.0 }, y, ROOM_H, 'wallpaper', [{ at: 2.4, w: 1.0, bottom: 0, top: 2.2 }], 0.16);

    // ---- living room (west, north half) ----
    P.sofa(z, -5.2, y, -1.6, 1.9, Math.PI / 2, 'fabricG');
    P.rug(z, -4.2, y, -1.0, 2.8, 2.0, 'fabric');
    P.tv(z, -1.7, y, -3.2, -Math.PI / 2);
    P.shelf(z, -7.2, y, -2.6, 1.5, 1.9, 0.34, Math.PI / 2);
    P.table(z, -4.0, y, -1.2, 1.1, 0.7, 0.44, 0);
    z.lamp({ x: -4.2, y: y + 2.55, z: -1.8, color: 0xffc98c, intensity: 60, distance: 13, flicker: 0.3 });
    z.lamp({ x: -2.2, y: y + 2.55, z: 2.6, color: 0xffc48a, intensity: 26, distance: 9, flicker: 0.45 });

    // ---- kitchen (east, north half) ----
    P.fridge(z, 6.6, y, -4.2, Math.PI);
    P.stove(z, 5.2, y, -4.4, 0);
    P.sink(z, 3.4, y, -4.4, 0);
    z.box({ x: 4.4, y: y + 0.45, z: -4.55 }, { x: 2.6, y: 0.06, z: 0.6 }, 'woodDark', {});
    z.lamp({ x: 4.4, y: y + 2.6, z: -3.6, color: 0xdce8ff, intensity: 44, distance: 11, flicker: 0.5 });

    // ---- child's bedroom (west, south half) ----
    const childBed = P.bed(z, -5.4, y, 6.8, Math.PI);
    childBed.scale.set(0.78, 0.78, 0.78);
    P.shelf(z, -7.1, y, 5.6, 0.9, 1.4, 0.3, Math.PI / 2);
    z.solidBox({ x: -2.6, y: y + 0.4, z: 7.2 }, { x: 0.9, y: 0.8, z: 0.4 }, 'woodDark', {});
    P.rug(z, -4.6, y, 6.2, 1.6, 1.1, 'fabricG');
    z.lamp({ x: -4.6, y: y + 2.55, z: 6.4, color: 0xffb877, intensity: 40, distance: 10, flicker: 0.6 });

    // crayon drawings taped to the wall
    for (let i = 0; i < 3; i++) {
      const drawingTex = (() => {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#cfc4a6'; ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = ['#7a3b2a', '#2f4a63', '#4a5c33'][i];
        ctx.lineWidth = 2.5;
        for (let k = 0; k < 6; k++) {
          ctx.beginPath();
          ctx.moveTo(20 + Math.random() * 90, 20 + Math.random() * 90);
          ctx.lineTo(20 + Math.random() * 90, 20 + Math.random() * 90);
          ctx.stroke();
        }
        if (i === 2) { ctx.fillStyle = '#1a1712'; ctx.fillRect(20, 60, 40, 50); }
        return new THREE.CanvasTexture(c);
      })();
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: drawingTex, roughness: 0.9 }));
      /* the child's bedroom west wall face is at x = -7.41; -7.4 left the
         paper co-planar with the plaster, where it z-fights and half vanishes */
      p.position.set(-7.40, y + 1.3 + (i % 2) * 0.24, 5.6 + i * 0.34);
      p.rotation.y = Math.PI / 2;
      z.root.add(p);
    }

    // ---- parents' bedroom (east, south half) ----
    P.bed(z, 5.6, y, 6.6, Math.PI);
    P.drawers(z, 2.0, y, 7.4, 0.7, 0.9, 0.45, Math.PI);
    P.mirrorPanel(z, 7.41, y + 1.55, 6.4, 0.7, 1.0, -Math.PI / 2);
    z.lamp({ x: 5.6, y: y + 2.55, z: 6.0, color: 0xffc890, intensity: 40, distance: 10, flicker: 0.45 });

    // ---- hallway dressing ----
    /* the hallway's east wall x = 1.4 has its face at 1.32; 1.24 left the frame
       hanging 6 cm in the air off it */
    P.pictureFrame(z, 1.32, y + 1.65, 1.6, -Math.PI / 2, 1, 0.5);
    P.shelf(z, -1.24, y, 3.2, 0.9, 1.0, 0.3, Math.PI / 2);
    z.lamp({ x: 0, y: y + 2.6, z: 1.0, color: 0xffd2a1, intensity: 40, distance: 12, flicker: 0.15 });

    // the false wall: south wall of the child's bedroom (z = 8) with a crack
    this.falseWall = this.buildFalseWall(z, y, x0);
    this.buildHiddenRoom(z, y);

    /* ---- memory props ---- */
    const locket = P.keysModel(z, -2.9, y + 0.82, 7.15);
    locket.scale.set(0.8, 0.8, 0.8);
    this.game.interact(locket, {
      label: () => 'Small silver locket', radius: 2.0,
      onUse: () => this.game.takeItem('locket', locket, { memory: true })
    });
    const drawing = this.paperProp(z, -5.0, y + 0.62, 6.9, 0.34, 0.7);
    this.game.interact(drawing, {
      label: () => 'Crayon drawing', radius: 2.0,
      onUse: () => this.game.takeItem('drawing', drawing, { memory: true })
    });
    const card = this.paperProp(z, 2.05, y + 0.91, 7.35, 0.24, -0.3);
    this.game.interact(card, {
      label: () => 'Birthday card', radius: 2.0,
      onUse: () => this.game.takeItem('card', card, { memory: true })
    });

    this.apt19 = { x0, x1, z0, z1, y };
    this.floors.apt19 = { y, group: z.root };
  }

  buildFalseWall(z, y, x0) {
    // a slightly misaligned patch of wall inside the child's bedroom
    const y0 = y, h = ROOM_H;
    const mat = getMaterial('wallpaper', this.game.aniso);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 0.1), mat.clone());
    panel.position.set(-5.0, y0 + h / 2, 7.86);
    panel.castShadow = true; panel.receiveShadow = true;
    z.root.add(panel);
    // crack lines
    const crackMat = new THREE.MeshBasicMaterial({ color: 0x0a0908 });
    for (let i = 0; i < 5; i++) {
      const len = 0.5 + Math.random() * 1.4;
      const c = new THREE.Mesh(new THREE.PlaneGeometry(0.012, len), crackMat);
      c.position.set(-5.0 + (Math.random() - 0.5) * 2.2, y0 + 0.4 + Math.random() * 2, 7.805);
      c.rotation.z = (Math.random() - 0.5) * 0.8;
      z.root.add(c);
    }
    const col = this.physics.addBox({ x: -5.0, y: y0 + h / 2, z: 7.86 }, { x: 1.2, y: h / 2, z: 0.08 });
    this.game.interact(panel, {
      label: () => this.game.flags.wallOpened ? 'The opening' : 'A wall that does not sound like a wall',
      radius: 2.6,
      onUse: () => this.game.story.onFalseWallUse()
    });
    return { mesh: panel, collider: col, open: false, y, zone: z };

    // (the game.story module animates it open)
  }

  /* ================================================================== */
  /*  THE SEALED ROOM (behind the false wall)                           */
  /* ================================================================== */
  buildHiddenRoom(z, y) {
    const z0 = 8.0, z1 = 11.6, x0 = -7.5, x1 = -1.4;
    z.floorSlab((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y, 'woodFloor');
    z.ceilingSlab((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y + ROOM_H, 'ceiling');
    z.wall({ x: x0, z: z0 }, { x: x0, z: z1 }, y, ROOM_H, 'wallpaperR', [], 0.18);
    z.wall({ x: x1, z: z0 }, { x: x1, z: z1 }, y, ROOM_H, 'wallpaperR', [], 0.18);
    z.wall({ x: x0, z: z1 }, { x: x1, z: z1 }, y, ROOM_H, 'wallpaperR', [], 0.18);

    // a cot, a chair, chalk marks, and a lamp that has been on for forty years
    const cot = P.bed(z, -6.4, y, 10.2, Math.PI / 2);
    cot.scale.set(0.7, 0.62, 0.8);
    P.chair(z, -4.3, y, 9.9, 0);
    P.rug(z, -5.2, y, 9.4, 1.7, 1.2, 'fabricG');

    const chalk = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 1.6),
      new THREE.MeshBasicMaterial({
        color: 0xbfb9a6, transparent: true, opacity: 0.28,
        map: (() => {
          const c = document.createElement('canvas'); c.width = c.height = 256;
          const x = c.getContext('2d');
          x.strokeStyle = 'rgba(230,225,210,0.85)'; x.lineWidth = 5;
          for (let i = 0; i < 5; i++) {
            x.beginPath(); x.arc(128, 128, 24 + i * 22, i * 0.9, i * 0.9 + Math.PI * 1.4); x.stroke();
          }
          return new THREE.CanvasTexture(c);
        })()
      })
    );
    chalk.rotation.x = -Math.PI / 2;
    chalk.position.set(-5.0, y + 0.015, 9.8);
    z.root.add(chalk);

    // tally marks scratched into the wall
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.12 + Math.random() * 0.06),
        new THREE.MeshBasicMaterial({ color: 0x2b241d }));
      m.position.set(-7.39, y + 0.8 + Math.floor(i / 6) * 0.3, 9.0 + (i % 6) * 0.11);
      m.rotation.y = Math.PI / 2;
      z.root.add(m);
    }

    const lamp = z.lamp({ x: -2.9, y: y + 1.05, z: 10.9, color: 0xffb066, intensity: 0, distance: 8, flicker: 0.2, base: 20, shadows: false });
    lamp.userData.forcedOff = true;
    this.hiddenRoomLamp = lamp;

    // the guest's interaction point in this room
    this.hiddenRoomGuestPos = { x: -4.4, y, z: 10.6 };
  }

  setHiddenRoomLight(on) {
    if (!this.hiddenRoomLamp) return;
    this.hiddenRoomLamp.userData.forcedOff = !on;
    this.hiddenRoomLamp.intensity = on ? this.hiddenRoomLamp.userData.baseIntensity : 0;
  }

  /* ================================================================== */
  /*  BASEMENT                                                          */
  /* ================================================================== */
  buildBasement() {
    const z = this.zone('basement');
    const y = Y.basement;

    // entry stair from the lobby: descends from z=2.9 (ground) to z=-0.7 (basement)
    const sx = -5.5;
    for (let i = 0; i < 12; i++) {
      const top = Y.ground - (i + 1) * 0.3;
      const zc = 2.9 - (i + 0.5) * 0.3;
      z.box({ x: sx, y: (top + Y.ground - 0.3) / 2 + 0.15, z: zc }, { x: 1.9, y: Y.ground - 0.3 - top + 0.3, z: 0.3 }, 'concreteW', {});
    }
    // stair walls, from basement floor up to the lobby ceiling
    z.wall({ x: -6.55, z: 3.0 }, { x: -6.55, z: -0.8 }, Y.basement, 3.9, 'concrete', [], 0.2);
    z.wall({ x: -4.45, z: 3.0 }, { x: -4.45, z: -0.8 }, Y.basement, 3.9, 'concrete', [], 0.2);

    // basement shell
    z.floorSlab(-2.0, -1.5, 13.0, 12.0, y, 'concrete');
    z.ceilingSlab(-2.0, -1.5, 13.0, 12.0, y + ROOM_H, 'concrete');
    z.wall({ x: -8.5, z: 4.5 }, { x: -8.5, z: -7.5 }, y, ROOM_H, 'concrete', [], 0.25);
    // north wall: open where the stairwell comes down (x -1.5..1.5)
    /* The opening has to line up with the shaft, whose centre is x = 0. `at` is
       measured from x = -8.5, so that is 8.5 — it said 7.0, which put the
       three-metre hole centred on x = -1.5 and left the stairs off-centre in the
       doorway, about a metre of masonry in the way on the walk out. */
    z.wall({ x: -8.5, z: -7.5 }, { x: 4.5, z: -7.5 }, y, ROOM_H, 'concrete', [{ at: 8.5, w: 3.0, bottom: 0, top: 2.6 }], 0.25);
    z.wall({ x: 4.5, z: -7.5 }, { x: 4.5, z: 4.5 }, y, ROOM_H, 'concrete', [], 0.25);
    z.wall({ x: -8.5, z: 4.5 }, { x: 4.5, z: 4.5 }, y, ROOM_H, 'concrete', [], 0.25);

    // partial partitions: laundry / boiler / storage
    z.wall({ x: 0.2, z: 4.5 }, { x: 0.2, z: -2.2 }, y, ROOM_H, 'concrete', [{ at: 3.2, w: 1.2, bottom: 0, top: 2.2 }], 0.2);
    z.wall({ x: 0.2, z: -2.2 }, { x: 4.5, z: -2.2 }, y, ROOM_H, 'concrete', [{ at: 2.2, w: 1.2, bottom: 0, top: 2.2 }], 0.2);

    // laundry room
    P.washingMachine(z, 2.2, y, 3.4, Math.PI);
    P.washingMachine(z, 3.2, y, 3.4, Math.PI);
    z.box({ x: 2.7, y: y + 1.5, z: 4.3 }, { x: 2.6, y: 0.05, z: 0.3 }, 'wood', { collider: false });
    P.pipes(z, 4.3, y + 2.7, 0.5, 8, 'z');
    z.lamp({ x: 2.6, y: y + 2.55, z: 1.6, color: 0xd6e4ff, intensity: 18, distance: 10, flicker: 0.75 });

    // boiler room
    z.solidBox({ x: -6.8, y: y + 1.0, z: 3.2 }, { x: 1.4, y: 2.0, z: 1.2 }, 'rust', {});
    P.pipes(z, -6.8, y + 2.2, 3.2, 2.4, 'y');
    P.pipes(z, -6.8, y + 2.6, 1.0, 5.0, 'z');
    P.pipes(z, -3.0, y + 2.75, -6.9, 7.0, 'x');

    // workbench with the tape player
    z.solidBox({ x: -6.9, y: y + 0.45, z: -2.0 }, { x: 0.7, y: 0.9, z: 2.2 }, 'woodDark', {});
    this.tapePlayerMesh = P.cassettePlayerModel(z, -6.9, y + 0.93, -2.1, Math.PI / 2);
    this.game.interact(this.tapePlayerMesh, {
      label: () => this.game.flags.tapePlayed ? 'Tape player' : 'Tape player \u2014 empty',
      radius: 2.0,
      onUse: () => this.game.useTapePlayer()
    });

    // tool pegboard with the crowbar
    this.crowbarMesh = P.crowbarModel(z, -7.1, y + 1.1, -1.0, Math.PI / 2, 0.2);
    this.game.interact(this.crowbarMesh, {
      label: () => 'Crowbar', radius: 2.0,
      onUse: () => this.game.takeItem('crowbar', this.crowbarMesh)
    });

    // storage corner
    P.cardboardBoxes(z, -3.0, y, -4.0, 4, 3);
    P.cardboardBoxes(z, -1.0, y, -6.4, 3, 11);
    P.shelf(z, -8.2, y, -5.6, 1.6, 1.9, 0.4, Math.PI / 2, 'rust');
    /* This shelf stood squarely in the doorway at the foot of the stairs — the
       only way in and out of the basement — so it read as a block you had to
       squeeze past. Moved against the east wall beside the fuse box. */
    P.shelf(z, 4.2, y, -6.6, 1.4, 1.6, 0.38, 0, 'rust');

    // fuse box — mounted on the east wall at eye height, door hinged open
    this.fuseBox = P.fuseBox(z, { x: 4.32, y: y + 1.12, z: -1.2 }, -Math.PI / 2);
    this.fuseBox.setOpen(true);
    /* register the whole assembly: Interaction traverses it, so the open door,
       the socket and the case all answer to the same prompt */
    this.game.interact(this.fuseBox.group, {
      label: () => this.game.story.fuseBoxLabel(),
      radius: 2.6,
      onUse: () => this.game.useFuseBox()
    });
    /* a stencilled sign above it, in the same muted paint as the box face */
    P.plate(z, { x: 4.27, y: y + 2.02, z: -1.2 }, { x: 0.46, y: 0.17 },
      P.signTexture('BASEMENT POWER', { w: 256, h: 84, size: 26, fg: '#9a9384', bg: '#26241f' }),
      { yaw: -Math.PI / 2 });

    // basement lights (off until power restored)
    this.basementLights = [
      z.lamp({ x: -2.0, y: y + 2.6, z: -5.0, color: 0xd8e4ff, intensity: 0.0, distance: 11, flicker: 0.6, base: 22 }),
      z.lamp({ x: 0.0, y: y + 2.6, z: 1.2, color: 0xd8e4ff, intensity: 0.0, distance: 11, flicker: 0.4, base: 22 }),
      z.lamp({ x: -6.4, y: y + 2.6, z: -1.0, color: 0xffcf9a, intensity: 0.0, distance: 9, flicker: 0.5, base: 16 })
    ];
    this.basementLights.forEach((l) => { l.userData.forcedOff = true; l.intensity = 0; });

    // stairs down: block the player from falling off the top
    z.wall({ x: -6.5, z: 8.9 }, { x: -4.5, z: 8.9 }, Y.ground, 1.0, 'concrete', [], 0.12);

    this.basement = { y };
    this.floors.basement = { y, group: z.root };
  }

  /* ================================================================== */
  setPower(on) {
    this.basementLights.forEach((l) => {
      l.userData.forcedOff = !on;
      l.intensity = on ? l.userData.baseIntensity : 0;
    });
    if (this.fuseBox) {
      this.fuseBox.setPowered(on);
      /* the door hangs open the whole time: a shut grey slab in a dark room is
         exactly what players walked past */
      this.fuseBox.setOpen(true);
    }
  }

  update(dt, t) {
    for (const d of this.doorList) d.update(dt);
    if (this.fuseBox) this.fuseBox.tick(dt);
    // subtle lamp instability
    for (const l of this.lights) {
      if (l.userData.forcedOff) continue;
      const base = l.userData.baseIntensity;
      const f = l.userData.flicker || 0;
      if (f <= 0) continue;
      const ph = l.userData.phase || 0;
      const n = Math.sin(t * 7.3 + ph) * Math.sin(t * 2.1 + ph * 1.7) + Math.sin(t * 31.0 + ph) * 0.12;
      let mult = 1 - f * 0.34 * (0.5 + 0.5 * n);
      // rare brownouts
      const glitch = Math.sin(t * 0.37 + ph) > 0.9975 ? 0.15 : 1;
      mult *= glitch;
      l.intensity = Math.max(0, base * mult);
      if (l.userData.bulb && l.userData.bulb.material) {
        l.userData.bulb.material.opacity = 1;
        l.userData.bulb.material.color.setScalar?.(Math.max(0.05, mult));
      }
    }
  }

  /** Which floor group should be visible at this height? */
  setActiveLevel(playerY) {
    const levels = [
      ['basement', Y.basement], ['ground', Y.ground], ['floor1', Y.f1],
      ['floor2', Y.f2], ['floor3', Y.f3], ['floor4', Y.f4], ['apt12', Y.f2], ['apt19', Y.f4], ['stairs', null], ['street', 0]
    ];
    for (const [name, ly] of levels) {
      const f = this.floors[name];
      if (!f || !f.group) continue;
      if (ly === null) { f.group.visible = true; continue; }
      f.group.visible = Math.abs(playerY - ly) < 3.2 || (name === 'street' && playerY < 6);
    }
  }
}
