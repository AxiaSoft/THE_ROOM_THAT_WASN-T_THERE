import * as THREE from 'three';
import { Engine, QUALITY } from './core/engine.js';
import { Physics } from './core/physics.js';
import { Input } from './core/input.js';
import { Player } from './core/player.js';
import { PostFX } from './core/postfx.js';
import { AudioEngine } from './systems/audio.js';
import { Interaction } from './systems/interaction.js';
import { Inventory } from './systems/inventory.js';
import { SaveSystem } from './systems/save.js';
import { Story } from './systems/story.js';
import { Guest } from './systems/guest.js';
import { Building } from './world/building.js';
import { MenuScene } from './world/menuScene.js';
import { UI } from './ui/ui.js';
import { TouchControls } from './ui/touch.js';
import { setAnisotropy } from './world/materials.js';

const TIPS_DESKTOP = [
  'Press F to use the flashlight.',
  'TAB opens your pockets. Click an item to examine it.',
  'Most doors in this building are locked. That is not a bug.',
  'Read the backs of photographs.',
  'If something knocks, do not open the door.',
  'The building has eighteen apartments.'
];

const TIPS_TOUCH = [
  'Drag on the right side of the screen to look around.',
  'Left thumb walks. Push the stick all the way out to run.',
  'Tap the screen, or the E button, to use what you are looking at.',
  'The &#9788; button is your flashlight. It starts on.',
  'POCKETS holds everything you pick up. Tap an item to examine it.',
  'Turn the phone sideways — it is built for landscape.',
  'Headphones make the building worse. In a good way.'
];
const TIPS = isTouchDevice() ? TIPS_TOUCH : TIPS_DESKTOP;

