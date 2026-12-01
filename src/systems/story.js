import * as THREE from 'three';
import { CHAPTERS, KNOCK_SEQUENCE, ITEMS } from '../content.js';

const CASSETTE_LINES = [
  { t: 1.0, text: '[tape hiss]', sound: 'tape_hiss' },
  { t: 3.2, text: '[a clock. a chair leg. breathing]' },
  { t: 6.0, text: '"...she counts them every night, so I count them with her."' },
  { t: 10.5, text: '"Four."' },
  { t: 12.6, text: '"Then eleven."' },
  { t: 15.4, text: '"You have to do it in the order she did it, or the building gets confused..."' },
  { t: 19.5, text: '"...and puts the room back where it wasn\'t."' },
  { t: 23.0, text: '[static]', sound: 'static' },
  { t: 25.5, text: '"Fourteen. Then eighteen."', hint: true },
  { t: 29.5, text: '[the sound of a door, very close, knocked on from the inside]', sound: 'knock_single' },
  { t: 33.5, text: '"After eighteen there is one more and she never says it."' },
  { t: 37.5, text: '"It is not a nineteenth room. It is a nineteenth number."' },
  { t: 41.5, text: '[faint, a child\'s voice, not on the tape] "...say my name."', hint: true }
];

export class Story {
  constructor(game) {
    this.game = game;
    this.chapter = 0;
    this.flags = {};
    this.knockProgress = 0;
    this.ambientTimer = 26;
    this.guestCooldown = 30;
    this.started = false;
    this.startTime = 0;
    this.visitedFloors = new Set();
    this.timers = [];
    this.tweens = [];
    this.endingsSeen = [];
    this.pendingGuest = null;
  }

  defaultFlags() {
    return {
      enteredBuilding: false,
      receptionSearched: false,
      key12: false,
      apt12Entered: false,
      noteSpawned: false,
      noteTaken: false,
      cabinetOpen: false,
      key19Taken: false,
      tapePlayed: false,
      fuseFound: false,
      powerOn: false,
      crowbarTaken: false,
      knockDone: false,
      apt19Entered: false,
      wallOpened: false,
      memories: { locket: false, drawing: false, card: false },
      guestSeen: 0,
      phoneAnswered: false,
      ending: null,
      door12LockedAgain: false
    };
  }

  reset() {
    this.chapter = 0;
    this.flags = this.defaultFlags();
    this.knockProgress = 0;
    this.ambientTimer = 26;
    this.guestCooldown = 30;
    this.started = false;
    this.startTime = Date.now();
    this.visitedFloors.clear();
    this.timers.length = 0;
    this.tweens.length = 0;
  }

  /* ------------------------------------------------------------------ */
  /*  chapter / objective                                                */
  /* ------------------------------------------------------------------ */
  setChapter(n, opts = {}) {
    if (n <= this.chapter) {
      this.refreshObjective();
      return;
    }
    this.chapter = n;
    const ch = CHAPTERS.find((c) => c.id === n);
    if (ch) {
      this.game.ui.showChapter(ch.num, ch.name);
      this.game.ui.setObjective(ch.objective);
    }
    this.refreshObjective();
    this.game.checkpoint(`chapter_${n}`);
    if (opts.stinger !== false) this.game.audio.play(n >= 5 ? 'stinger' : 'chapter', { volume: 0.6 });
  }

