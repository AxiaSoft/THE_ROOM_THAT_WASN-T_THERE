import { ITEMS, DOCS } from '../content.js';

/* ---------------- procedural item icons (data URLs) ---------------- */
const iconCache = new Map();

function drawIcon(kind) {
  const s = 96;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  x.clearRect(0, 0, s, s);
  x.lineCap = 'round';
  x.lineJoin = 'round';

  const stroke = (col, w) => { x.strokeStyle = col; x.lineWidth = w; };
  const brass = '#c9a24a';
  const paper = '#cdbf9e';

  switch (kind) {
    case 'key':
    case 'keyold': {
      stroke(brass, kind === 'keyold' ? 7 : 5);
      x.beginPath(); x.arc(32, 32, kind === 'keyold' ? 14 : 11, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.moveTo(40, 42); x.lineTo(68, 70); x.stroke();
      x.beginPath(); x.moveTo(60, 62); x.lineTo(54, 68); x.stroke();
      x.beginPath(); x.moveTo(68, 70); x.lineTo(62, 76); x.stroke();
      break;
    }
    case 'photo': {
      x.fillStyle = '#e6dfcb'; x.fillRect(16, 22, 64, 52);
      x.fillStyle = '#6d7361'; x.fillRect(21, 27, 54, 42);
      x.fillStyle = '#2c2a22'; x.beginPath(); x.ellipse(48, 44, 6, 7, 0, 0, 7); x.fill();
      x.fillRect(41, 50, 14, 18);
      break;
    }
    case 'letter': {
      x.fillStyle = paper;
      x.beginPath(); x.moveTo(18, 28); x.lineTo(78, 28); x.lineTo(78, 68); x.lineTo(18, 68); x.closePath(); x.fill();
      stroke('#8a7c5c', 2);
      x.beginPath(); x.moveTo(18, 28); x.lineTo(48, 50); x.lineTo(78, 28); x.stroke();
      break;
    }
    case 'cassette': {
      x.fillStyle = '#20201d'; x.fillRect(14, 30, 68, 38);
      x.fillStyle = paper; x.fillRect(20, 36, 56, 16);
      x.fillStyle = '#3a3a34';
      x.beginPath(); x.arc(34, 56, 6, 0, 7); x.fill();
      x.beginPath(); x.arc(62, 56, 6, 0, 7); x.fill();
      break;
    }
    case 'crowbar': {
      stroke('#a83a2a', 6);
      x.beginPath(); x.moveTo(26, 78); x.lineTo(64, 26); x.stroke();
      x.beginPath(); x.moveTo(64, 26); x.quadraticCurveTo(74, 20, 74, 32); x.stroke();
      break;
    }
    case 'fuse': {
      x.fillStyle = '#d8d2c0'; x.fillRect(36, 26, 24, 44);
      x.fillStyle = '#a08434'; x.fillRect(32, 22, 32, 8); x.fillRect(32, 66, 32, 8);
      stroke('#8a7c5c', 2); x.beginPath(); x.moveTo(48, 34); x.lineTo(48, 62); x.stroke();
      break;
    }
    case 'locket': {
      stroke('#9aa0a2', 3);
      x.beginPath(); x.arc(48, 52, 18, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.arc(48, 26, 7, 0, Math.PI * 2); x.stroke();
      x.fillStyle = '#6d7173'; x.beginPath(); x.arc(48, 52, 12, 0, 7); x.fill();
      break;
    }
    case 'drawing': {
      x.fillStyle = paper; x.fillRect(20, 22, 56, 52);
      stroke('#7a3b2a', 2);
      x.beginPath(); x.rect(30, 40, 16, 26); x.stroke();
      stroke('#2f4a63', 2);
      x.beginPath(); x.moveTo(52, 66); x.lineTo(60, 44); x.lineTo(68, 66); x.stroke();
      break;
    }
    case 'card': {
      x.fillStyle = '#d9cdae'; x.fillRect(20, 30, 56, 38);
      stroke('#8a3a2a', 2);
      x.beginPath(); x.moveTo(28, 44); x.lineTo(68, 44); x.stroke();
      x.beginPath(); x.moveTo(28, 54); x.lineTo(58, 54); x.stroke();
      break;
    }
    default: {
      x.fillStyle = '#7d7466';
      x.beginPath(); x.arc(48, 48, 18, 0, 7); x.fill();
    }
  }
  return c.toDataURL();
}

export function itemIcon(kind) {
  if (!iconCache.has(kind)) iconCache.set(kind, drawIcon(kind));
  return iconCache.get(kind);
}

/* ---------------- inventory ---------------- */
export class Inventory {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.selected = null;
  }

  add(id) {
    if (!ITEMS[id]) return false;
    if (this.has(id)) return false;
    this.items.push(id);
    this.render();
    return true;
  }

  remove(id) {
    const i = this.items.indexOf(id);
    if (i >= 0) { this.items.splice(i, 1); this.render(); }
  }

  has(id) { return this.items.includes(id); }
  count() { return this.items.length; }

  list() { return this.items.map((id) => ITEMS[id]).filter(Boolean); }

  render() {
    const grid = document.getElementById('invGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const id of this.items) {
      const item = ITEMS[id];
      const slot = document.createElement('div');
      slot.className = 'inv-slot' + (this.selected === id ? ' sel' : '');
      slot.dataset.id = id;
      const img = document.createElement('img');
      img.src = itemIcon(item.icon);
      img.style.width = '44px';
      img.style.height = '44px';
      slot.appendChild(img);
      const label = document.createElement('span');
      label.textContent = item.name;
      slot.appendChild(label);
      slot.addEventListener('click', () => this.select(id));
      grid.appendChild(slot);
    }
    if (!this.items.length) {
      grid.innerHTML = '<div class="inv-detail-empty" style="grid-column:1/-1">Your pockets are empty.</div>';
    }
  }

  select(id) {
    this.selected = id;
    this.render();
    const detail = document.getElementById('invDetail');
    const item = ITEMS[id];
    if (!item) { detail.innerHTML = '<div class="inv-detail-empty">Nothing selected.</div>'; return; }
    const lines = item.inspect ? item.inspect.map((l) => `<p>${l}</p>`).join('') : '';
    detail.innerHTML = `
      <div class="inv-d-name">${item.name}</div>
      <div class="inv-d-type">${item.type}</div>
      <div class="inv-d-desc">${item.desc || ''}${lines}</div>
      <div class="inv-d-actions">
        ${item.doc ? '<button class="btn" id="invRead">READ</button>' : ''}
        ${item.id === 'cassette' ? '<button class="btn" id="invPlay">INSERT INTO PLAYER</button>' : ''}
      </div>`;
    const readBtn = document.getElementById('invRead');
    if (readBtn) readBtn.onclick = () => { this.game.ui.closeInventory(); this.game.ui.readDoc(item.doc); };
    const playBtn = document.getElementById('invPlay');
    if (playBtn) playBtn.onclick = () => {
      this.game.ui.closeInventory();
      this.game.ui.toast('You need the tape player in the basement.');
    };
    this.game.audio.play('ui_hover', { volume: 0.5 });
  }

  serialize() { return this.items.slice(); }
  deserialize(arr) {
    this.items = (arr || []).filter((id) => ITEMS[id]);
    this.selected = null;
    this.render();
  }
}