class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.engine = new Engine(this.canvas);
    this.physics = new Physics(this);
    this.audio = new AudioEngine();
    this.save = new SaveSystem();
    this.state = 'boot';
    this.aniso = 4;
    this.suppressPause = false;
    this.clockTime = 0;
    this.autosaveTimer = 0;
    this.post = null;
    this.building = null;
    this.player = null;
    this.guest = null;
    this.story = null;
    this.menuScene = null;
    this.qualityName = 'high';
    this.isTouch = isTouchDevice();
  }

  async boot() {
    const ui = new UI(this);
    this.ui = ui;
    ui.setLoading(0.04, 'Waking the renderer\u2026', TIPS[0]);

    if (!this.engine.init()) {
      ui.showFatal('WebGL could not be initialised on this system.');
      return;
    }
    this.ui.settings.quality = this.ui.settings.quality || (this.isTouch ? 'mobile' : 'high');
    this.engine.setQuality(this.ui.settings.quality);
    this.aniso = QUALITY[this.ui.settings.quality]?.aniso ?? 4;
    this.qualityName = this.ui.settings.quality;

    this.scene = this.engine.scene;
    this.camera = this.engine.camera;

    // a whisper of ambient light: the building is dark but never pitch black
    this.hemi = new THREE.HemisphereLight(0x51628a, 0x1a1712, 1.5);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0x2f3850, 1.25);
    this.scene.add(this.ambient);

    this.post = new PostFX(this.engine);
    this.post.dreadBoost = 0;

    ui.setLoading(0.12, 'Loading physics\u2026', TIPS[2]);
    try {
      await this.physics.init();
    } catch (e) {
      console.error(e);
      ui.showFatal('The physics engine failed to load. Please reload the page.');
      return;
    }

    ui.setLoading(0.3, 'Generating materials\u2026', TIPS[1]);
    await frame();

    this.input = new Input(this.canvas);
    if (this.isTouch) {
      this.input.setTouchMode(true);
      this.touchUI = new TouchControls(this);
    }
    // touch devices get the mobile preset unless the player chose otherwise
    if (this.isTouch && !localStorage.getItem('rnt_settings')) {
      this.ui.settings.quality = 'mobile';
      this.ui.saveSettings();
    }
    this.inventory = new Inventory(this);
    this.interaction = new Interaction(this.camera, this.input, ui, this.audio);
    this.story = new Story(this);
    this.guest = new Guest(this);

    ui.setLoading(0.45, 'Building the apartment block\u2026', TIPS[5]);
    await frame();

    this.building = new Building(this);
    try {
      this.building.build();
    } catch (e) {
      console.error('Building failed', e);
    }
    this.buildBoundaries();

    ui.setLoading(0.7, 'Hanging the wallpaper\u2026', TIPS[3]);
    await frame();

    // player
    this.player = new Player(this, { x: 0, y: 0, z: 15.2, yaw: 0 });
    this.player.enabled = false;

    ui.setLoading(0.82, 'Lighting the corridor\u2026', TIPS[4]);
    this.menuScene = new MenuScene(this.engine);
    await frame();

    this.applySettings(this.ui.settings, true);

    ui.setLoading(0.92, 'Compiling shaders\u2026', TIPS[6 % TIPS.length]);
    await frame();
    try {
      this.engine.renderer.compile(this.scene, this.camera);
      this.engine.renderer.compile(this.menuScene.scene, this.menuScene.camera);
    } catch (e) { /* not fatal */ }

    ui.setLoading(1.0, 'Ready.', '');
    await sleep(380);

    this.bindGlobalEvents();
    this.engine.clock.getDelta();

    const auto = sessionStorage.getItem('rnt_auto');
    sessionStorage.removeItem('rnt_auto');
    if (auto === 'new') {
      this.ui.showHUD();
      await this.startNewGame();
    } else {
      this.state = 'menu';
      this.ui.showMenu();
    }
    this.loop();
  }

  /** invisible walls that keep the player inside the play space */
  buildBoundaries() {
    const b = (x, y, z, hx, hy, hz) => this.physics.addBox({ x, y, z }, { x: hx, y: hy, z: hz });
    // street sides / rear are already walls; add a couple of safety caps
    b(0, 6, 20.2, 22, 8, 0.5);      // behind the player on the street
    b(-11.6, 6, 0, 0.5, 8, 26);     // far west
    b(11.6, 6, 0, 0.5, 8, 26);      // far east
    b(0, 6, -16.5, 22, 8, 0.5);     // far north
  }

  /* ------------------------------------------------------------------ */
  /*  settings                                                          */
  /* ------------------------------------------------------------------ */
  applySettings(s, initial = false) {
    this.engine.setQuality(s.quality);
    this.qualityName = s.quality;
    this.aniso = QUALITY[s.quality]?.aniso ?? 4;
    if (!initial) setAnisotropy(this.aniso);
    this.post?.setEnabled(s.post !== false);
    this.input.sensitivity = s.sens / 100;
    this.input.invertY = !!s.invertY;
    this.engine.baseFov = s.fov;
    this.engine.resize();
    if (this.player) {
      this.player.headBobEnabled = !!s.bob;
      this.player.flashlight.castShadow = !!QUALITY[s.quality]?.flashlightShadow;
      this.player.flashlight.shadow.mapSize.set(
        QUALITY[s.quality]?.shadowMap ?? 1024,
        QUALITY[s.quality]?.shadowMap ?? 1024
      );
    }
    this.audio.setVolumes({ master: s.master / 100, amb: s.amb / 100, sfx: s.sfx / 100 });
    if (this.scene?.fog) this.scene.fog.density = QUALITY[s.quality]?.fog ?? 0.034;
  }

  /* ------------------------------------------------------------------ */
  /*  pointer lock                                                      */
  /* ------------------------------------------------------------------ */
  releasePointer() {
    this.suppressPause = true;
    this.input.releaseLock();
    setTimeout(() => { this.suppressPause = false; }, 350);
  }

  restorePointerIfPlaying() {
    if (this.state === 'playing' && !this.ui.anyModalOpen()) {
      this.suppressPause = true;
      this.input.requestLock();
      setTimeout(() => { this.suppressPause = false; }, 350);
    }
  }

  /** called if a touch arrives on a device we had classified as desktop */
  enableTouchMode() {
    if (this.isTouch) return;
    const mm = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
    const mobileUA = /Android|iPhone|iPod|iPad|Mobile|Silk|Kindle/i.test(navigator.userAgent || '');
    if (!mobileUA && mm('(hover: hover)')) return;   // a touchscreen laptop, not a phone
    this.isTouch = true;
    this.input.setTouchMode(true);
    this.touchUI = this.touchUI || new TouchControls(this);
    this.ui.adaptForTouch();
    if (this.qualityName === 'high' && !localStorage.getItem('rnt_settings')) {
      this.ui.settings.quality = 'mobile';
      this.ui.saveSettings();
      this.applySettings(this.ui.settings);
    }
    if (this.state === 'playing') this.touchUI.setVisible(true);
  }

  bindGlobalEvents() {
    window.addEventListener('touchstart', () => this.enableTouchMode(), { passive: true });
    this.input.on('unlock', () => {
      if (this.state === 'playing' && !this.suppressPause && !this.ui.anyModalOpen()) {
        this.pause();
      }
    });
    this.canvas.addEventListener('mousedown', () => {
      if (this.state === 'playing' && !this.input.locked && !this.ui.anyModalOpen()) {
        this.suppressPause = true;
        this.input.requestLock();
        setTimeout(() => { this.suppressPause = false; }, 350);
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        if (this.state === 'playing') this.ui.toggleInventory();
        return;
      }
      if (e.code === 'Escape') {
        if (this.ui.state.modal === 'reader') { this.ui.closeReader(); return; }
        if (this.ui.state.modal === 'inventory') { this.ui.closeInventory(); return; }
        if (this.ui.state.modal === 'lock') { this.ui.closeLock(); return; }
        if (this.ui.state.modal === 'cassette') { this.ui.closeCassette(); return; }
        if (this.state === 'playing' && !this.input.locked) this.pause();
        return;
      }
      if (e.code === 'KeyE' && this.ui.state.modal === 'reader') { this.ui.closeReader(); return; }
      if (this.state !== 'playing') return;
      if (e.code === 'KeyF' && !this.ui.anyModalOpen()) {
        this.player.toggleFlashlight();
      }
    });
    window.addEventListener('resize', () => {
      this.post?.resize();
      this.menuScene?.resize();
    });
    document.addEventListener('contextmenu', (e) => { if (this.state === 'playing') e.preventDefault(); });
  }

  /* ------------------------------------------------------------------ */
  /*  menu                                                              */
  /* ------------------------------------------------------------------ */
  async onMenuAction(act) {
    switch (act) {
      case 'new':
        await this.startNewGame();
        break;
      case 'continue':
        await this.continueGame();
        break;
      case 'settings':
        this.ui.openSettings(false);
        break;
      case 'quit':
        this.ui.choose('THE BUILDING', 'You could simply close the tab and never think about the nineteenth apartment again. That is, historically, what people do.', [
          { label: 'STAY ON THE MENU', value: 'back' },
          { label: 'LEAVE ANYWAY', value: 'leave' }
        ], (v) => {
          if (v === 'leave') {
            this.ui.fadeOut(1200);
            setTimeout(() => {
              this.ui.showEnding('forget', { memories: 0, ending: 3 });
            }, 1300);
          }
        });
        break;
      default: break;
    }
  }

  async startNewGame() {
    await this.audio.init();
    this.audio.startAmbience();
    if (this.state === 'menu' || this.state === 'boot') {
      this.ui.showHUD();
      this.state = 'playing';
      this.ui.fadeIn(1200);
      this.ui.fadeOut(10);
      setTimeout(() => this.ui.fadeIn(1400), 60);
      this.player.setPosition({ x: 0, y: 0.1, z: 15.2 }, 0);
      this.player.enabled = true;
      this.player.setFlashlight(true);
      this.story.reset();
      this.story.startTime = Date.now();
      this.story.started = true;
      this.story.setChapter(1);
      this.ui.setObjective('Go inside. The front door of number 18 is unlocked.');
      this.ui.subtitle('It has been six months since the funeral. The building looks smaller than you remember.', 'Saman', 7);
      this.audio.startAmbience();
      this.input.requestLock();
      this.checkpoint('start');
      this.ui.updateSaveInfo();
    } else {
      // fresh world for a replay
      sessionStorage.setItem('rnt_auto', 'new');
      location.reload();
    }
  }

  async continueGame() {
    const data = await this.save.load();
    if (!data) { this.ui.toast('No save found.'); return; }
    await this.audio.init();
    this.ui.showHUD();
    this.state = 'playing';
    this.player.enabled = true;
    this.story.deserialize(data);
    this.player.deserialize(data.player);
    this.story.started = true;
    this.audio.startAmbience();
    this.ui.fadeOut(10);
    setTimeout(() => this.ui.fadeIn(1200), 60);
    this.input.requestLock();
    this.ui.toast('Welcome back.');
  }

  checkpointNow(reason = 'auto') {
    if (!this.story || !this.player) return Promise.resolve(false);
    try {
      const data = this.story.serialize();
      data.reason = reason;
      return this.save.save(data);
    } catch (e) {
      console.warn('save failed', e);
      return Promise.resolve(false);
    }
  }

  checkpoint(reason = 'auto') { return this.checkpointNow(reason); }

  /* ------------------------------------------------------------------ */
  /*  pause / quit                                                      */
  /* ------------------------------------------------------------------ */
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.openPause();
    this.checkpoint('pause');
  }

  resumeFromPause() {
    this.ui.closePause();
    this.state = 'playing';
    this.restorePointerIfPlaying();
  }

  async saveAndQuit() {
    await this.checkpointNow('quit');
    this.ui.closePause();
    sessionStorage.setItem('rnt_auto', 'menu');
    location.reload();
  }

  returnToMenu() {
    sessionStorage.setItem('rnt_auto', 'menu');
    location.reload();
  }

  /* ------------------------------------------------------------------ */
  /*  facade used by world / interaction code                           */
  /* ------------------------------------------------------------------ */
  // convenience alias so world code can read story flags
  get flags() { return this.story ? this.story.flags : {}; }

  interact(object, opts) { return this.interaction.register(object, opts); }
  takeItem(id, mesh, opts) { this.story.takeItem(id, mesh, opts); }
  readDoc(id) { this.ui.readDoc(id); }
  openLock(title, sub, digits, cb) { this.ui.openLock(title, sub, digits, cb); }
  useTapePlayer() { this.story.useTapePlayer(); }
  useFuseBox() { this.story.useFuseBox(); }

  onDoorUse(door) {
    if (door.tags?.has('front')) {
      const blocked = this.story.onFrontDoorUse();
      if (blocked === false) { /* fall through to normal door behaviour */ }
      if (this.story.flags.ending) return;
      if (this.story.flags.apt19Entered && !this.story.flags.wallOpened) return;
    }
    this.story.onDoorUse(door);
  }

  /* ------------------------------------------------------------------ */
  /*  loop                                                              */
  /* ------------------------------------------------------------------ */
  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = this.engine.beginFrame();
    this.clockTime += dt;

    if (this.state === 'menu' || this.state === 'boot') {
      if (this.menuScene) {
        this.menuScene.update(dt);
        this.engine.renderer.render(this.menuScene.scene, this.menuScene.camera);
      }
      return;
    }

    const playing = this.state === 'playing';
    /* On touch the panels cover the whole screen and carry their own CLOSE
       control, so the floating buttons stay out of the way. */
    if (this.touchUI) {
      this.touchUI.setVisible(playing && !(this.isTouch && this.ui.anyModalOpen()));
    }
    if (playing) {
      const modalOpen = this.ui.anyModalOpen();
      this.interaction.enabled = !modalOpen;
      if (!modalOpen) {
        this.player.update(dt, this.input);
        this.interaction.update();
      } else {
        this.player.applyCamera();
        this.ui.setPrompt(null);
        this.input.clearFrame();
      }
      this.physics.step(dt);
      this.building.update(dt, this.clockTime);
      this.guest.update(dt);
      this.story.update(dt);

      // camera listens for audio
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.audio.setListener(this.camera.position, dir, { x: 0, y: 1, z: 0 });
      this.audio.tickAmbience(dt, Math.round(this.player.position.y), this.post.dreadBoost || 0);

      // dread decays
      this.post.dreadBoost = Math.max(0, (this.post.dreadBoost || 0) - dt * 0.5);

      // level visibility & light LOD
      this.building.setActiveLevel(this.player.position.y);
      this.cullLights();

      // adaptive quality: touch devices that cannot hold 30fps drop one tier
      if (this.isTouch && !this._qualityDropped) {
        this._perfTime = (this._perfTime || 0) + dt;
        this._perfFrames = (this._perfFrames || 0) + 1;
        if (this._perfTime > 7) {
          const fps = this._perfFrames / this._perfTime;
          if (fps < 26 && this.qualityName !== 'low') {
            this._qualityDropped = true;
            this.ui.settings.quality = 'low';
            this.ui.saveSettings();
            this.applySettings(this.ui.settings);
            this.ui.toast('Graphics lowered to keep it smooth.');
          }
          this._perfTime = 0;
          this._perfFrames = 0;
        }
      }

      // autosave
      this.autosaveTimer += dt;
      if (this.autosaveTimer > 45) {
        this.autosaveTimer = 0;
        this.checkpoint('auto');
      }
    }

    if (this.post) {
      this.post.update(dt, this.clockTime, Math.min(0.85, this.post.dreadBoost || 0), this.flashFlash || 0);
    }
    this.engine.render();
  }

  /** keep only the nearest lights enabled to protect the frame budget */
  cullLights() {
    const p = this.camera.position;
    const lights = this.building.lights;
    const maxOn = QUILITY_MAX(this.ui.settings.quality);
    const sorted = [];
    for (const l of lights) {
      const d = l.getWorldPosition(_v).distanceTo(p);
      sorted.push({ l, d });
    }
    sorted.sort((a, b) => a.d - b.d);
    for (let i = 0; i < sorted.length; i++) {
      const on = i < maxOn && sorted[i].d < 26 && !sorted[i].l.userData.forcedOff;
      sorted[i].l.visible = on;
    }
  }
}