  refreshObjective() {
    const f = this.flags;
    const inv = this.game.inventory;
    let text = '';
    if (this.chapter <= 1) {
      if (!f.enteredBuilding) text = 'Go inside. The front door of number 18 is unlocked.';
      else if (!inv.has('key12')) text = 'Search the reception desk for the key to apartment 12.';
      else if (!f.apt12Entered) text = 'Apartment 12 is on the second floor. Take the stairs.';
      else text = 'Search apartment 12.';
    } else if (this.chapter === 2) {
      if (!inv.has('photoA') || !inv.has('photoB') || !inv.has('photoC')) text = 'Search apartment 12. Your grandmother left things behind.';
      else if (!f.cabinetOpen) text = 'Three numbers are written on the backs of the photographs. The cabinet in the bedroom has three dials.';
      else if (!f.key19Taken) text = 'Take what is inside the cabinet.';
      else text = 'Someone has pushed a note under the door.';
    } else if (this.chapter === 3) {
      if (!f.noteTaken) text = 'Read the note that was pushed under the door.';
      else if (!f.powerOn && !inv.has('fuse')) text = 'The basement is dark. Find the fuse. The bathroom cabinet in apartment 12.';
      else if (!f.powerOn) text = 'Restore the power. The fuse box is on the basement wall past the washing machines.';
      else if (!f.tapePlayed) text = 'The tape player is on the bench by the boiler. Play the tape.';
      else text = 'Climb to the third floor. Knock on the doors the tape named, in order.';
    } else if (this.chapter === 4) {
      text = `Knock on the doors the tape named, in order. (${this.knockProgress}/4)`;
    } else if (this.chapter === 5) {
      const mem = Object.values(f.memories).filter(Boolean).length;
      if (!f.wallOpened) text = `Find the wall that is not a wall. Memories recovered: ${mem}/3.`;
      else text = 'Go into the room behind the wall.';
    } else if (this.chapter === 6) {
      const mem = Object.values(f.memories).filter(Boolean).length;
      text = mem < 3 ? `Remember the room. Memories recovered: ${mem}/3.` : 'He is waiting to be remembered.';
    }
    this.game.ui.setObjective(text);
  }

