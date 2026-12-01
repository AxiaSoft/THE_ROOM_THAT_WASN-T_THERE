/**
 * Input: keyboard state, pointer-lock mouse look, action bindings.
 */
export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0 };
    this.locked = false;
    this.sensitivity = 1.0;
    this.invertY = false;
    this.enabled = true;
    /* ---- touch ---- */
    this.isTouch = false;
    this.touchSensitivity = 2.15;      // px of finger travel → look radians
    this.stick = { x: 0, y: 0 };        // analog move, -1..1 (y = forward)
    this.touchLook = { dx: 0, dy: 0 };
    this.virtualKeys = new Set();
    this._pressed = new Set();
    this._handlers = { lock: [], unlock: [] };

    this._onKeyDown = (e) => {
      if (e.repeat) { return; }
      const code = e.code;
      // prevent page scroll / quick find etc.
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
      this.keys.add(code);
      this._pressed.add(code);
    };
    this._onKeyUp = (e) => { this.keys.delete(e.code); };
    this._onBlur = () => { this.keys.clear(); this.stick.x = 0; this.stick.y = 0; this.virtualKeys.clear(); };
    this._onMouseMove = (e) => {
      if (!this.locked) return;
      this.mouse.dx += (e.movementX || 0) * this.sensitivity;
      this.mouse.dy += (e.movementY || 0) * this.sensitivity * (this.invertY ? -1 : 1);
    };
    this._onLockChange = () => {
      this.locked = document.pointerLockElement === this.dom;
      (this.locked ? this._handlers.lock : this._handlers.unlock).forEach((fn) => fn());
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('pointerlockchange', this._onLockChange);
  }

  on(evt, fn) { this._handlers[evt]?.push(fn); }

  /* ------------------------------------------------------------------ */
  /*  touch                                                             */
  /* ------------------------------------------------------------------ */
  setTouchMode(on) {
    this.isTouch = !!on;
    if (on) document.body.classList.add('touch');
  }
  /** analog movement, x = strafe right, y = forward */
  setStick(x, y) { this.stick.x = x; this.stick.y = y; }
  /** finger drag in css pixels */
  addLook(dx, dy) {
    const k = this.touchSensitivity * this.sensitivity;
    this.touchLook.dx += dx * k;
    this.touchLook.dy += dy * k * (this.invertY ? -1 : 1);
  }
  virtualPress(code) { this._pressed.add(code); }
  setVirtualKey(code, down) { if (down) this.virtualKeys.add(code); else this.virtualKeys.delete(code); }

  requestLock() {
    if (this.isTouch) return;              // no pointer lock on touch devices
    if (document.pointerLockElement === this.dom) return;
    const p = this.dom.requestPointerLock?.({ unadjustedMovement: false });
    if (p && p.catch) p.catch(() => {});
  }
  releaseLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(code) {
    return this.enabled && (this.keys.has(code) || this.virtualKeys.has(code));
  }
  /** true only on the frame the key went down */
  pressed(code) {
    if (!this._pressed.has(code)) return false;
    this._pressed.delete(code);
    return true;
  }
  consumeMouse() {
    const d = { dx: this.mouse.dx + this.touchLook.dx, dy: this.mouse.dy + this.touchLook.dy };
    this.mouse.dx = 0; this.mouse.dy = 0;
    this.touchLook.dx = 0; this.touchLook.dy = 0;
    return d;
  }
  clearFrame() { this._pressed.clear(); }
}