const _v = new THREE.Vector3();
function QUILITY_MAX(q) {
  return q === 'low' ? 3 : q === 'mobile' ? 4 : q === 'medium' ? 5 : q === 'high' ? 8 : 12;
}

/** touch-first devices: coarse pointer / no hover / a mobile user agent */
function isTouchDevice() {
  const mm = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
  const ua = navigator.userAgent || '';
  const points = navigator.maxTouchPoints || 0;
  if (points === 0) return false;
  if (mm('(pointer: coarse)')) return true;
  if (mm('(hover: none)')) return true;
  // iPad with a trackpad reports a fine pointer; the UA gives it away
  if (/Android|iPhone|iPod|iPad|Mobile|Silk|Kindle/i.test(ua)) return true;
  if (/Macintosh/.test(ua) && points > 1) return true;
  return false;
}

/* ---------------------------------------------------------------- */
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let game;
try {
  game = new Game();
  window.__game = game;
  game.boot().catch((e) => {
    console.error(e);
    const fatal = document.getElementById('fatal');
    document.getElementById('fatalMsg').textContent = 'Something in the building failed to load: ' + e.message;
    document.getElementById('loading').classList.add('hidden');
    fatal.classList.remove('hidden');
  });
} catch (e) {
  console.error(e);
  document.getElementById('loading').classList.add('hidden');
  document.getElementById('fatal').classList.remove('hidden');
  document.getElementById('fatalMsg').textContent = 'Startup error: ' + e.message;
}
