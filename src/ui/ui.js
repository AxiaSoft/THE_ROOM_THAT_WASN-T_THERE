import { DOCS, ENDINGS } from '../content.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      loading: $('loading'), loadFill: $('loadFill'), loadStatus: $('loadStatus'), loadTip: $('loadTip'),
      fatal: $('fatal'), fatalMsg: $('fatalMsg'),
      menu: $('menu'), hud: $('hud'), prompt: $('prompt'), promptText: $('promptText'),
      crosshair: $('crosshair'), subtitle: $('subtitle'), toast: $('toast'), objective: $('objText'),
      chapter: $('chapter'), chNum: $('chNum'), chName: $('chName'), fade: $('fadeout'),
      flashIcon: $('flashIcon'), inventory: $('inventory'), reader: $('reader'),
      paperHead: $('paperHead'), paperBody: $('paperBody'), lock: $('lock'), lockTitle: $('lockTitle'),
      lockSub: $('lockSub'), dials: $('dials'), lockMsg: $('lockMsg'), lockTry: $('lockTry'), lockCancel: $('lockCancel'),
      cassette: $('cassette'), cassLabel: $('cassLabel'), cassTranscript: $('cassTranscript'),
      cassPlay: $('cassPlay'), cassStop: $('cassStop'), cassClose: $('cassClose'), cassTime: $('cassTime'),
      reelL: $('reelL'), reelR: $('reelR'),
      settings: $('settings'), pause: $('pause'), ending: $('ending'), endKicker: $('endKicker'),
      endTitle: $('endTitle'), endText: $('endText'), endStats: $('endStats'), menuSaveInfo: $('menuSaveInfo'),
      clickToPlay: $('clickToPlay'), damage: $('damage')
    };
    this.state = { subtitleTimer: 0, toastTimer: 0, modal: null, chapterTimer: 0 };
    this.settings = this.loadSettings();
    this.cassette = null;
    this.bindSettings();
    this.bindMenu();
    if (game.isTouch) this.adaptForTouch();
    this.lockDigits = 3;
    this.lockValue = [0, 0, 0];
    this.lockCb = null;
  }

  /** swap the keyboard vocabulary for touch vocabulary */
  adaptForTouch() {
    const kbd = document.querySelector('#prompt kbd');
    if (kbd) kbd.textContent = 'TAP';
    const invHint = $('invHint');
    if (invHint) invHint.textContent = 'tap an item to examine \u00b7 tap outside to close';
    const foot = $('paperFoot');
    if (foot) foot.textContent = 'tap anywhere to put it away';
    const pauseNote = document.querySelector('.pause-note');
    if (pauseNote) pauseNote.textContent = 'The building waits.';
    const hint = $('menuHint');
    if (hint) hint.innerHTML = 'TAP TO BEGIN &nbsp;&middot;&nbsp; HEADPHONES RECOMMENDED';
    const endBack = $('endBack');
    if (endBack) endBack.textContent = 'RETURN TO THE MENU';
  }

  /* ---------------- settings ---------------- */
  defaultSettings() {
    return {
      master: 80, amb: 70, sfx: 85, sens: 100, fov: 72, quality: 'high',
      post: true, bob: true, invertY: false, subs: true
    };
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem('rnt_settings');
      if (raw) return { ...this.defaultSettings(), ...JSON.parse(raw) };
    } catch (e) {}
    return this.defaultSettings();
  }

  saveSettings() {
    try { localStorage.setItem('rnt_settings', JSON.stringify(this.settings)); } catch (e) {}
  }

  applySettings() {
    const s = this.settings;
    this.game.applySettings(s);
    this.saveSettings();
  }

  bindSettings() {
    const s = this.settings;
    const map = [
      ['sMaster', 'master', 'range'], ['sAmb', 'amb', 'range'], ['sSfx', 'sfx', 'range'],
      ['sSens', 'sens', 'range'], ['sFov', 'fov', 'range'], ['sQuality', 'quality', 'select'],
      ['sPost', 'post', 'check'], ['sBob', 'bob', 'check'], ['sInvertY', 'invertY', 'check'], ['sSubs', 'subs', 'check']
    ];
    for (const [id, key, type] of map) {
      const el = $(id);
      if (!el) continue;
      if (type === 'check') el.checked = !!s[key];
      else el.value = s[key];
      el.addEventListener('input', () => {
        s[key] = type === 'check' ? el.checked : (type === 'range' ? Number(el.value) : el.value);
        this.applySettings();
      });
      el.addEventListener('change', () => {
        s[key] = type === 'check' ? el.checked : (type === 'range' ? Number(el.value) : el.value);
        this.applySettings();
      });
    }
    $('setBack').addEventListener('click', () => { this.closeSettings(); });
    $('setWipe').addEventListener('click', async () => {
      await this.game.save.clear();
      this.updateSaveInfo();
      this.toast('Save deleted.');
    });
  }

  syncSettingsUI() {
    const s = this.settings;
    $('sMaster').value = s.master; $('sAmb').value = s.amb; $('sSfx').value = s.sfx;
    $('sSens').value = s.sens; $('sFov').value = s.fov; $('sQuality').value = s.quality;
    $('sPost').checked = s.post; $('sBob').checked = s.bob; $('sInvertY').checked = s.invertY; $('sSubs').checked = s.subs;
  }

  openSettings(fromPause = false) {
    this.prevModal = fromPause ? 'pause' : this.state.modal;
    this.hide(this.el.pause);
    this.syncSettingsUI();
    this.show(this.el.settings);
    this.state.modal = 'settings';
    this.game.releasePointer();
  }

  closeSettings() {
    this.hide(this.el.settings);
    if (this.prevModal === 'pause') { this.show(this.el.pause); this.state.modal = 'pause'; }
    else { this.state.modal = null; this.game.restorePointerIfPlaying(); }
  }

  /* ---------------- menu ---------------- */
  bindMenu() {
    document.querySelectorAll('#menuNav .mbtn').forEach((btn) => {
      btn.addEventListener('mouseenter', () => this.game.audio.play('ui_hover', { volume: 0.6 }));
      btn.addEventListener('click', () => {
        this.game.audio.play('ui_click');
        this.game.onMenuAction(btn.dataset.act);
      });
    });
    $('pResume').addEventListener('click', () => this.game.resumeFromPause());
    $('pSave').addEventListener('click', () => this.game.saveAndQuit());
    $('pSettings').addEventListener('click', () => this.openSettings(true));
    $('endBack').addEventListener('click', () => this.game.returnToMenu());
    this.el.reader.addEventListener('click', () => this.closeReader());
    this.el.lockCancel.addEventListener('click', () => this.closeLock());
    this.el.lockTry.addEventListener('click', () => this.tryLock());
    this.el.cassClose.addEventListener('click', () => this.closeCassette());
    this.el.cassPlay.addEventListener('click', () => this.playCassette());
    this.el.cassStop.addEventListener('click', () => this.stopCassette());
    this.bindInventoryClose();
    /* the same courtesy for the other full-screen panels: tap the dimmed
       background to get back to the game */
    this.dismissOnBackdrop('reader', () => this.closeReader());
  }

  /** dismiss a modal when a press starts and ends on its dim backdrop */
  dismissOnBackdrop(modal, close) {
    const el = this.el[modal];
    if (!el) return;
    const inner = el.firstElementChild;
    let armed = false;
    el.addEventListener('pointerdown', (e) => {
      armed = !inner || !inner.contains(e.target);
    }, true);
    el.addEventListener('pointerup', (e) => {
      const onBackdrop = !inner || !inner.contains(e.target);
      if (armed && onBackdrop) close();
      armed = false;
    }, true);
  }

  updateSaveInfo() {
    this.game.save.load().then((d) => {
      const btn = document.querySelector('#menuNav .mbtn[data-act="continue"]');
      if (d) {
        btn?.removeAttribute('disabled');
        const when = new Date(d.savedAt || Date.now());
        const ch = d.chapter || 1;
        this.el.menuSaveInfo.textContent = `SAVE · CHAPTER ${ch} · ${when.toLocaleDateString()}`;
      } else {
        btn?.setAttribute('disabled', 'true');
        this.el.menuSaveInfo.textContent = '';
      }
    });
  }

  /* ---------------- screens ---------------- */
  show(el) { el.classList.remove('hidden'); }
  hide(el) { el.classList.add('hidden'); }

  setLoading(pct, status, tip) {
    if (this.el.loadFill) this.el.loadFill.style.right = `${100 - Math.round(pct * 100)}%`;
    if (status && this.el.loadStatus) this.el.loadStatus.textContent = status;
    if (tip && this.el.loadTip) this.el.loadTip.textContent = tip;
  }

  showFatal(msg) {
    this.hide(this.el.loading);
    this.show(this.el.fatal);
    if (msg) this.el.fatalMsg.textContent = msg;
  }

  showMenu() {
    this.hide(this.el.loading);
    this.show(this.el.menu);
    this.hide(this.el.hud);
    this.hide(this.el.ending);
    this.hide(this.el.clickToPlay);
    this.updateSaveInfo();
  }

  showHUD() {
    this.hide(this.el.menu);
    this.show(this.el.hud);
    this.el.hud.classList.remove('hidden');
  }

  /* ---------------- HUD ---------------- */
  setPrompt(label, locked = false) {
    if (!label) {
      this.el.prompt.classList.remove('show');
      this.el.crosshair.classList.remove('active');
      return;
    }
    this.el.promptText.textContent = label;
    this.el.prompt.classList.toggle('locked', !!locked);
    this.el.prompt.classList.add('show');
    this.el.crosshair.classList.add('active');
  }

  setObjective(text) {
    if (this.el.objective) this.el.objective.textContent = text;
  }

  setFlashIcon(on) {
    this.el.flashIcon.classList.toggle('hidden', !on);
    this.el.flashIcon.innerHTML = 'FLASHLIGHT <b>ON</b>';
  }

  subtitle(text, speaker = '', duration = 5) {
    if (!this.settings.subs) return;
    const el = this.el.subtitle;
    el.innerHTML = (speaker ? `<i>${speaker}</i>` : '') + text;
    el.classList.add('show');
    clearTimeout(this._subTimer);
    this._subTimer = setTimeout(() => el.classList.remove('show'), duration * 1000);
  }

  toast(text, duration = 2600) {
    const el = this.el.toast;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), duration);
  }

  showChapter(num, name, duration = 4200) {
    const el = this.el.chapter;
    this.el.chNum.textContent = num;
    this.el.chName.textContent = name;
    el.classList.remove('hidden');
    requestAnimationFrame(() => el.classList.add('show'));
    this.game.audio.play('chapter');
    clearTimeout(this._chapterTimer);
    this._chapterTimer = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.classList.add('hidden'), 1100);
    }, duration);
  }

  fadeOut(ms = 900) {
    this.el.fade.style.transition = `opacity ${ms}ms ease`;
    this.el.fade.style.opacity = '1';
  }

  fadeIn(ms = 900) {
    this.el.fade.style.transition = `opacity ${ms}ms ease`;
    this.el.fade.style.opacity = '0';
  }

  flashDamage(amount = 0.6, duration = 500) {
    this.el.damage.style.opacity = String(amount);
    clearTimeout(this._dmgTimer);
    this._dmgTimer = setTimeout(() => { this.el.damage.style.opacity = '0'; }, duration);
  }

  /* ---------------- inventory ---------------- */
  openInventory() {
    const inv = this.game.inventory;
    if (inv.items.length && (!inv.selected || !inv.items.includes(inv.selected))) inv.select(inv.items[0]);
    inv.render();
    this.show(this.el.inventory);
    this.state.modal = 'inventory';
    this.game.releasePointer();
  }

  closeInventory() {
    this.hide(this.el.inventory);
    if (this.state.modal === 'inventory') this.state.modal = null;
    this.game.restorePointerIfPlaying();
  }

  toggleInventory() {
    if (this.state.modal === 'inventory') this.closeInventory();
    else if (!this.state.modal) this.openInventory();
  }

  /**
   * Closes the pockets on a tap outside the panel, and on a second press of the
   * POCKETS button. On a phone the touch layer is hidden while a modal is open,
   * so before this the only way out was a hardware Escape key the player does
   * not have — the panel simply stuck.
   *
   * Only a press that starts and ends on the backdrop counts, so dragging the
   * item list does not dismiss it by accident.
   */
  bindInventoryClose() {
    const el = this.el.inventory;
    const panel = el?.querySelector('.inv-wrap');
    if (!el || !panel) return;
    let downOnBackdrop = false;

    el.addEventListener('pointerdown', (e) => {
      downOnBackdrop = !panel.contains(e.target);
    }, true);

    el.addEventListener('pointerup', (e) => {
      if (!downOnBackdrop || panel.contains(e.target)) return;
      downOnBackdrop = false;
      this.closeInventory();
    }, true);

    el.addEventListener('pointercancel', () => { downOnBackdrop = false; }, true);

    // a big, obvious way out for touch players
    const head = el.querySelector('.inv-head');
    if (head && !head.querySelector('.inv-close')) {
      const btn = document.createElement('button');
      btn.className = 'inv-close';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Close pockets');
      btn.innerHTML = '&#10005;<span>CLOSE</span>';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.game.audio.play('ui_click', { volume: 0.6 });
        this.closeInventory();
      });
      head.appendChild(btn);
    }
  }

  /* ---------------- reader ---------------- */
  readDoc(docId) {
    const doc = DOCS[docId];
    if (!doc) return;
    this.el.paperHead.textContent = doc.head;
    this.el.paperBody.textContent = doc.body;
    this.show(this.el.reader);
    this.state.modal = 'reader';
    this.game.releasePointer();
    this.game.audio.play('paper');
  }

  closeReader() {
    this.hide(this.el.reader);
    if (this.state.modal === 'reader') this.state.modal = null;
    this.game.restorePointerIfPlaying();
  }

  /* ---------------- combination lock ---------------- */
  openLock(title, sub, digits, onTry) {
    this.lockDigits = digits;
    this.lockValue = new Array(digits).fill(0);
    this.lockCb = onTry;
    this.el.lockTitle.textContent = title;
    this.el.lockSub.textContent = sub;
    this.el.lockMsg.textContent = '';
    this.el.lockMsg.className = 'lock-msg';
    this.renderDials();
    this.show(this.el.lock);
    this.state.modal = 'lock';
    this.game.releasePointer();
  }

  renderDials() {
    const wrap = this.el.dials;
    wrap.innerHTML = '';
    this.lockValue.forEach((v, i) => {
      const d = document.createElement('div');
      d.className = 'dial';
      const up = document.createElement('button');
      up.textContent = '▲';
      up.onclick = () => { this.lockValue[i] = (this.lockValue[i] + 1) % 10; this.renderDials(); this.game.audio.play('lock_try', { volume: 0.7 }); };
      const val = document.createElement('div');
      val.className = 'val';
      val.textContent = v;
      const down = document.createElement('button');
      down.textContent = '▼';
      down.onclick = () => { this.lockValue[i] = (this.lockValue[i] + 9) % 10; this.renderDials(); this.game.audio.play('lock_try', { volume: 0.7 }); };
      d.appendChild(up); d.appendChild(val); d.appendChild(down);
      wrap.appendChild(d);
    });
  }

  tryLock() {
    const value = this.lockValue.join('');
    const ok = this.lockCb ? this.lockCb(value) : false;
    if (ok) {
      this.el.lockMsg.textContent = 'The dials click over.';
      this.el.lockMsg.className = 'lock-msg good';
      setTimeout(() => this.closeLock(), 700);
    } else {
      this.el.lockMsg.textContent = 'Nothing. The dials hold.';
      this.el.lockMsg.className = 'lock-msg bad';
      this.game.audio.play('lock_try', { volume: 0.8 });
    }
  }

  closeLock() {
    this.hide(this.el.lock);
    if (this.state.modal === 'lock') this.state.modal = null;
    this.game.restorePointerIfPlaying();
  }

  /* ---------------- cassette ---------------- */
  openCassette(cfg) {
    this.cassette = { ...cfg, playing: false, time: 0, lineIndex: 0 };
    this.el.cassLabel.textContent = cfg.label || 'SIDE A';
    this.el.cassTranscript.innerHTML = '<span style="opacity:.5">Press PLAY.</span>';
    this.el.cassTime.textContent = '00:00';
    this.show(this.el.cassette);
    this.state.modal = 'cassette';
    this.game.releasePointer();
  }

  playCassette() {
    const c = this.cassette;
    if (!c || c.playing) return;
    c.playing = true;
    this.el.reelL.classList.add('spin');
    this.el.reelR.classList.add('spin');
    this.game.audio.play('tape_hiss', { volume: 1.2 });
    if (c.onPlay) c.onPlay();
    this.el.cassTranscript.innerHTML = '';
    c.timer = setInterval(() => {
      if (!c.playing) return;
      c.time += 0.25;
      const mm = String(Math.floor(c.time / 60)).padStart(2, '0');
      const ss = String(Math.floor(c.time % 60)).padStart(2, '0');
      this.el.cassTime.textContent = `${mm}:${ss}`;
      while (c.lineIndex < c.lines.length && c.lines[c.lineIndex].t <= c.time) {
        const line = c.lines[c.lineIndex++];
        const p = document.createElement('div');
        p.className = 'live';
        p.textContent = line.text;
        if (line.hint) p.classList.add('hint');
        this.el.cassTranscript.appendChild(p);
        if (line.sound) this.game.audio.play(line.sound, { volume: 0.9 });
      }
      if (c.lineIndex >= c.lines.length && c.time > c.lines[c.lines.length - 1].t + 1.6) {
        this.finishCassette();
      }
    }, 250);
  }

  stopCassette() {
    const c = this.cassette;
    if (!c) return;
    c.playing = false;
    clearInterval(c.timer);
    this.el.reelL.classList.remove('spin');
    this.el.reelR.classList.remove('spin');
  }

  finishCassette() {
    const c = this.cassette;
    if (!c) return;
    this.stopCassette();
    const p = document.createElement('div');
    p.className = 'hint';
    p.textContent = '\u2014 end of side A \u2014';
    this.el.cassTranscript.appendChild(p);
    if (c.onFinish) c.onFinish();
    this.cassette = c.finished ? this.cassette : { ...c, finished: true };
  }

  closeCassette() {
    this.stopCassette();
    this.hide(this.el.cassette);
    if (this.state.modal === 'cassette') this.state.modal = null;
    this.game.restorePointerIfPlaying();
  }

  /* ---------------- pause ---------------- */
  openPause() {
    this.show(this.el.pause);
    this.state.modal = 'pause';
    this.game.releasePointer();
  }

  closePause() {
    this.hide(this.el.pause);
    this.state.modal = null;
    this.game.restorePointerIfPlaying();
  }

  /* ---------------- endings ---------------- */
  showEnding(key, stats = {}) {
    const e = ENDINGS[key];
    if (!e) return;
    this.hide(this.el.pause);
    this.hide(this.el.hud);
    this.show(this.el.ending);
    this.el.endKicker.textContent = e.kicker;
    this.el.endTitle.textContent = e.title;
    this.el.endText.textContent = e.text;
    const bits = [];
    if (stats.time) bits.push(`TIME IN THE BUILDING — ${stats.time}`);
    if (stats.memories !== undefined) bits.push(`MEMORIES RECOVERED — ${stats.memories}/3`);
    if (stats.ending) bits.push(`ENDING ${stats.ending} OF 3`);
    this.el.endStats.innerHTML = bits.join('<br />');
    this.state.modal = 'ending';
    this.game.releasePointer();
  }

  /** Generic narrative choice dialog. */
  choose(title, text, options, cb) {
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.style.zIndex = '80';
    wrap.innerHTML = `
      <div class="set-wrap" style="max-width:640px;text-align:center">
        <h2 style="margin-bottom:18px">${title}</h2>
        <div class="inv-d-desc" style="margin:0 auto 28px;max-width:520px;line-height:1.95">${text}</div>
        <div class="pause-actions" style="margin:0 auto;width:280px" id="chooseActions"></div>
      </div>`;
    document.body.appendChild(wrap);
    const actions = wrap.querySelector('#chooseActions');
    for (const opt of options) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = opt.label;
      b.addEventListener('click', () => {
        this.game.audio.play('ui_click');
        wrap.remove();
        if (this.state.modal === 'choose') this.state.modal = null;
        this.game.restorePointerIfPlaying();
        cb(opt.value);
      });
      actions.appendChild(b);
    }
    this.state.modal = 'choose';
    this.game.releasePointer();
  }

  anyModalOpen() {
    return !!this.state.modal;
  }
}
