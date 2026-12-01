/**
 * TouchControls — the whole mobile input surface.
 *
 *   left thumb  → floating joystick (walk; push to the rim to sprint)
 *   right thumb → drag to look, tap to interact with whatever is in the crosshair
 *   buttons     → flashlight, pockets, crouch, pause, fullscreen
 *
 * Everything writes into the same Input object the keyboard and mouse use, so
 * the rest of the game does not know or care which device is being used.
 */
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.visible = false;
    this.stickId = null;
    this.stickOrigin = { x: 0, y: 0 };
    this.lookId = null;
    this.lookLast = { x: 0, y: 0 };
    this.lookStart = { x: 0, y: 0, t: 0, moved: 0 };
    this.stickRadius = 54;
    this.crouching = false;
    this.build();
  }

  build() {
    const root = document.createElement('div');
    root.id = 'touchUI';
    root.className = 'hidden';
    root.innerHTML = `
      <div id="lookZone"></div>

      <div id="stickZone">
        <div id="stickBase">
          <div id="stickKnob"></div>
          <span class="stick-hint">MOVE</span>
        </div>
      </div>

      <div id="touchRight">
        <button class="tbtn" data-act="use" aria-label="Interact"><b>E</b><span>USE</span></button>
        <button class="tbtn" data-act="flash" aria-label="Flashlight"><b>&#9788;</b><span>LIGHT</span></button>
        <button class="tbtn" data-act="pockets" aria-label="Inventory"><b>&#9670;</b><span>POCKETS</span></button>
        <button class="tbtn" data-act="crouch" aria-label="Crouch"><b>&#9662;</b><span>CROUCH</span></button>
      </div>

      <div id="touchTop">
        <button class="tbtn tiny" data-act="full" aria-label="Fullscreen">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M4 9V4h5M20 15v5h-5M20 9V4h-5M4 15v5h5" />
          </svg>
        </button>
        <button class="tbtn tiny" data-act="pause" aria-label="Pause">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
            <rect x="7" y="5" width="3.2" height="14" /><rect x="13.8" y="5" width="3.2" height="14" />
          </svg>
        </button>
      </div>
    `;
    document.body.appendChild(root);

    this.root = root;
    this.lookZone = root.querySelector('#lookZone');
    this.stickZone = root.querySelector('#stickZone');
    this.stickBase = root.querySelector('#stickBase');
    this.stickKnob = root.querySelector('#stickKnob');
    this.buttons = [...root.querySelectorAll('.tbtn')];
    this.bind();
  }

  bind() {
    const el = this.lookZone;

    /* ---------------- look & tap ---------------- */
    el.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
      this.lookStart = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
      try { el.setPointerCapture?.(e.pointerId); } catch (err) {}
      e.preventDefault();
    }, { passive: false });

    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      const dx = e.clientX - this.lookLast.x;
      const dy = e.clientY - this.lookLast.y;
      this.lookLast = { x: e.clientX, y: e.clientY };
      this.lookStart.moved += Math.hypot(dx, dy);
      this.input.addLook(dx, dy);
      e.preventDefault();
    }, { passive: false });

    const endLook = (e) => {
      if (e.pointerId !== this.lookId) return;
      const dur = performance.now() - this.lookStart.t;
      if (this.lookStart.moved < 14 && dur < 320) this.useCurrent();
      this.lookId = null;
    };
    el.addEventListener('pointerup', endLook);
    el.addEventListener('pointercancel', endLook);

    /* ---------------- floating joystick ---------------- */
    this.stickZone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      try { this.stickZone.setPointerCapture?.(e.pointerId); } catch (err) {}
      this.placeStick(e.clientX, e.clientY);
      this.updateStick(e.clientX, e.clientY);
      e.preventDefault();
      e.stopPropagation();
    }, { passive: false });

    this.stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      this.updateStick(e.clientX, e.clientY);
      e.preventDefault();
    }, { passive: false });

    const endStick = (e) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.input.setStick(0, 0);
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
      this.stickBase.classList.remove('live');
      e.preventDefault();
    };
    this.stickZone.addEventListener('pointerup', endStick);
    this.stickZone.addEventListener('pointercancel', endStick);

    /* ---------------- buttons ---------------- */
    for (const btn of this.buttons) {
      const act = btn.dataset.act;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('down');
        this.press(act);
      }, { passive: false });
      const up = (e) => { e.preventDefault(); btn.classList.remove('down'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', () => btn.classList.remove('down'));
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  placeStick(x, y) {
    const rect = this.stickBase.parentElement.getBoundingClientRect();
    const left = x - rect.left;
    const top = y - rect.top;
    this.stickBase.style.left = `${left}px`;
    this.stickBase.style.top = `${top}px`;
    this.stickBase.classList.add('live');
  }

  updateStick(x, y) {
    let dx = x - this.stickOrigin.x;
    let dy = y - this.stickOrigin.y;
    const len = Math.hypot(dx, dy);
    const r = this.stickRadius;
    if (len > r) { dx = (dx / len) * r; dy = (dy / len) * r; }
    this.stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    this.input.setStick(dx / r, -dy / r);
  }

  press(act) {
    const g = this.game;
    switch (act) {
      case 'use': this.useCurrent(); break;
      case 'flash':
        if (g.player) g.player.toggleFlashlight();
        break;
      case 'pockets':
        /* while a panel is up this button is the way back out: it closes the
           pockets (or the document you are reading) instead of doing nothing */
        if (g.ui.state.modal === 'inventory') { g.ui.closeInventory(); break; }
        if (g.ui.state.modal === 'reader') { g.ui.closeReader(); break; }
        if (g.state === 'playing' && !g.ui.anyModalOpen()) g.ui.toggleInventory();
        break;
      case 'crouch':
        this.crouching = !this.crouching;
        g.input.setVirtualKey('ControlLeft', this.crouching);
        this.buttons.find((b) => b.dataset.act === 'crouch')?.classList.toggle('active', this.crouching);
        break;
      case 'pause':
        if (g.state === 'playing') g.pause();
        break;
      case 'full':
        this.toggleFullscreen();
        break;
      default: break;
    }
  }

  useCurrent() {
    const g = this.game;
    if (g.state !== 'playing' || g.ui.anyModalOpen()) return;
    g.input.virtualPress('KeyE');
  }

  toggleFullscreen() {
    const d = document;
    const el = d.documentElement;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      try { req?.call(el); } catch (e) {}
      try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch (e) {}
    } else {
      try { (d.exitFullscreen || d.webkitExitFullscreen)?.call(d); } catch (e) {}
    }
  }

  /** called every frame; only touches the DOM when the state actually changes */
  setVisible(on) {
    if (on === this.visible) return;
    this.visible = on;
    this.root.classList.toggle('hidden', !on);
    if (!on) {
      this.input.setStick(0, 0);
      this.stickId = null;
      this.lookId = null;
      this.stickBase.classList.remove('live');
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
      this.stickBase.style.left = '';
      this.stickBase.style.top = '';
    }
  }

  /** flashlight button state is driven by the player, keep the UI in sync */
  syncFlash(on) {
    const b = this.buttons.find((x) => x.dataset.act === 'flash');
    if (b) b.classList.toggle('active', !!on);
  }
}