  /* ------------------------------------------------------------------ */
  /*  doors                                                              */
  /* ------------------------------------------------------------------ */
  onDoorUse(door) {
    const inv = this.game.inventory;
    if (door.locked) {
      if (door.keyId && inv.has(door.keyId)) {
        door.locked = false;
        this.game.audio.play('lock_open', { x: door.group.position.x, y: door.group.position.y + 1, z: door.group.position.z });
        this.game.ui.toast(`Unlocked: ${door.name}`);
        if (door.id === 'door_19') this.onDoor19Unlocked();
        door.open();
        this.game.audio.play('door_open', { x: door.group.position.x, y: door.group.position.y + 1, z: door.group.position.z });
        this.game.checkpoint('unlock_' + door.id);
        return;
      }
      if (door.isApartment && door.knockable && !door.keyId) {
        this.knock(door);
        return;
      }
      this.game.audio.play('door_locked', { x: door.group.position.x, y: door.group.position.y + 1, z: door.group.position.z });
      this.game.ui.toast(door.lockText || 'Locked.');
      return;
    }
    if (door.isOpen) {
      door.close();
      this.game.audio.play('door_close', { x: door.group.position.x, y: door.group.position.y + 1, z: door.group.position.z });
    } else {
      door.open();
      this.game.audio.play('door_open', { x: door.group.position.x, y: door.group.position.y + 1, z: door.group.position.z });
      if (door.id === 'door_12' && !this.flags.apt12Entered) {
        this.setChapter(2);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  knock puzzle                                                       */
  /* ------------------------------------------------------------------ */
  knock(door) {
    const pos = { x: door.group.position.x, y: door.group.position.y + 1.2, z: door.group.position.z };
    this.game.audio.play('knock', { ...pos, volume: 1.0 });
    if (!this.flags.tapePlayed) {
      if (door.number === 19) return;
      this.game.ui.subtitle('Nobody answers. Somewhere far below, something answers for them.', '', 4);
      return;
    }
    if (this.flags.knockDone) {
      this.game.ui.subtitle('The corridor is listening, but it has already let you in.', '', 3.5);
      return;
    }
    this.setChapter(4);
    const expected = KNOCK_SEQUENCE[this.knockProgress];
    if (door.number === expected) {
      this.knockProgress++;
      this.game.ui.setObjective(`Knock on the doors the tape named, in order. (${this.knockProgress}/4)`);
      this.game.audio.play('whisper', { ...pos, volume: 0.55 });
      if (this.knockProgress >= KNOCK_SEQUENCE.length) {
        this.onKnockSequenceComplete();
      } else {
        this.game.ui.subtitle('Somewhere in the building, another door answers.', '', 3);
      }
    } else {
      if (this.knockProgress > 0) {
        this.game.ui.subtitle('A door slams somewhere below. The count starts again.', '', 4);
        this.game.audio.play('slam', { x: 0, y: door.group.position.y, z: 0, volume: 0.9 });
        this.game.player.addShake(0.4);
      }
      this.knockProgress = 0;
      this.game.ui.setObjective('Knock on the doors the tape named, in order. (0/4)');
    }
    this.refreshObjective();
  }

  onKnockSequenceComplete() {
    this.flags.knockDone = true;
    this.game.audio.play('door_creak_long', { x: 0, y: 10.8, z: -7.4, volume: 1.2 });
    this.timer(1.0, () => {
      this.game.ui.subtitle('Upstairs, something made of bricks is moving.', '', 5);
      this.game.audio.play('thud', { x: 0, y: 14, z: -7, volume: 1.0 });
      this.game.player.addShake(0.5);
      this.openSealedWall();
      this.setChapter(4);
      this.game.ui.setObjective('The bricked-up opening at the end of the third-floor corridor is open.');
      this.game.checkpoint('knock_done');
    });
  }

  openSealedWall() {
    const sw = this.game.building.sealedWall;
    if (!sw || sw.opened) return;
    sw.opened = true;
    this.game.physics.removeCollider(sw.collider);
    this.game.building.doorList.forEach((d) => {});
    this.tweens.push({
      obj: sw.mesh, t: 0, dur: 2.4,
      update: (k) => {
        sw.mesh.position.y = sw.y + 1.48 - k * 3.2;
        sw.mesh.position.x = -0.75 - k * 0.3;
      }
    });
    this.game.audio.play('slam', { x: 0, y: 10.8, z: -7.4, volume: 1.1 });
  }

  onSealedWallExamined() {
    if (this.flags.knockDone) {
      this.game.ui.subtitle('The opening is dark. The stairs continue up.', '', 3);
      return;
    }
    this.game.audio.play('knock_single', { x: -0.75, y: 11.8, z: -7.4, volume: 0.9 });
    if (!this.flags.tapePlayed) this.game.ui.subtitle('Bricks. Wallpapered over, then bricked. Someone wanted this to look like a wall.', 'Saman', 5);
    else this.game.ui.subtitle('The bricks are warm. Something on the other side is counting.', 'Saman', 5);
  }

  /* ------------------------------------------------------------------ */
  /*  items                                                              */
  /* ------------------------------------------------------------------ */
  takeItem(id, mesh, opts = {}) {
    const item = ITEMS[id];
    if (!item) return;
    this.game.inventory.add(id);
    if (mesh) {
      this.game.interaction.unregister(mesh);
      mesh.visible = false;
      if (mesh.parent) mesh.parent.remove(mesh);
    }
    this.game.audio.play('pickup');
    this.game.ui.toast(`Taken: ${item.name}`);
    this.onItemTaken(id, opts);
    this.refreshObjective();
  }

  onItemTaken(id, opts) {
    const f = this.flags;
    switch (id) {
      case 'key12':
        f.key12 = true;
        this.game.ui.subtitle('The tag says 12. Underneath, harder, it says 12 again.', 'Saman', 5);
        this.setChapter(1);
        break;
      case 'photoA':
      case 'photoB':
      case 'photoC': {
        const count = ['photoA', 'photoB', 'photoC'].filter((p) => this.game.inventory.has(p)).length;
        if (count >= 3) {
          this.game.ui.subtitle('Three photographs. Three numbers on the backs.', 'Saman', 5);
          this.game.audio.play('paper');
        }
        break;
      }
      case 'letter':
        this.game.ui.readDoc('letter');
        this.setChapter(1);
        break;
      case 'key19':
        f.key19Taken = true;
        this.setChapter(2);
        this.game.audio.play('whisper', { volume: 0.8 });
        this.game.ui.subtitle('The key is warm. It has been warm for a long time.', 'Saman', 5);
        this.scheduleNeighborNote();
        break;
      case 'noteNeighbor':
        f.noteTaken = true;
        this.setChapter(3);
        this.game.ui.readDoc('noteNeighbor');
        break;
      case 'noteCabinet':
        this.game.ui.readDoc('noteCabinet');
        break;
      case 'cassette':
        this.game.ui.subtitle('"FOR THE BOY \u2014 side A". You will need a player.', 'Saman', 4);
        break;
      case 'crowbar':
        f.crowbarTaken = true;
        this.game.ui.subtitle('Heavy. Red paint, flaking. It fits your hand too well.', 'Saman', 4);
        break;
      case 'locket':
      case 'drawing':
      case 'card':
        f.memories[id] = true;
        this.checkMemories();
        break;
      default:
        break;
    }
  }

  checkMemories() {
    const mem = Object.values(this.flags.memories).filter(Boolean).length;
    this.game.audio.play('whisper', { volume: 0.7 });
    if (mem === 3) {
      this.game.ui.subtitle('Three things. Three memories that are not yours and are entirely yours.', 'Saman', 6);
      this.setChapter(6);
    } else {
      this.game.ui.setObjective(`Find what the room is hiding. Memories recovered: ${mem}/3.`);
    }
  }

  onCabinetOpened() {
    this.setChapter(2);
    this.game.ui.subtitle('Inside: an iron key, and a card with too much written on it.', 'Saman', 5);
    this.game.audio.play('whisper', { volume: 0.6, x: 8.4, y: 7.9, z: -3.9 });
    this.game.checkpoint('cabinet');
  }

  onKey19Taken() { this.takeItem('key19', null); }

  onDoor19Unlocked() {
    this.game.ui.subtitle('The lock turns the wrong way, and then gives.', 'Saman', 4);
    this.game.audio.play('whisper', { volume: 1.0 });
    this.game.checkpoint('door19');
  }

  scheduleNeighborNote() {
    if (this.flags.noteSpawned) return;
    this.flags.noteSpawned = true;
    this.timer(6, () => {
      const b = this.game.building;
      const z = b.zones.apt12;
      if (!z) return;
      const y = b.apt12.y;
      const note = b.paperProp(z, 1.75, y + 0.012, -4.5, 0.28, 0.2);
      this.game.audio.play('knock', { x: 1.5, y: y + 1.2, z: -4.5, volume: 1.0 });
      this.game.ui.subtitle('Three knocks, on your side of the door.', 'Saman', 4);
      this.game.interact(note, {
        label: () => 'Folded note',
        radius: 2.2,
        onUse: () => this.takeItem('noteNeighbor', note)
      });
      this.game.player.addShake(0.25);
    });
  }

  /* ------------------------------------------------------------------ */
  /*  devices                                                            */
  /* ------------------------------------------------------------------ */
  useTapePlayer() {
    const inv = this.game.inventory;
    if (!inv.has('cassette')) {
      this.game.ui.toast('The player is empty.');
      this.game.audio.play('lock_try');
      return;
    }
    const already = this.flags.tapePlayed;
    this.game.ui.openCassette({
      label: 'SIDE A \u2014 "FOR THE BOY"',
      lines: CASSETTE_LINES,
      onPlay: () => { this.game.audio.play('tape_hiss', { volume: 1.0 }); },
      onFinish: () => {
        if (!this.flags.tapePlayed) {
          this.flags.tapePlayed = true;
          this.setChapter(4);
          this.game.checkpoint('tape');
        }
        this.game.ui.toast('The tape clicks off.');
        this.game.ui.subtitle('Four. Eleven. Fourteen. Eighteen. Doors, not numbers.', 'Saman', 6);
        this.refreshObjective();
      }
    });
    if (already) this.game.ui.toast('You have heard this tape.');
  }

  /**
   * What the fuse box says when you look at it.
   *
   * "Fuse box — empty socket" told you the box was empty but not what to do
   * about it, and in a pitch-dark basement players were reading the label
   * *after* deciding the box was scenery. The label now states the requirement
   * and, once you are carrying the fuse, says so plainly.
   */
  fuseBoxLabel() {
    const f = this.flags;
    if (f.powerOn) return 'Fuse box — power restored';
    if (this.game.inventory.has('fuse')) return 'Fuse box — place the fuse';
    return 'Fuse box — empty socket, needs a fuse';
  }

  useFuseBox() {
    const f = this.flags;
    const inv = this.game.inventory;
    if (f.powerOn) {
      this.game.ui.toast('The power is on. The building is awake.');
      return;
    }
    if (!inv.has('fuse')) {
      this.game.ui.toast('An empty socket. A fuse belongs here — the bathroom cabinet in apartment 12 had one.');
      this.game.audio.play('lock_try');
      this.refreshObjective();
      return;
    }
    inv.remove('fuse');
    f.powerOn = true;
    this.game.building.setPower(true);
    this.game.audio.play('power_on', { x: 4.3, y: -2, z: -1.2 });
    this.game.ui.toast('The lights come on with a sound like a held breath.');
    this.game.ui.subtitle('Every bulb in the basement wakes up at once.', 'Saman', 4);
    this.playerScare(0.35);
    this.refreshObjective();
    this.game.checkpoint('power');
    this.timer(3.0, () => {
      this.spawnGuest({ x: -7.4, y: -3.6, z: -6.6 }, { mode: 'vanish', facing: Math.PI * 0.75 });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  hidden room                                                        */
  /* ------------------------------------------------------------------ */
  onFalseWallUse() {
    const f = this.flags;
    if (f.wallOpened) return;
    if (!this.game.inventory.has('crowbar')) {
      this.game.ui.subtitle('The wallpaper is loose here. Underneath, the wall is not the same colour. You need something to lever it.', 'Saman', 6);
      this.game.audio.play('knock_single', { x: -5.0, y: 15.4, z: 7.9, volume: 0.7 });
      return;
    }
    f.wallOpened = true;
    const b = this.game.building;
    const fw = b.falseWall;
    this.game.audio.play('door_creak_long', { x: -5.0, y: 15.4, z: 7.9, volume: 1.2 });
    this.game.audio.play('thud', { x: -5.0, y: 15.4, z: 7.9, volume: 1.0 });
    this.game.physics.removeCollider(fw.collider);
    this.tweens.push({
      obj: fw.mesh, t: 0, dur: 1.8,
      update: (k) => {
        fw.mesh.position.z = 7.86 + k * 0.62;
        fw.mesh.rotation.z = k * 0.18;
        fw.mesh.position.x = -5.0 + k * 0.55;
      }
    });
    this.game.building.setHiddenRoomLight(true);
    this.playerScare(0.8);
    this.setChapter(6);
    this.timer(1.6, () => {
      if (this.game.guest.active) this.game.guest.despawn('script', true);
      this.spawnGuest({ x: -4.4, y: 14.4, z: 10.6 }, { mode: 'approach', facing: Math.PI, duration: 999, stinger: true, blocking: false, stopAt: 2.5 });
      this.game.ui.subtitle('There is a chair. There has always been a chair.', 'Saman', 6);
    });
    this.game.checkpoint('wall_open');
  }

  /* ------------------------------------------------------------------ */
  /*  endings                                                            */
  /* ------------------------------------------------------------------ */
  onGuestInteract() {
    const mem = Object.values(this.flags.memories).filter(Boolean).length;
    if (mem < 3) {
      this.game.ui.choose(
        'THE GUEST',
        'He is not looking at you. He is looking at the space where you are standing, the way you look at a chair you remember sitting in.',
        [
          { label: 'LEAVE THE ROOM', value: 'leave' },
          { label: 'STAY A MOMENT LONGER', value: 'stay' }
        ],
        (v) => {
          if (v === 'stay') this.triggerEnding('stay');
          else this.game.ui.subtitle('You back out of the room. He does not follow. He has never had to.', 'Saman', 5);
        }
      );
      return;
    }
    this.game.ui.choose(
      'THE GUEST',
      'He turns his head. It is your face, younger, and it has been waiting a very long time for you to arrive.',
      [
        { label: 'SAY HIS NAME', value: 'remember' },
        { label: 'TAKE HIS HAND', value: 'stay' }
      ],
      (v) => {
        if (v === 'remember') this.triggerEnding('remember');
        else this.triggerEnding('stay');
      }
    );
  }

  onFrontDoorUse() {
    if (this.flags.ending) return;
    if (this.flags.apt19Entered && !this.flags.wallOpened) {
      this.game.ui.choose(
        'THE DOOR',
        'The street is out there. Cold air, wet pavement, a life in which none of this happened.',
        [
          { label: 'LEAVE THE BUILDING', value: 'forget' },
          { label: 'GO BACK INSIDE', value: 'stay' }
        ],
        (v) => {
          if (v === 'forget') this.triggerEnding('forget');
        }
      );
      return;
    }
    return false;
  }

  triggerEnding(key) {
    if (this.flags.ending) return;
    this.flags.ending = key;
    const mem = Object.values(this.flags.memories).filter(Boolean).length;
    const secs = Math.floor((Date.now() - this.startTime) / 1000);
    const time = `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s`;
    this.game.player.enabled = false;
    this.game.ui.fadeOut(1600);
    this.game.audio.setHeartbeat(false);
    this.game.audio.stopAll();
    if (key === 'remember') this.game.audio.play('chapter', { volume: 1.0 });
    else this.game.audio.play('stinger', { volume: 0.9 });
    this.timer(1.8, () => {
      this.game.state = 'ending';
      this.game.ui.fadeIn(1200);
      this.game.ui.showEnding(key, { time, memories: mem, ending: key === 'remember' ? 1 : key === 'stay' ? 2 : 3 });
      this.endingsSeen.push(key);
      this.game.save.clear();
    });
  }

  /* ------------------------------------------------------------------ */
  /*  guest & scares                                                     */
  /* ------------------------------------------------------------------ */
  spawnGuest(pos, opts = {}) {
    if (this.game.guest.active) return;
    this.game.guest.spawn(pos, opts);
    this.flags.guestSeen++;
  }

  playerScare(strength = 0.4) {
    this.game.player.addShake(strength);
    this.game.player.flashlightFlicker = 1;
    this.game.ui.flashDamage(strength * 0.5, 700);
    this.game.post.dreadBoost = Math.max(this.game.post.dreadBoost || 0, strength);
  }

  timer(sec, fn) {
    this.timers.push({ t: sec, fn });
  }

  /* ------------------------------------------------------------------ */
  /*  per-frame logic                                                    */
  /* ------------------------------------------------------------------ */
  update(dt) {
    if (!this.started) return;
    const g = this.game;
    const p = g.player.position;
    const f = this.flags;

    // timers
    for (let i = this.timers.length - 1; i >= 0; i--) {
      this.timers[i].t -= dt;
      if (this.timers[i].t <= 0) {
        const fn = this.timers[i].fn;
        this.timers.splice(i, 1);
        fn();
      }
    }
    // tweens
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) this.tweens.splice(i, 1);
    }

    /* ---- entry ---- */
    if (!f.enteredBuilding && p.z < 11.4 && p.y < 1.5 && Math.abs(p.x) < 3) {
      f.enteredBuilding = true;
      this.setChapter(1);
      g.audio.play('door_close', { x: 0, y: 1.5, z: 12 });
      g.ui.subtitle('The door closes behind you with a sound like a full stop.', 'Saman', 5);
      this.timer(2.5, () => {
        g.audio.play('phone_ring', { x: -3.6, y: 1.4, z: 8.6, duration: 9000 });
        g.ui.subtitle('The reception telephone is ringing.', '', 4);
      });
    }

    /* ---- reception key ---- */
    if (f.enteredBuilding && !f.receptionSearched && p.z > 6.5 && p.z < 10.5 && p.x < -2.0 && p.y < 1.5) {
      f.receptionSearched = true;
      g.ui.subtitle('The desk drawer is open a finger\u2019s width. Someone left in a hurry, or arrived in one.', 'Saman', 5);
    }

    /* ---- apartment 12 entered ---- */
    if (!f.apt12Entered && p.x > 2.0 && Math.abs(p.y - 7.2) < 2.5 && p.z < 1.5 && p.z > -7.4) {
      f.apt12Entered = true;
      this.setChapter(2);
      g.ui.subtitle('It smells like her. Lavender and cold radiators.', 'Saman', 5);
      this.timer(4, () => {
        if (!this.flags.noteSpawned) this.spawnGuest({ x: 0.2, y: 7.2, z: -6.4 }, { mode: 'vanish', facing: 0 });
        g.audio.play('knock_single', { x: 1.5, y: 8.2, z: -4.5, volume: 0.7 });
      });
    }

    /* ---- apartment 19 entered ---- */
    if (!f.apt19Entered && p.y > 13.5 && p.z > -5.0 && p.z < 8.5) {
      f.apt19Entered = true;
      this.setChapter(5);
      g.ui.subtitle('This is not an apartment. This is the house on Valiasr Street, rebuilt plank for plank, forty years after it was sold.', 'Saman', 8);
      this.timer(5, () => {
        this.spawnGuest({ x: 0, y: 14.4, z: -4.2 }, { mode: 'vanish', facing: 0 });
        g.audio.play('slam', { x: 0, y: 15.5, z: -5.2, volume: 0.8 });
      });
      g.checkpoint('apt19');
    }

    /* ---- floor tracking for encounters ---- */
    const level = Math.round(p.y);
    if (!this.visitedFloors.has(level)) {
      this.visitedFloors.add(level);
      if (level === 11 && this.chapter >= 3 && !this.flags.knockDone) {
        this.timer(6, () => {
          if (this.game.player.position.y > 9) {
            this.spawnGuest({ x: 0.9, y: 10.8, z: 7.4 }, { mode: 'vanish', facing: Math.PI });
          }
        });
      }
    }

    /* ---- ambient events ---- */
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0 && this.chapter >= 2) {
      this.ambientTimer = 22 + Math.random() * 26;
      this.ambientEvent();
    }

    /* ---- guest cooldown ---- */
    this.guestCooldown -= dt;

    /* ---- dread from guest ---- */
    if (g.guest.active) {
      g.post.dreadBoost = Math.max(g.post.dreadBoost || 0, g.guest.dread);
    }
  }

  ambientEvent() {
    const g = this.game;
    const p = g.player.position;
    const roll = Math.random();
    if (roll < 0.22) {
      // a knock behind a nearby door
      const door = g.building.doorList
        .filter((d) => d.isApartment)
        .sort((a, b) => a.group.position.distanceTo(p) - b.group.position.distanceTo(p))[0];
      if (door) {
        g.audio.play('knock', { x: door.group.position.x, y: door.group.position.y + 1.2, z: door.group.position.z, volume: 0.8 });
      }
    } else if (roll < 0.4) {
      g.audio.play('whisper', {
        x: p.x + (Math.random() - 0.5) * 4, y: p.y + 1.4, z: p.z + (Math.random() - 0.5) * 4, volume: 0.6
      });
      g.ui.subtitle('...something is counting...', '', 3);
    } else if (roll < 0.55) {
      this.playerScare(0.25);
      g.audio.play('static', { volume: 0.4 });
    } else if (roll < 0.68) {
      g.audio.play('slam', {
        x: p.x + (Math.random() - 0.5) * 10, y: p.y, z: p.z + (Math.random() - 0.5) * 10, volume: 0.7
      });
      this.playerScare(0.2);
    } else if (roll < 0.8) {
      // a door in the corridor opens by itself
      const near = g.building.doorList.filter((d) => !d.isOpen && d.group.position.distanceTo(p) < 14 && d.isApartment);
      if (near.length) {
        const d = near[Math.floor(Math.random() * near.length)];
        d.open();
        g.audio.play('door_creak_long', { x: d.group.position.x, y: d.group.position.y + 1, z: d.group.position.z, volume: 0.9 });
        g.ui.subtitle('A door opens on its own, and stays open.', '', 3.5);
      }
    } else if (roll < 0.9) {
      g.player.flashlightFlicker = 0.9;
      g.audio.play('thud', { x: p.x, y: p.y + 3, z: p.z, volume: 0.5 });
    } else {
      // THE GUEST at the edge of the space, briefly
      if (this.guestCooldown <= 0 && !g.guest.active) {
        const dirs = [[0, 6], [0, -6], [5, 0], [-5, 0]];
        const d = dirs[Math.floor(Math.random() * dirs.length)];
        const pos = { x: p.x + d[0], y: p.y, z: p.z + d[1] };
        // keep it inside the building bounds
        if (Math.abs(pos.x) < 8 && pos.z > -11 && pos.z < 11) {
          this.spawnGuest(pos, { mode: 'vanish', facing: Math.atan2(p.x - pos.x, p.z - pos.z) });
          this.guestCooldown = 45;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  save / load                                                        */
  /* ------------------------------------------------------------------ */
  serialize() {
    return {
      chapter: this.chapter,
      flags: JSON.parse(JSON.stringify(this.flags)),
      knockProgress: this.knockProgress,
      player: this.game.player.serialize(),
      inventory: this.game.inventory.serialize(),
      doors: this.game.building.doorList.map((d) => ({ id: d.id, locked: d.locked, open: d.isOpen })),
      sealedWall: this.game.building.sealedWall?.opened || false,
      wallOpened: this.flags.wallOpened,
      startTime: this.startTime
    };
  }

  deserialize(data) {
    if (!data) return;
    this.flags = { ...this.defaultFlags(), ...(data.flags || {}) };
    this.flags.memories = { ...this.defaultFlags().memories, ...(data.flags?.memories || {}) };
    this.chapter = data.chapter || 1;
    this.knockProgress = data.knockProgress || 0;
    this.startTime = data.startTime || Date.now();
    this.game.inventory.deserialize(data.inventory || []);

    const byId = new Map(this.game.building.doorList.map((d) => [d.id, d]));
    for (const ds of data.doors || []) {
      const d = byId.get(ds.id);
      if (!d) continue;
      d.locked = ds.locked;
      if (ds.open) d.open(); else d.close();
    }
    if (data.sealedWall) {
      const sw = this.game.building.sealedWall;
      if (sw && !sw.opened) {
        sw.opened = true;
        this.game.physics.removeCollider(sw.collider);
        sw.mesh.position.y = sw.y + 1.48 - 3.2;
        sw.mesh.position.x = -1.05;
      }
    }
    if (this.flags.wallOpened) {
      const fw = this.game.building.falseWall;
      if (fw) {
        this.game.physics.removeCollider(fw.collider);
        fw.mesh.position.z = 8.48;
        fw.mesh.position.x = -4.45;
        this.game.building.setHiddenRoomLight(true);
      }
    }
    if (this.flags.powerOn) this.game.building.setPower(true);
    this.started = true;
    this.refreshObjective();
  }
}
