(() => {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const WEATHER = [
    ['sunny', 'sun', 'Sunny'],
    ['partly', 'partly', 'Partly cloudy'],
    ['cloudy', 'cloud', 'Cloudy'],
    ['rainy', 'rain', 'Rainy'],
    ['windy', 'wind', 'Windy'],
    ['foggy', 'fog', 'Foggy'],
    ['stormy', 'storm', 'Stormy'],
    ['snowy', 'snow', 'Snowy'],
  ];
  const COMMON_SPECIES = ['Largemouth Bass', 'Smallmouth Bass', 'Bluegill', 'Crappie', 'Pumpkinseed', 'Rainbow Trout',
    'Brown Trout', 'Brook Trout', 'Yellow Perch', 'Walleye', 'Northern Pike', 'Muskie', 'Channel Catfish', 'Carp',
    'Striped Bass', 'Salmon'];
  const COMMON_BAIT = ['Nightcrawler', 'Minnow', 'Spinner', 'Crankbait', 'Soft plastic worm', 'Jig', 'Spoon',
    'Topwater popper', 'Fly', 'PowerBait', 'Corn', 'Cricket'];
  const COORD_RE = /^\s*-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?\s*$/;

  // ---------- Demo mode ----------
  // Opening the app with ?demo shows a sample diary from demo.json. It lives only
  // in memory, so visitors can try everything, nothing is saved, and their own
  // diary on this device is never touched.
  const DEMO = new URLSearchParams(location.search).has('demo');

  // ---------- Storage: catches in IndexedDB (photos are big), small prefs in localStorage ----------
  const DB_NAME = 'fishy-diary';
  const STORE = 'catches';
  let db = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function tx(mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req && req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  const store = {
    async all() { return db ? (await tx('readonly', s => s.getAll())) || [] : []; },
    async put(c) { if (db) await tx('readwrite', s => s.put(c)); },
    async del(id) { if (db) await tx('readwrite', s => s.delete(id)); },
  };

  const PREFS_PREFIX = DEMO ? 'fishy-demo:' : 'fishy:';

  const prefs = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(PREFS_PREFIX + key);
        return v === null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(PREFS_PREFIX + key, JSON.stringify(value)); } catch { /* storage blocked */ }
    },
  };

  // ---------- State ----------
  let catches = [];
  let units = prefs.get('units', 'imperial');
  let filterSpecies = prefs.get('filter', 'all');
  let sortBy = prefs.get('sort', 'newest');
  let editingId = null;
  // { photo, thumb, src, edit }: photo/thumb are what gets saved; src is the unedited photo and
  // edit the last crop/rotate/flip, so reopening the editor starts from the original, not a re-crop.
  let draftPhoto = null;
  let draftCoords = null;  // { lat, lng }
  let photoBusy = false;

  // ---------- Elements ----------
  const gallery = $('#gallery');
  const emptyState = $('#emptyState');
  const filterSel = $('#filterSpecies');
  const sortSel = $('#sortBy');
  const statsBody = $('#statsBody');
  const catchDialog = $('#catchDialog');
  const detailDialog = $('#detailDialog');
  const detailBody = $('#detailBody');
  const form = $('#catchForm');
  const photoInput = $('#photoInput');
  const photoPreview = $('#photoPreview');
  const exifNote = $('#exifNote');
  const coordsLine = $('#coordsLine');
  const locInput = $('#f-location');
  const whenInput = $('#f-when');
  const lenInput = $('#f-length');
  const wtInput = $('#f-weight');

  // ---------- Helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const round = (n, d) => parseFloat(n.toFixed(d));
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const keyOf = species => String(species || '').trim().toLowerCase();
  const timeOf = c => +new Date(c.caughtAt || c.createdAt) || 0;
  const pad = n => String(n).padStart(2, '0');
  const toLocalInput = d =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtCoords = ({ lat, lng }) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const mapUrl = ({ lat, lng }) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`;

  function fmtDate(c, withTime = false) {
    const d = new Date(c.caughtAt || c.createdAt);
    if (isNaN(d)) return '';
    let out = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    if (withTime && c.caughtAt) out += ' · ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return out;
  }

  // Everything is stored in cm / kg; these convert for display and input.
  const U = {
    len: cm => cm == null ? '' : units === 'imperial' ? `${round(cm / 2.54, 1)} in` : `${round(cm, 1)} cm`,
    wt: kg => kg == null ? '' : units === 'imperial' ? `${round(kg * 2.20462, 2)} lb` : `${round(kg, 2)} kg`,
    lenToCm: v => units === 'imperial' ? v * 2.54 : v,
    wtToKg: v => units === 'imperial' ? v / 2.20462 : v,
    lenFromCm: cm => round(units === 'imperial' ? cm / 2.54 : cm, 2),
    wtFromKg: kg => round(units === 'imperial' ? kg * 2.20462 : kg, 2),
    lenUnit: () => units === 'imperial' ? 'in' : 'cm',
    wtUnit: () => units === 'imperial' ? 'lb' : 'kg',
  };

  // The biggest fish lies on a pixel measuring board, its nose at the length mark.
  // The closest pixel sprite for a species name; the goldfish stands in for anything else.
  const SPRITES = [
    [/bass/, 'sp-bass', 27], [/bluegill|sunfish|pumpkinseed|crappie/, 'sp-bluegill', 24],
    [/trout|char/, 'sp-trout', 27], [/catfish|bullhead/, 'sp-catfish', 28],
    [/perch|walleye/, 'sp-perch', 26], [/pike|pickerel|musk/, 'sp-pike', 31], [/salmon/, 'sp-salmon', 27],
  ];
  function spriteFor(species) {
    const s = String(species || '').toLowerCase();
    const hit = SPRITES.find(([re]) => re.test(s));
    return hit ? [hit[1], hit[2]] : ['fish-art', 26];
  }

  function measureBoard(c) {
    if (c.lengthCm == null) return '';
    const [sprite, w] = spriteFor(c.species);
    const imperial = units === 'imperial';
    const v = imperial ? c.lengthCm / 2.54 : c.lengthCm;
    const step = imperial ? 6 : 15;
    const max = Math.ceil((v * 1.12) / step) * step;
    const fill = Math.min(100, (v / max) * 100).toFixed(1);
    return `<span class="board" aria-hidden="true" style="--fill:${fill}%; --ticks:${max / step}">
      <span class="board-fish"><svg viewBox="0 0 ${w} 16"><use href="#${sprite}"/></svg></span>
      <span class="board-mark"><b>${esc(U.len(c.lengthCm))}</b></span>
      <span class="board-plank"></span>
      <span class="board-scale"><span>0</span><span>${max} ${U.lenUnit()}</span></span>
    </span>`;
  }

  // Pixel icons from the sprite sheet in index.html (emoji clash with the pixel art).
  const ico = (name, cls = '') => `<svg class="px${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  function sizeText(c) {
    const parts = [];
    if (c.lengthCm != null) parts.push(U.len(c.lengthCm));
    if (c.weightKg != null) parts.push(U.wt(c.weightKg));
    return parts.join(', ') || 'no size yet';
  }

  // Same as sizeText, with icons; a catch without a size gets a nudge to add one.
  function sizeHTML(c) {
    const parts = [];
    if (c.lengthCm != null) parts.push(`<span class="sz">${ico('ruler', 'wide')}${esc(U.len(c.lengthCm))}</span>`);
    if (c.weightKg != null) parts.push(`<span class="sz">${ico('weight')}${esc(U.wt(c.weightKg))}</span>`);
    return parts.join(' ') || `<span class="add-size">${ico('ruler', 'wide')}Add a size</span>`;
  }

  function hashOf(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
    return Math.abs(h);
  }

  const fishSvg = cls => `<svg class="${cls}" viewBox="0 0 26 16" aria-hidden="true"><use href="#fish-art"/></svg>`;

  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- Biggest fish / personal bests ----------
  // "Biggest" = heaviest when weights are logged, otherwise longest.
  function compareSize(a, b, byWeight) {
    const primary = byWeight ? (a.weightKg ?? -1) - (b.weightKg ?? -1) : (a.lengthCm ?? -1) - (b.lengthCm ?? -1);
    if (primary) return primary;
    return byWeight ? (a.lengthCm ?? -1) - (b.lengthCm ?? -1) : (a.weightKg ?? -1) - (b.weightKg ?? -1);
  }

  function biggestOf(list) {
    if (!list.length) return null;
    const byWeight = list.some(c => c.weightKg != null);
    const best = list.reduce((a, b) => compareSize(b, a, byWeight) > 0 ? b : a);
    return best.weightKg == null && best.lengthCm == null ? null : best;
  }

  function groupBySpecies(list) {
    const groups = new Map();
    for (const c of list) {
      const k = keyOf(c.species);
      if (!groups.has(k)) groups.set(k, { name: c.species.trim(), list: [] });
      groups.get(k).list.push(c);
    }
    return groups;
  }

  function personalBests() {
    const bests = new Map();
    for (const [k, g] of groupBySpecies(catches)) {
      const b = biggestOf(g.list);
      if (b) bests.set(k, b);
    }
    return bests;
  }

  // ---------- Lake depth ----------
  const SEASONS = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Fall', 'Fall', 'Fall', 'Winter'];
  function seasonOf(c) {
    const d = new Date(timeOf(c));
    const m = d.getMonth();
    const y = d.getFullYear();
    const name = SEASONS[m];
    if (name !== 'Winter') return { key: y + '-' + name, label: name + ' ' + y };
    const start = m === 11 ? y : y - 1;
    return { key: start + '-Winter', label: 'Winter ' + start + '–' + String(start + 1).slice(2) };
  }

  // The page is measured only when it changes size, never while it scrolls. The bobber then glides
  // after the scroll position with `transform`, so uneven scroll events don't show up as jumps.
  const gauge = $('#gauge');
  const gaugeBob = $('#gaugeBob');
  const stillWater = matchMedia('(prefers-reduced-motion: reduce)');
  let gaugeMarks = [];
  let gaugeSize = { track: 0, max: 1, bed: Infinity };
  const bob = { y: 0, v: 0, last: 0, raf: 0 };
  function buildGauge() {
    const wasHidden = gauge.hidden;
    const marks = $$('#gallery .season');
    const onGallery = $('#view-gallery').classList.contains('is-active');
    gauge.hidden = !onGallery || marks.length < 2;
    if (gauge.hidden) { gaugeMarks = []; return; }
    gaugeMarks = marks.map(el => ({ el, label: el.dataset.season }));
    $('#gaugeTicks').innerHTML = gaugeMarks.map((m, i) =>
      `<div class="gauge-tick" data-i="${i}"><span>${esc(m.label)}</span></div>`).join('');
    gaugeMarks.forEach((m, i) => { m.tick = $('#gaugeTicks').children[i]; });
    measureGauge();
    if (wasHidden) { bob.y = bobTarget(); bob.v = 0; }
    moveGauge();
  }
  function measureGauge() {
    if (gauge.hidden) return;
    const top = el => el.getBoundingClientRect().top + scrollY;
    const bed = $('#lakebed');
    gaugeSize = {
      track: gauge.clientHeight,
      max: Math.max(1, document.documentElement.scrollHeight - innerHeight),
      bed: bed.hidden ? Infinity : top(bed),
    };
    gaugeMarks.forEach(m => { m.top = top(m.el); });
    gaugeMarks.forEach(m => {
      m.tick.style.top = (Math.min(1, Math.max(0, (m.top - innerHeight * 0.4) / gaugeSize.max)) * 100).toFixed(2) + '%';
    });
  }
  const bobTarget = () => Math.min(1, Math.max(0, scrollY / gaugeSize.max)) * gaugeSize.track;
  function moveGauge() {
    if (gauge.hidden) return;
    // Hide the gauge over the header and once the lakebed is in view, where it would sit on top of them.
    gauge.classList.toggle('is-away', scrollY < 60 || gaugeSize.bed - scrollY < innerHeight * 0.8);
    let now = 0;
    gaugeMarks.forEach((m, i) => { if (m.top - scrollY < innerHeight * 0.5) now = i; });
    gaugeMarks.forEach((m, i) => m.tick.classList.toggle('is-now', i === now));
    if (!bob.raf) { bob.last = performance.now(); bob.raf = requestAnimationFrame(glideBob); }
  }
  // A spring that eases in, catches up in about a third of a second, and never overshoots.
  function glideBob(t) {
    const target = bobTarget(), k = 14;
    const dt = Math.min(0.05, Math.max(0.001, (t - bob.last) / 1000));
    bob.last = t;
    const gap = bob.y - target, pull = (bob.v + k * gap) * dt, fade = Math.exp(-k * dt);
    bob.y = target + (gap + pull) * fade;
    bob.v = (bob.v - k * pull) * fade;
    const settled = stillWater.matches || (Math.abs(bob.y - target) < 0.1 && Math.abs(bob.v) < 2);
    if (settled) { bob.y = target; bob.v = 0; }
    gaugeBob.style.transform = `translateY(${bob.y.toFixed(2)}px)`;
    bob.raf = settled || gauge.hidden ? 0 : requestAnimationFrame(glideBob);
  }
  addEventListener('scroll', moveGauge, { passive: true });
  // Phones resize the page as their address bar slides away, so wait until that is over.
  let gaugeTimer;
  const remeasure = () => {
    clearTimeout(gaugeTimer);
    gaugeTimer = setTimeout(() => { measureGauge(); moveGauge(); }, 150);
  };
  addEventListener('resize', remeasure);
  if ('ResizeObserver' in window) new ResizeObserver(remeasure).observe($('#gallery'));
  gauge.addEventListener('click', e => {
    const t = e.target.closest('.gauge-tick');
    if (t) gaugeMarks[+t.dataset.i]?.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Background fish, light shafts and the lakebed creatures only animate while on screen.
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => e.target.classList.toggle('is-off', !e.isIntersecting));
    }, { rootMargin: '100px 0px' });
    document.querySelectorAll('.lane, .rays, .weeds, .crab').forEach(el => io.observe(el));
  }

  // ---------- Gallery ----------
  const SORTERS = {
    newest: (a, b) => timeOf(b) - timeOf(a),
    oldest: (a, b) => timeOf(a) - timeOf(b),
    longest: (a, b) => (b.lengthCm ?? -1) - (a.lengthCm ?? -1) || timeOf(b) - timeOf(a),
    heaviest: (a, b) => (b.weightKg ?? -1) - (a.weightKg ?? -1) || timeOf(b) - timeOf(a),
  };

  function renderFilter() {
    const groups = [...groupBySpecies(catches).entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
    if (filterSpecies !== 'all' && !groups.some(([k]) => k === filterSpecies)) filterSpecies = 'all';
    filterSel.innerHTML = `<option value="all">All fish (${catches.length})</option>` +
      groups.map(([k, g]) => `<option value="${esc(k)}">${esc(g.name)} (${g.list.length})</option>`).join('');
    filterSel.value = filterSpecies;
  }

  function cardHTML(c, i, isPB) {
    const h = hashOf(c.id);
    const tilt = ((h % 7) - 3) * 0.8;
    const src = c.thumb || c.photo;
    return `
      <div class="raft" data-sky="${phaseOf(c)}">
      <span class="halo" aria-hidden="true"></span><span class="edge" style="rotate:${tilt}deg" aria-hidden="true"><i></i></span>
      <button class="card${isPB ? ' is-pb' : ''}" type="button" data-open="${esc(c.id)}"
        data-sky="${phaseOf(c)}" style="--tilt:${tilt}deg; --i:${Math.min(i, 12)}">
        ${isPB ? `<span class="pb-sticker">${ico('trophy')}PB</span>` : ''}
        <span class="photo">${src ? `<img src="${esc(src)}" alt="" ${i < 4 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">` : fishSvg('ph-fish')}</span>
        <span class="glare" aria-hidden="true"><i></i>${isPB ? '<b class="foil"></b>' : ''}</span>
        <span class="caption">
          <span class="species">${esc(c.species)}</span>
          <span class="sizes">${sizeHTML(c)}</span>
          <span class="date">${esc(fmtDate(c))}</span>
        </span>
      </button>
      </div>`;
  }

  function renderGallery() {
    const pbIds = new Set([...personalBests().values()].map(c => c.id));
    const list = catches
      .filter(c => filterSpecies === 'all' || keyOf(c.species) === filterSpecies)
      .sort(SORTERS[sortBy] || SORTERS.newest);

    // Sorted by date, the gallery reads as a dive: each season is a layer of the lake.
    const byDate = sortBy === 'newest' || sortBy === 'oldest';
    const perSeason = new Map();
    if (byDate) for (const c of list) { const k = seasonOf(c).key; perSeason.set(k, (perSeason.get(k) || 0) + 1); }
    let lastSeason = null;
    gallery.innerHTML = list.map((c, i) => {
      let marker = '';
      if (byDate) {
        const s = seasonOf(c);
        if (s.key !== lastSeason) {
          lastSeason = s.key;
          const n = perSeason.get(s.key);
          marker = `<h3 class="season" data-season="${esc(s.label)}">${esc(s.label)}<small>${n} ${n === 1 ? 'catch' : 'catches'}</small></h3>`;
        }
      }
      return marker + cardHTML(c, i, pbIds.has(c.id));
    }).join('');
    launchRafts();
    $('#catchCount').textContent = list.length;

    const bed = $('#lakebed');
    bed.hidden = !(byDate && list.length);
    if (!bed.hidden) {
      const last = list[list.length - 1];
      const which = sortBy === 'newest' ? 'Your first catch' : 'Your latest catch';
      $('#lakebedText').innerHTML = `You've reached the lakebed. ${which}: <b>${esc(last.species)}</b>, ${esc(fmtDate(last))}.`;
    }
    requestAnimationFrame(buildGauge);

    emptyState.hidden = list.length > 0;
    if (!catches.length) {
      $('#emptyTitle').textContent = 'No catches yet!';
      $('#emptyText').textContent = 'Your catches will show up here.';
    } else if (!list.length) {
      $('#emptyTitle').textContent = 'Nothing here';
      $('#emptyText').textContent = 'No catches match this filter.';
    }
  }

  // ---------- Stats ----------
  function renderStats() {
    if (!catches.length) {
      statsBody.innerHTML = `
        <div class="empty">
          ${fishSvg('empty-fish')}
          <h3>Stats will show up here</h3>
          <p>Log a few catches and I'll keep score for you!</p>
        </div>`;
      return;
    }

    const groups = [...groupBySpecies(catches).values()]
      .sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
    const topCount = groups[0].list.length;
    const topNames = groups.filter(g => g.list.length === topCount).map(g => g.name);

    const baitCounts = new Map();
    for (const c of catches) {
      const b = (c.bait || '').trim();
      if (!b) continue;
      const k = b.toLowerCase();
      const entry = baitCounts.get(k) || { name: b, n: 0 };
      entry.n++;
      baitCounts.set(k, entry);
    }
    const favBait = [...baitCounts.values()].sort((a, b) => b.n - a.n)[0];

    const biggest = biggestOf(catches);
    const bests = personalBests();
    const pbRows = groups
      .filter(g => bests.has(keyOf(g.name)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(g => ({ g, best: bests.get(keyOf(g.name)) }));

    const topLabel = topNames.length > 2 ? `${topNames.length}-way tie!` : topNames.join(' & ');

    statsBody.innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="ico">${ico('fish', 'wide')}</div><div class="val">${catches.length}</div><div class="lbl">total ${catches.length === 1 ? 'catch' : 'catches'}</div></div>
        <div class="stat"><div class="ico">${ico('rainbow', 'wide')}</div><div class="val">${groups.length}</div><div class="lbl">${groups.length === 1 ? 'species' : 'different species'}</div></div>
        <div class="stat"><div class="ico">${ico('heart')}</div><div class="val sm">${esc(topLabel)}</div><div class="lbl">most caught · ${plural(topCount, 'catch', 'catches')}</div></div>
        <div class="stat"><div class="ico">${ico('hook')}</div><div class="val sm">${favBait ? esc(favBait.name) : '—'}</div><div class="lbl">${favBait ? `favorite bait · ${favBait.n}×` : 'favorite bait'}</div></div>
      </div>

      ${biggest ? `
        <h3 class="stats-h">${ico('medal')} Biggest fish</h3>
        <button class="feature" type="button" data-open="${esc(biggest.id)}">
          <span class="thumb">${biggest.thumb || biggest.photo ? `<img src="${esc(biggest.thumb || biggest.photo)}" alt="" loading="lazy" decoding="async">` : fishSvg('')}</span>
          <span>
            <div class="name">${esc(biggest.species)}</div>
            <div class="size">${sizeHTML(biggest)}</div>
            <div class="when">${esc(fmtDate(biggest))}${biggest.location && !COORD_RE.test(biggest.location) ? ' · ' + esc(biggest.location) : ''}</div>
          </span>
          ${measureBoard(biggest)}
        </button>` : ''}

      <h3 class="stats-h">${ico('trophy')} Personal bests</h3>
      ${pbRows.length ? `<div class="pb-list">
        ${pbRows.map(({ g, best }) => `
          <button class="pb-item" type="button" data-open="${esc(best.id)}">
            <span class="rosette">${best.thumb || best.photo ? `<img src="${esc(best.thumb || best.photo)}" alt="" loading="lazy" decoding="async">` : fishSvg('')}</span>
            <span class="pb-text">
              <strong>${esc(g.name)}</strong>
              <span class="size">${sizeHTML(best)}</span>
              <small>${g.list.length} caught · <span class="nw">PB ${esc(fmtDate(best))}</span></small>
            </span>
          </button>`).join('')}
      </div>` : '<p class="lbl">Add a length or weight to your catches to earn personal best badges!</p>'}
    `;
  }

  function renderDatalists() {
    const uniq = (own, common) => {
      const seen = new Set();
      return [...own, ...common].filter(v => {
        const k = v.trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    };
    $('#speciesList').innerHTML = uniq(catches.map(c => c.species), COMMON_SPECIES)
      .map(v => `<option value="${esc(v)}">`).join('');
    $('#baitList').innerHTML = uniq(catches.map(c => c.bait || ''), COMMON_BAIT)
      .map(v => `<option value="${esc(v)}">`).join('');
  }

  function renderAll() {
    renderFilter();
    renderGallery();
    renderStats();
    renderDatalists();
  }

  // ---------- Views ----------
  function switchView(name) {
    $$('.view').forEach(v => v.classList.toggle('is-active', v.id === 'view-' + name));
    $$('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.view === name));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    requestAnimationFrame(buildGauge);
  }

  function updateUnitUI() {
    const btn = $('#unitToggle');
    const shown = units === 'imperial' ? 'in · lb' : 'cm · kg';
    btn.textContent = shown;
    // Starts with the visible words, so voice control ("click in lb") still finds the button.
    btn.setAttribute('aria-label', `${shown}, switch to ${units === 'imperial' ? 'metric' : 'imperial'}`);
    $('[data-unit="len"]').textContent = U.lenUnit();
    $('[data-unit="wt"]').textContent = U.wtUnit();
  }

  // ---------- Photos & EXIF ----------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Unsupported image')); };
      img.src = url;
    });
  }

  // Accepts an <img> or a <canvas>.
  function shrink(img, max, quality) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const scale = Math.min(1, max / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1a3270';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  const isHeic = file => /^image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || '');

  // The photo libraries are only needed once someone picks a photo, so they load then,
  // not before the page can draw. A failed load can be retried on the next photo.
  const LIBS = {
    exifr: { js: 'https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/full.umd.js' },
    Cropper: {
      js: 'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.js',
      css: 'https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.css',
    },
    heic2any: { js: 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js' },
  };
  const libLoads = {};
  function loadLib(name) {
    if (window[name]) return Promise.resolve(window[name]);
    const lib = LIBS[name];
    if (lib.css && !document.querySelector(`link[href="${lib.css}"]`)) {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = lib.css;
      document.head.appendChild(l);
    }
    libLoads[name] = libLoads[name] || new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = lib.js;
      s.onload = () => window[name] ? resolve(window[name]) : reject(new Error(name + ' missing'));
      s.onerror = () => { delete libLoads[name]; s.remove(); reject(new Error('Could not load ' + name)); };
      document.head.appendChild(s);
    });
    return libLoads[name];
  }
  const loadHeicLib = () => loadLib('heic2any');

  async function heicToJpeg(file) {
    const heic2any = await loadHeicLib();
    const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
    return Array.isArray(out) ? out[0] : out;
  }

  // Full-size phone photos are several MB; keep a 1280px copy for viewing and a small thumb for the gallery.
  async function processPhoto(file) {
    let img;
    try {
      img = await loadImage(file);
    } catch (err) {
      // Safari can show HEIC natively; other browsers need it converted first.
      if (!isHeic(file)) throw err;
      $('#photoBusy').textContent = 'Converting HEIC photo…';
      img = await loadImage(await heicToJpeg(file));
    }
    return { photo: shrink(img, 1280, 0.82), thumb: shrink(img, 480, 0.75) };
  }

  async function readExif(file) {
    try { await loadLib('exifr'); } catch { return null; }
    try {
      const meta = (await window.exifr.parse(file)) || {};
      if (!Number.isFinite(meta.latitude)) {
        const gps = await window.exifr.gps(file).catch(() => null);
        if (gps) Object.assign(meta, gps);
      }
      return meta;
    } catch {
      return null;
    }
  }

  function exifDate(meta) {
    const raw = meta && (meta.DateTimeOriginal || meta.CreateDate || meta.DateTime || meta.ModifyDate);
    if (!raw) return null;
    if (raw instanceof Date) return isNaN(raw) ? null : raw;
    const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})/.exec(String(raw));
    return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null;
  }

  function showExifNote(text, plain = false) {
    exifNote.textContent = text;
    exifNote.classList.toggle('is-plain', plain);
    exifNote.hidden = false;
  }

  function applyExif(meta) {
    if (!window.exifr) {
      showExifNote("The photo reader needs internet and couldn't load. Fill in the details by hand.", true);
      return;
    }
    const found = [];
    const date = exifDate(meta);
    if (date) {
      whenInput.value = toLocalInput(date);
      found.push('date & time');
    }
    const lat = meta && meta.latitude, lng = meta && meta.longitude;
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
      draftCoords = { lat, lng };
      if (!locInput.value.trim() || COORD_RE.test(locInput.value)) locInput.value = fmtCoords(draftCoords);
      found.push('location');
      updateCoordsLine();
    }
    if (found.length) showExifNote(`Filled in the ${found.join(' and ')} from your photo!`);
    else showExifNote('This photo has no date or GPS info, so fill those in by hand.', true);
  }

  function updatePhotoPreview() {
    const has = !!(draftPhoto && draftPhoto.photo);
    photoPreview.hidden = !has;
    if (has) photoPreview.src = draftPhoto.photo; else photoPreview.removeAttribute('src');
    $('#photoPrompt').hidden = has;
    $('#photoActions').hidden = !has;
    $('#photoDrop').classList.toggle('has-photo', has);
  }

  function setPhotoBusy(busy) {
    photoBusy = busy;
    if (busy) $('#photoBusy').textContent = 'Reading photo…';
    $('#photoBusy').hidden = !busy;
    $('#saveBtn').disabled = busy;
  }

  photoInput.addEventListener('change', async () => {
    const file = photoInput.files && photoInput.files[0];
    photoInput.value = '';
    if (!file) return;
    setPhotoBusy(true);
    loadLib('Cropper').catch(() => {});
    const [meta, processed] = await Promise.all([readExif(file), processPhoto(file).catch(() => null)]);
    setPhotoBusy(false);
    if (!processed) {
      showExifNote(isHeic(file)
        ? "Couldn't convert that HEIC photo because the converter needs internet. Try again online, or use a JPG."
        : "This browser couldn't open that photo. Try a JPG or PNG.", true);
      return;
    }
    draftPhoto = { ...processed, src: processed.photo, edit: null };
    updatePhotoPreview();
    applyExif(meta);
  });

  $('#changePhoto').addEventListener('click', () => photoInput.click());

  // ---------- Photo editor (crop / rotate / flip via Cropper.js) ----------
  const editorDialog = $('#editorDialog');
  const editorImg = $('#editorImg');
  let cropper = null;
  let ratio = NaN;

  const ratioValue = v => (v === 'free' ? NaN : parseFloat(v));
  function setRatioChip(r) {
    $$('input[name=ratio]', editorDialog).forEach(el => { el.checked = Number.isNaN(r) ? el.value === 'free' : Math.abs(ratioValue(el.value) - r) < 0.001; });
  }

  // Fit the whole (possibly turned) photo inside the stage. Cropper keeps the old scale when
  // rotating, which pushes a sideways photo out of the frame.
  function fitPhoto() {
    const box = cropper.getContainerData();
    const img = cropper.getImageData();
    const sideways = Math.abs(img.rotate) % 180 === 90;
    const w = sideways ? img.naturalHeight : img.naturalWidth;
    const h = sideways ? img.naturalWidth : img.naturalHeight;
    const k = Math.min(box.width / w, box.height / h);
    // Cropper won't shrink the photo below the crop box, so lift the box off while resizing.
    cropper.clear();
    cropper.setCanvasData({ width: w * k, height: h * k, left: (box.width - w * k) / 2, top: (box.height - h * k) / 2 });
    cropper.crop();
  }

  // The largest crop box of the chosen shape, centred on the photo.
  function fullCropBox() {
    const c = cropper.getCanvasData();
    let w = c.width, h = c.height;
    if (!Number.isNaN(ratio)) {
      if (w / h > ratio) w = h * ratio; else h = w / ratio;
    }
    cropper.setCropBoxData({ left: c.left + (c.width - w) / 2, top: c.top + (c.height - h) / 2, width: w, height: h });
  }

  let editorLoading = false;
  async function openEditor() {
    if (!draftPhoto || editorLoading) return;
    const photo = draftPhoto;
    editorLoading = true;
    try {
      await loadLib('Cropper');
    } catch {
      showExifNote("The photo editor needs internet and couldn't load. Try again when you're online.", true);
      return;
    } finally {
      editorLoading = false;
    }
    // the photo may have been removed or the form closed while the editor loaded
    if (draftPhoto !== photo || !catchDialog.open) return;
    const edit = draftPhoto.edit;
    ratio = edit ? edit.ratio : NaN;
    setRatioChip(ratio);
    editorDialog.showModal();
    editorImg.onload = () => {
      if (cropper) cropper.destroy();
      cropper = new window.Cropper(editorImg, {
        viewMode: 1,
        dragMode: 'move',
        aspectRatio: ratio,
        autoCropArea: 1,
        background: false,
        checkOrientation: false,
        toggleDragModeOnDblclick: false,
        ready() {
          if (!edit) return;
          cropper.rotateTo(edit.data.rotate);
          cropper.scale(edit.data.scaleX, edit.data.scaleY);
          fitPhoto();
          cropper.setData(edit.data);
        },
      });
    };
    editorImg.src = draftPhoto.src || draftPhoto.photo;
  }

  editorDialog.addEventListener('close', () => {
    if (cropper) { cropper.destroy(); cropper = null; }
    editorImg.onload = null;
    editorImg.removeAttribute('src');
  });

  $('#editPhoto').addEventListener('click', openEditor);

  editorDialog.addEventListener('click', e => {
    const btn = e.target.closest('[data-tool]');
    if (!btn || !cropper) return;
    const { rotate, scaleX, scaleY } = cropper.getData();
    // Cropper flips along the photo's own axes, so swap them when the photo is turned sideways.
    const sideways = Math.abs(rotate) % 180 === 90;
    switch (btn.dataset.tool) {
      case 'rotate-left':
      case 'rotate-right':
        cropper.rotate(btn.dataset.tool === 'rotate-left' ? -90 : 90);
        fitPhoto();
        fullCropBox();
        break;
      case 'flip-h': sideways ? cropper.scaleY(-scaleY) : cropper.scaleX(-scaleX); break;
      case 'flip-v': sideways ? cropper.scaleX(-scaleX) : cropper.scaleY(-scaleY); break;
      case 'reset':
        ratio = NaN;
        setRatioChip(ratio);
        cropper.setAspectRatio(NaN);
        cropper.rotateTo(0);
        cropper.scale(1, 1);
        fitPhoto();
        fullCropBox();
        break;
    }
  });

  $('.editor-ratios').addEventListener('change', e => {
    if (!cropper || e.target.name !== 'ratio') return;
    ratio = ratioValue(e.target.value);
    cropper.setAspectRatio(ratio);
    fullCropBox();
  });

  $('#applyEdit').addEventListener('click', () => {
    if (!cropper) return;
    const canvas = cropper.getCroppedCanvas({
      maxWidth: 1280,
      maxHeight: 1280,
      fillColor: '#1a3270',
      imageSmoothingEnabled: true,
      imageSmoothingQuality: 'high',
    });
    if (!canvas || !canvas.width) return;
    draftPhoto = {
      src: draftPhoto.src || draftPhoto.photo,
      edit: { data: cropper.getData(), ratio },
      photo: shrink(canvas, 1280, 0.82),
      thumb: shrink(canvas, 480, 0.75),
    };
    updatePhotoPreview();
    editorDialog.close();
  });
  $('#removePhoto').addEventListener('click', () => {
    draftPhoto = null;
    exifNote.hidden = true;
    updatePhotoPreview();
  });

  // ---------- Location ----------
  function updateCoordsLine(message) {
    if (message) {
      coordsLine.textContent = message;
      coordsLine.hidden = false;
      return;
    }
    if (!draftCoords) {
      coordsLine.hidden = true;
      return;
    }
    coordsLine.innerHTML = `<span>${ico('pin')} ${esc(fmtCoords(draftCoords))}</span>
      <a href="${esc(mapUrl(draftCoords))}" target="_blank" rel="noopener">Open map</a>
      <button type="button" class="link-btn" id="clearCoords">Forget GPS</button>`;
    coordsLine.hidden = false;
  }

  coordsLine.addEventListener('click', e => {
    if (!e.target.closest('#clearCoords')) return;
    if (draftCoords && locInput.value.trim() === fmtCoords(draftCoords)) locInput.value = '';
    draftCoords = null;
    updateCoordsLine();
  });

  $('#hereBtn').addEventListener('click', () => {
    const btn = $('#hereBtn');
    if (!navigator.geolocation) {
      updateCoordsLine("Location isn't available in this browser.");
      return;
    }
    btn.disabled = true;
    btn.innerHTML = ico('pin') + ' …';
    const done = () => { btn.disabled = false; btn.innerHTML = ico('pin') + ' Here'; };
    navigator.geolocation.getCurrentPosition(pos => {
      draftCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (!locInput.value.trim() || COORD_RE.test(locInput.value)) locInput.value = fmtCoords(draftCoords);
      updateCoordsLine();
      done();
    }, err => {
      updateCoordsLine(err.code === 1 ? 'Location permission was denied.' : "Couldn't find your location right now.");
      done();
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });

  // ---------- Weather chips (tap again to unselect) ----------
  const chipWrap = $('#weatherChips');
  chipWrap.innerHTML = WEATHER.map(([v, icon, label]) =>
    `<label class="chip"><input type="radio" name="weather" value="${v}"><span>${ico(icon)} ${label}</span></label>`).join('');
  const syncWeatherFlags = () => $$('input[name=weather]', chipWrap).forEach(r => { r.dataset.was = r.checked ? '1' : ''; });
  chipWrap.addEventListener('click', e => {
    const r = e.target.closest('input[type=radio]');
    if (!r) return;
    if (r.dataset.was) r.checked = false;
    syncWeatherFlags();
  });

  // ---------- Add / edit form ----------
  function openForm(c = null) {
    form.reset();
    editingId = c ? c.id : null;
    draftPhoto = c && c.photo ? { photo: c.photo, thumb: c.thumb || c.photo, src: c.photo, edit: null } : null;
    draftCoords = c && c.lat != null ? { lat: c.lat, lng: c.lng } : null;

    $('#formTitle').textContent = c ? 'Edit catch' : 'New catch!';
    $('#deleteBtn').hidden = !c;
    exifNote.hidden = true;
    setPhotoBusy(false);

    form.species.value = c ? c.species : '';
    lenInput.value = c && c.lengthCm != null ? U.lenFromCm(c.lengthCm) : '';
    wtInput.value = c && c.weightKg != null ? U.wtFromKg(c.weightKg) : '';
    whenInput.value = c ? (c.caughtAt || '') : toLocalInput(new Date());
    locInput.value = c ? (c.location || '') : '';
    form.bait.value = c ? (c.bait || '') : '';
    form.note.value = c ? (c.note || '') : '';
    $$('input[name=weather]', chipWrap).forEach(r => { r.checked = !!c && r.value === c.weather; });
    syncWeatherFlags();

    updateUnitUI();
    updatePhotoPreview();
    updateCoordsLine();
    catchDialog.showModal();
    catchDialog.scrollTop = 0;
  }

  const num = v => {
    const n = parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (photoBusy) return;
    const species = form.species.value.trim();
    if (!species) { form.species.focus(); return; }

    const prev = catches.find(x => x.id === editingId);
    const len = num(lenInput.value);
    const wt = num(wtInput.value);
    const weather = $('input[name=weather]:checked', chipWrap);
    const c = {
      id: prev ? prev.id : uid(),
      createdAt: prev ? prev.createdAt : new Date().toISOString(),
      species,
      lengthCm: len == null ? null : U.lenToCm(len),
      weightKg: wt == null ? null : U.wtToKg(wt),
      caughtAt: whenInput.value || '',
      location: locInput.value.trim(),
      lat: draftCoords ? draftCoords.lat : null,
      lng: draftCoords ? draftCoords.lng : null,
      bait: form.bait.value.trim(),
      weather: weather ? weather.value : '',
      note: form.note.value.trim(),
      photo: draftPhoto ? draftPhoto.photo : null,
      thumb: draftPhoto ? draftPhoto.thumb : null,
    };

    const k = keyOf(species);
    const hadSpecies = catches.some(x => x.id !== c.id && keyOf(x.species) === k);

    try {
      await store.put(c);
    } catch (err) {
      console.error(err);
      toast("Couldn't save. Your browser storage may be full.", 4000);
      return;
    }

    const i = catches.findIndex(x => x.id === c.id);
    if (i >= 0) catches[i] = c; else catches.push(c);
    catchDialog.close();
    renderAll();

    const best = personalBests().get(k);
    const kind = !hadSpecies ? 'first' : best && best.id === c.id ? 'pb' : 'new';
    if (!prev && kind === 'first') toast(`Your first ${species} in the diary!`);
    else if (!prev && kind === 'pb') toast(`New personal best ${species}!`, 3200);
    else toast(prev ? 'Catch updated' : 'Nice catch!');
    if (!prev) celebrate(c, kind);
  });

  // ---------- Celebration when a new catch lands ----------
  // The bobber goes under, the water splashes, and the new card rises out of it.
  // A personal best also gets its trophy stamped on; a first-ever species gets confetti.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const burst = (n, cls, min, max, from, to) => Array.from({ length: n }, (_, i) => {
    const a = from + (to - from) * (i + Math.random() * 0.6) / n;
    const d = min + Math.random() * (max - min);
    return `<span class="${cls}" style="--a:${a.toFixed(0)}deg;--d:${d.toFixed(0)}px;--c:${i % 4}"></span>`;
  }).join('');

  async function celebrate(c, kind) {
    if (!$('#view-gallery').classList.contains('is-active')) switchView('gallery');
    const find = () => gallery.querySelector(`[data-open="${CSS.escape(c.id)}"]`);
    let card = find();
    if (!card && filterSpecies !== 'all') {
      filterSpecies = 'all';
      prefs.set('filter', 'all');
      renderFilter();
      renderGallery();
      card = find();
    }
    if (!card) return;

    if (calm.matches) {
      card.scrollIntoView({ block: 'center' });
      card.classList.add('is-fresh');
      setTimeout(() => card.classList.remove('is-fresh'), 2400);
      return;
    }

    card.classList.add('is-landing');
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    await wait(500);

    const r = card.getBoundingClientRect();
    const fx = document.createElement('div');
    fx.className = `catch-fx is-${kind}`;
    fx.setAttribute('aria-hidden', 'true');
    fx.style.left = (r.left + scrollX + r.width / 2) + 'px';
    fx.style.top = (r.top + scrollY + r.height * 0.6) + 'px';
    fx.innerHTML = '<span class="fx-ring"></span><span class="fx-ring r2"></span><span class="fx-bobber"></span>'
      + burst(14, 'fx-drop', 40, 90, -165, -15)
      + (kind === 'new' ? '' : burst(kind === 'pb' ? 26 : 18, 'fx-bit', 90, 190, -175, -5));
    document.body.append(fx);

    await wait(700);
    fx.classList.add('splash');
    try { navigator.vibrate?.(25); } catch (e) { /* not supported */ }
    card.classList.replace('is-landing', 'is-rising');

    await wait(1700);
    fx.remove();
    card.classList.remove('is-rising');
  }

  async function deleteCatch(id) {
    const c = catches.find(x => x.id === id);
    if (!c || !confirm(`Delete this ${c.species} from your diary? This can't be undone.`)) return;
    try {
      await store.del(id);
    } catch (err) {
      console.error(err);
      toast("Couldn't delete that one");
      return;
    }
    catches = catches.filter(x => x.id !== id);
    if (catchDialog.open) catchDialog.close();
    dropDetail();
    renderAll();
    toast('Catch deleted');
  }

  $('#deleteBtn').addEventListener('click', () => editingId && deleteCatch(editingId));

  // ---------- Catch details, on the back of the card ----------
  const SKY_TITLES = { dawn: 'Caught at dawn', day: 'Caught in daylight', dusk: 'Caught at dusk', night: 'Caught at night' };
  function skyPhase(h) {
    if (h >= 5 && h < 8) return 'dawn';
    if (h >= 8 && h < 17) return 'day';
    if (h >= 17 && h < 21) return 'dusk';
    return 'night';
  }

  const phaseOf = c => c.caughtAt ? skyPhase(new Date(c.caughtAt).getHours()) : '';

  // "25 in" with the unit set smaller than the number
  const bigUnit = t => esc(t).replace(/ (\w+)$/, '<small>$1</small>');

  // The back of a card. `ratio` is the photo's shape, so the card has its final size before it moves.
  function detailHTML(c, ratio) {
    const best = personalBests().get(keyOf(c.species));
    const isPB = best && best.id === c.id;
    const w = WEATHER.find(x => x[0] === c.weather);
    const coords = c.lat != null ? { lat: c.lat, lng: c.lng } : null;
    const where = c.location && !COORD_RE.test(c.location) ? c.location : coords ? 'Pinned spot' : c.location;
    const map = coords ? ` <a href="${esc(mapUrl(coords))}" target="_blank" rel="noopener">Open map</a>` : '';
    const rows = [['When', esc(fmtDate(c, true)).replace(/\s(?=[AP]M$)/, '&nbsp;')], ['Where', esc(where) + map], ['Bait', esc(c.bait)], ['Weather', w ? w[2] : '']];

    // Under the photo, the card takes on the sky at the hour this fish was caught.
    const phase = phaseOf(c);
    return `
      <div class="detail-photo" style="aspect-ratio:${ratio || (c.photo ? 4 / 3 : 16 / 9)}">
        ${c.photo ? `<img src="${esc(c.thumb || c.photo)}" alt="Photo of ${esc(c.species)}" decoding="sync">` : fishSvg('')}
      </div>
      <div class="wash${phase ? ` wash-${phase}` : ''}" data-weather="${esc(c.weather || '')}">
        ${phase ? '<span class="wash-art" aria-hidden="true"><i class="stars"></i><i class="glow"></i><span class="orb"></span><span class="cloud c1"></span><span class="cloud c2"></span><span class="rain"></span></span>' : ''}
        <h2>${esc(c.species)}</h2>
        ${phase ? `<p>${SKY_TITLES[phase]}</p>` : ''}
      </div>
      <div class="detail-size">
        ${c.lengthCm != null ? `<span>${bigUnit(U.len(c.lengthCm))}</span>` : '<button type="button" class="link-btn" data-edit>Add length</button>'}
        ${c.weightKg != null ? `<span>${bigUnit(U.wt(c.weightKg))}</span>` : '<button type="button" class="link-btn" data-edit>Add weight</button>'}
        ${isPB ? `<span class="pb-tag">${ico('trophy')} Personal best</span>` : ''}
      </div>
      <dl class="detail-rows">${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      ${c.note ? `<p class="detail-note">${esc(c.note)}</p>` : ''}
      <div class="detail-foot">
        <button type="button" data-edit>Edit</button>
        <button type="button" data-delete>Delete</button>
      </div>`;
  }
  function fillDetail(c, ratio) {
    flyer.dataset.sky = phaseOf(c);
    detailBody.innerHTML = detailHTML(c, ratio);
    detailBody.dataset.id = c.id;
    detailBody.scrollTop = 0;
  }

  detailBody.addEventListener('click', e => {
    const id = detailBody.dataset.id;
    if (e.target.closest('[data-edit]')) {
      dropDetail();
      openForm(catches.find(x => x.id === id));
    } else if (e.target.closest('[data-delete]')) {
      deleteCatch(id);
    }
  });

  // ---------- Backup ----------
  function sanitize(raw) {
    const str = v => typeof v === 'string' ? v : '';
    const n = v => Number.isFinite(v) ? v : null;
    const img = v => typeof v === 'string' && (v.startsWith('data:image/') || /^demo\/[\w-]+\.(jpg|png|webp)$/.test(v)) ? v : null;
    return {
      id: String(raw.id),
      createdAt: str(raw.createdAt) || new Date().toISOString(),
      species: raw.species.trim(),
      lengthCm: n(raw.lengthCm),
      weightKg: n(raw.weightKg),
      caughtAt: str(raw.caughtAt),
      location: str(raw.location),
      lat: n(raw.lat),
      lng: n(raw.lng),
      bait: str(raw.bait),
      weather: WEATHER.some(w => w[0] === raw.weather) ? raw.weather : '',
      note: str(raw.note),
      photo: img(raw.photo),
      thumb: img(raw.thumb) || img(raw.photo),
    };
  }

  $('#exportBtn').addEventListener('click', () => {
    if (!catches.length) { toast('Nothing to back up yet'); return; }
    const data = { app: 'fishy-diary', version: 1, exportedAt: new Date().toISOString(), catches };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `fishbytes-${toLocalInput(new Date()).slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Backup saved');
  });

  $('#importInput').addEventListener('change', async e => {
    const input = e.target;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const list = Array.isArray(data) ? data : data && data.catches;
      if (!Array.isArray(list)) throw new Error('Not a backup');
      let count = 0;
      for (const raw of list) {
        if (!raw || !raw.id || typeof raw.species !== 'string' || !raw.species.trim()) continue;
        const c = sanitize(raw);
        await store.put(c);
        const i = catches.findIndex(x => x.id === c.id);
        if (i >= 0) catches[i] = c; else catches.push(c);
        count++;
      }
      renderAll();
      toast(`Restored ${plural(count, 'catch', 'catches')}`);
    } catch (err) {
      console.error(err);
      toast("That doesn't look like a FishBytes backup", 3500);
    }
  });

  // ---------- Cards afloat ----------
  // Cards ride a slow current: they bob and turn a little, each one just behind the last. At rest the
  // browser runs that by itself as one animation on one layer per card. Under a mouse, or while a
  // computer scrolls, code takes the card over with springs and hands it back once it settles.
  const TAU = Math.PI * 2;
  const CURRENT = 19200; // ms for the whole path: three bobs and two turns
  const BREATH = 3.6; // seconds for one breath under the mouse
  const swell = t => {
    const a = t / CURRENT * TAU, bob = Math.sin(a * 3);
    return { my: -6 * bob, x: 3.6 * bob, y: 5.2 * Math.sin(a * 2 + 1) };
  };
  const poseCSS = p => `translate(${p.mx || 0}px, ${p.my}px) perspective(1500px) rotate(${p.turn || 0}deg) rotateX(${p.x}deg) rotateY(${p.y}deg) scale(${p.grow || 1})`;
  const PATH = Array.from({ length: 49 }, (_, i) => ({ transform: poseCSS(swell(CURRENT * i / 48)) }));

  const now = () => document.timeline.currentTime || performance.now();
  const tiltOf = el => parseFloat(el.style.getPropertyValue('--tilt')) || 0;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const SPRINGS = ['x', 'y', 'my', 'up'];
  const pointer = { x: 0, y: 0, on: false };
  let rafts = [], frame = 0, lastFrame = 0, stir = 1, frames = 0, late = 0;
  const raftOf = el => rafts.find(r => r.card === el);

  const nearby = new IntersectionObserver(list => {
    for (const e of list) {
      const r = rafts.find(q => q.el === e.target);
      if (!r) continue;
      r.near = e.isIntersecting;
      if (r.near) drift(r); else rest(r);
    }
  }, { rootMargin: '150px 0px' });

  function launchRafts() {
    nearby.disconnect();
    for (const r of rafts) r.anim?.cancel();
    rafts = [...gallery.querySelectorAll('.raft')].map((el, i) => {
      const card = el.querySelector('.card'), find = s => el.querySelector(s);
      return {
        el, card, tilt: tiltOf(card), start: i * 550 - CURRENT * 50, near: false, away: false, awake: false, hot: false, anim: null,
        now: { x: 0, y: 0, my: 0, up: 0 }, speed: { x: 0, y: 0, my: 0, up: 0 }, to: { x: 0, y: 0, my: 0, up: 0 },
        px: 0.5, py: 0.5, lightX: 0.5, lightY: 0.5, edge: 0, breath: 0,
        img: find('.photo > *'), caption: find('.caption'), glare: find('.glare i'), halo: find('.halo'), spot: find('.edge i'),
      };
    });
    if (!calm.matches) for (const r of rafts) nearby.observe(r.el);
    tuck();
  }

  // On touch screens the browser skips drawing the cards you can't see. Each keeps its exact height, so
  // nothing jumps while you scroll.
  function tuck() {
    gallery.classList.remove('is-tucked');
    if (!gallery.offsetWidth || !matchMedia('(hover: none)').matches) return;
    const heights = rafts.map(r => getComputedStyle(r.el).height);
    rafts.forEach((r, i) => r.el.style.setProperty('--h', heights[i]));
    gallery.classList.add('is-tucked');
  }
  let galleryWidth = 0;
  new ResizeObserver(() => {
    if (gallery.offsetWidth === galleryWidth) return;
    galleryWidth = gallery.offsetWidth;
    tuck();
  }).observe(gallery);
  document.fonts?.addEventListener('loadingdone', tuck); // names can wrap differently in the pixel font

  // Hand the card to the browser.
  function drift(r) {
    if (r.anim || r.awake || r.away || !r.near || calm.matches) return;
    r.anim = r.el.animate(PATH, { duration: CURRENT, iterations: Infinity });
    r.anim.startTime = r.start;
    r.el.style.transform = '';
  }
  function dropAnim(r) {
    if (r.anim) r.anim.cancel();
    r.anim = null;
  }
  // Clear everything code has set on a card.
  function rest(r) {
    dropAnim(r);
    r.awake = r.hot = false;
    r.edge = r.breath = 0;
    for (const k of SPRINGS) r.now[k] = r.speed[k] = r.to[k] = 0;
    r.card.classList.remove('is-leaning');
    r.el.classList.remove('is-lit');
    for (const n of [r.el, r.img, r.caption, r.glare, r.halo, r.spot]) if (n) n.style.transform = n.style.opacity = '';
  }
  function wake(r) {
    if (r.away || !r.near) return;
    r.awake = true;
    if (!frame) { lastFrame = performance.now(); frame = requestAnimationFrame(steer); }
  }

  // The full pose right now: the current, plus whatever the springs add.
  function poseOf(r) {
    const s = swell(now() - r.start), n = r.now, up = clamp(n.up, 0, 1), calmer = 1 - 0.6 * up;
    const air = (0.5 - 0.5 * Math.cos(r.breath)) * up * (0.55 + 0.45 * r.edge);
    return { mx: 0, my: s.my * calmer + n.my, x: s.x * calmer + n.x, y: s.y * calmer + n.y, turn: -r.tilt * up, grow: 1 + 0.03 * n.up + 0.016 * air, air };
  }

  function steer(t) {
    const gap = t - lastFrame, dt = clamp(gap / 1000, 0.001, 0.032);
    lastFrame = t;
    // If this device can't keep up while scrolling, stop stirring and leave the rest running.
    if (stir) { frames++; if (gap > 34) late++; if (frames > 90) { if (late > 22) stir = 0; frames = late = 0; } }
    let busy = false;
    for (const r of rafts) {
      if (!r.awake) continue;
      let moving = r.hot;
      for (const k of SPRINGS) {
        const d = r.to[k] - r.now[k];
        r.speed[k] += (d * 95 - r.speed[k] * 14) * dt;
        r.now[k] += r.speed[k] * dt;
        if (Math.abs(d) + Math.abs(r.speed[k]) > 0.02) moving = true;
      }
      const rim = r.hot ? (Math.max(Math.abs(r.px - 0.5), Math.abs(r.py - 0.5)) * 2) ** 2 : 0;
      r.edge += (rim - r.edge) * (1 - Math.exp(-7 * dt));
      if (!moving && r.edge < 0.01) { rest(r); drift(r); continue; }
      busy = true;
      const p = poseOf(r);
      r.el.style.transform = poseCSS(p);
      dropAnim(r);
      if (r.hot || r.now.up > 0.01) light(r, p, dt);
    }
    frame = busy ? requestAnimationFrame(steer) : 0;
  }

  // Under the pointer the photo sits a little deeper than the text, and the edge catches the light.
  function light(r, p, dt) {
    const up = clamp(r.now.up, 0, 1), sx = r.now.y * 0.75, sy = -r.now.x * 0.75;
    r.breath += dt * TAU / BREATH;
    r.lightX += (r.px - r.lightX) * (1 - Math.exp(-14 * dt));
    r.lightY += (r.py - r.lightY) * (1 - Math.exp(-14 * dt));
    r.el.classList.add('is-lit');
    if (r.img) r.img.style.transform = `translate(${-sx}px, ${-sy}px) scale(${1 + 0.085 * up + 0.022 * p.air})`;
    r.caption.style.transform = `translate(${sx * 0.35}px, ${sy * 0.35}px)`;
    r.glare.style.transform = `translate(${(r.lightX - 0.5) * 48}%, ${(r.lightY - 0.5) * 42}%)`;
    const at = `translate(${r.lightX * r.w}px, ${r.lightY * r.h}px)`, shine = up * r.edge;
    r.halo.style.transform = r.spot.style.transform = at;
    r.halo.style.opacity = shine * (0.4 + 0.16 * p.air);
    r.spot.style.opacity = shine;
  }

  // Compare the pointer with where cards rest. Measuring a tilted card would feed its own movement
  // back in and make it shiver at the edges.
  function sense() {
    const open = pointer.on && !calm.matches && flight.state === 'closed';
    let origin = null;
    for (const r of rafts) {
      if (!r.near) continue;
      let hot = false;
      if (open && !r.card.matches('.is-landing, .is-rising')) {
        origin = origin || r.el.offsetParent.getBoundingClientRect();
        const w = r.el.offsetWidth, h = r.el.offsetHeight;
        const x = pointer.x - origin.left - r.el.offsetLeft, y = pointer.y - origin.top - r.el.offsetTop;
        hot = x > -7 && x < w + 7 && y > -7 && y < h + 7;
        if (hot) { r.w = w; r.h = h; r.px = clamp(x / w, 0, 1); r.py = clamp(y / h, 0, 1); }
      }
      if (hot && !r.hot && r.now.up < 0.05) { r.lightX = r.px; r.lightY = r.py; r.breath = 0; }
      if (hot !== r.hot) { r.hot = hot; r.card.classList.toggle('is-leaning', hot); wake(r); }
      r.to.x = hot ? (0.5 - r.py) * 14 : 0;
      r.to.y = hot ? (r.px - 0.5) * 14 : 0;
      r.to.up = hot ? 1 : 0;
    }
  }
  const pointAt = e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; sense(); };
  const pointAway = () => { if (pointer.on) { pointer.on = false; sense(); } };
  // Only a mouse does this. On a touch screen the cards just float.
  const hovers = matchMedia('(hover: hover) and (pointer: fine)');
  gallery.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') pointAt(e); }, { passive: true });
  gallery.addEventListener('pointerleave', pointAway);

  // Scrolling on a computer stirs the water: cards tip back, trail a little, then settle.
  let lastScroll = scrollY;
  addEventListener('scroll', () => {
    const dy = scrollY - lastScroll;
    lastScroll = scrollY;
    if (pointer.on) sense();
    if (!stir || !hovers.matches || calm.matches || flight.state !== 'closed' || Math.abs(dy) > innerHeight) return;
    for (const r of rafts) {
      if (!r.near) continue;
      r.speed.x = clamp(r.speed.x - dy * 2.2, -78, 78);
      r.speed.my = clamp(r.speed.my + dy * 1.9, -78, 78);
      wake(r);
    }
  }, { passive: true });

  // Every few seconds a personal best on screen catches the light by itself, each in turn.
  let turnToShine = 0;
  setInterval(() => {
    if (document.hidden || calm.matches || flight.state !== 'closed') return;
    const shiny = rafts.filter(r => r.near && !r.hot && r.card.classList.contains('is-pb') && onScreen(r.card));
    if (!shiny.length) return;
    const foil = shiny[turnToShine++ % shiny.length].card.querySelector('.foil');
    foil.classList.add('is-on');
    foil.animate({ transform: ['translateX(-110%)', 'translateX(110%)'] }, { duration: 1800, easing: 'ease-in-out' }).onfinish = () => foil.classList.remove('is-on');
  }, 3500);
  calm.addEventListener('change', () => { rafts.forEach(rest); launchRafts(); });

  // ---------- The turn ----------
  // A catch is one card: the photo card is its front and the details are its back. Opening turns
  // it over once on its way to the middle, closing turns it back. It is a single transform on a
  // single curve, so the browser can run it without touching the page.
  const TURN_MS = 850;
  const TURN_EASE = 'cubic-bezier(.4, .05, .38, 1)';
  const OPEN_POSE = 'translate(0px, 0px) perspective(1500px) rotate(0deg) rotateX(0deg) rotateY(180deg) scale(1, 1)';
  const flyer = $('#flyer'), flyerFront = $('#flyerFront'), scrim = $('#scrim');
  const flight = { state: 'closed', el: null, turn: null, fade: null, raft: null, at: 0, springs: null, back: false };

  // What flies: a whole gallery card, or the photo of a Stats row.
  const partOf = el => el.classList.contains('card') ? el : el.querySelector('.thumb, .rosette');
  function onScreen(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  }

  // The pose that lays the open card exactly over its place in the page.
  function poseAt(el, { x = 0, y = 0, mx = 0, my = 0, tilt = 0, grow = 1 } = {}) {
    const a = el.getBoundingClientRect(), b = flyer.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    const dx = a.left + a.width / 2 - b.left - b.width / 2;
    const dy = a.top + a.height / 2 - b.top - b.height / 2;
    flyerFront.style.width = w + 'px';
    flyerFront.style.height = h + 'px';
    flyerFront.style.transform = `scale(${b.width / w}, ${b.height / h})`;
    return `translate(${dx + mx}px, ${dy + my}px) perspective(1500px) rotate(${tilt}deg) rotateX(${x}deg) rotateY(${y}deg) scale(${w / b.width * grow}, ${h / b.height * grow})`;
  }

  function fillFront(el) {
    const img = el.querySelector('img');
    if (el.classList.contains('card')) {
      const copy = document.createElement('div');
      copy.className = el.className;
      copy.innerHTML = el.innerHTML;
      flyerFront.replaceChildren(copy);
    } else {
      const pic = document.createElement('div');
      pic.className = 'flyer-pic';
      pic.append((img || el.querySelector('svg')).cloneNode(true));
      flyerFront.replaceChildren(pic);
    }
    flyerFront.querySelectorAll('img').forEach(i => { i.loading = 'eager'; i.decoding = 'sync'; });
  }

  function turnCard(from, to, ms, shade) {
    flyer.classList.remove('is-flat', 'is-alive');
    flight.turn = flyer.animate({ transform: [from, to] }, { duration: ms, easing: TURN_EASE, fill: 'both' });
    flight.fade = scrim.animate({ opacity: shade }, { duration: ms * 0.8, easing: 'ease-out', fill: 'both' });
    flight.turn.onfinish = () => flight.state === 'opening' ? settle() : dropDetail();
  }

  // The open card's place in the page stays empty, and its spot in the current waits for it.
  function leaveFrom(el, floating) {
    const raft = raftOf(el);
    flight.el = el;
    flight.raft = raft;
    flight.back = false;
    if (raft) {
      flight.at = now() - raft.start;
      flight.springs = { ...raft.now };
    }
    fillFront(el);
    if (raft && !floating) { raft.away = true; rest(raft); }
  }
  // Put the card back in its place, afloat where it left off.
  function settleBack() {
    if (flight.el) flight.el.classList.remove('is-out');
    const r = flight.raft;
    if (!r || !r.away) return;
    r.away = false;
    r.start = now() - flight.at;
    if (flight.back && r.near) { Object.assign(r.now, flight.springs); r.el.style.transform = poseCSS(poseOf(r)); wake(r); } else drift(r);
  }

  // The open card's place is empty now. It floats on unseen: stopping it here and starting it again for the
  // next slide costs Safari's engine a redraw each time.
  function vacate() {
    flight.el.classList.add('is-out');
    shellOf(flight.el).style.opacity = '';
  }
  // Hold the empty place still, so the card can land on it.
  function holdPlace() {
    const r = flight.raft;
    if (!r || r.away) return;
    flight.at = now() - r.start;
    r.away = true;
    rest(r);
  }

  function openDetail(id, src) {
    const c = catches.find(x => x.id === id);
    if (!c || flight.state !== 'closed') return;
    const el = partOf(src), img = el.querySelector('img');
    // The card leaves in exactly the pose it has now, and its place in the current waits for it.
    const raft = raftOf(el);
    let held = { tilt: el === src ? tiltOf(el) : 0 };
    if (raft) {
      const p = poseOf(raft);
      held = { ...p, tilt: raft.tilt + p.turn };
    }
    flight.state = 'opening';
    fillDetail(c, img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0);
    pointer.on = false;
    leaveFrom(el);
    flyer.classList.add('is-flat');
    detailDialog.show();
    watchBack();
    if (calm.matches) { scrim.style.opacity = 0.72; settle(); return; }
    const from = poseAt(el, held);
    el.classList.add('is-out');
    turnCard(from, OPEN_POSE, TURN_MS, [0, 0.72]);
  }

  // The card has landed: lie flat, then bring in the sharp photo so decoding it can't disturb the turn.
  function settle() {
    flight.state = 'open';
    scrim.style.opacity = 0.72;
    flyer.classList.add('is-flat');
    flyerFront.querySelectorAll('[style]').forEach(n => { n.style.transform = ''; }); // at rest for the way back
    if (flight.turn) { flight.turn.cancel(); flight.fade.cancel(); }
    openStrip();
  }
  function sharpen() {
    const c = catches.find(x => x.id === detailBody.dataset.id);
    const small = detailBody.querySelector('.detail-photo img');
    if (!c || !small || small.dataset.sharp || !c.thumb || !c.photo) return;
    const full = new Image();
    full.alt = small.alt;
    full.dataset.sharp = '1';
    full.src = c.photo;
    // Not while the strip is moving; it asks again when it lands.
    full.small = small;
    full.decode().then(() => { if (!strip.slide && !strip.drag && detailBody.contains(small)) small.replaceWith(full); }, () => {});
  }
  // Only the open card carries a full-size photo; a neighbor goes back to its small one.
  function soften(page) {
    const full = page.querySelector('.detail-photo img[data-sharp]');
    if (full && full.small) full.replaceWith(full.small);
  }

  function closeDetail() {
    if (flight.state === 'opening') { // changed their mind mid-turn: go back the same way
      flight.state = 'closing';
      flight.back = true;
      flight.turn.reverse();
      flight.fade.reverse();
      return;
    }
    if (flight.state !== 'open' || strip.drag) return;
    if (strip.slide) { strip.closing = true; return; } // let the strip land first
    payUp();
    if (strip.moved) {
      scrollTo({ top: scrollY, behavior: 'instant' });
      const r = flight.el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) flight.el.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
    if (calm.matches) return dropDetail();
    holdPlace();
    const afloat = floatNow();
    holdSky();
    closeStrip();
    flight.state = 'closing';
    if (onScreen(flight.el)) {
      const tilt = flight.el.classList.contains('card') ? tiltOf(flight.el) : 0;
      const from = `translate(0px, ${afloat.my}px) perspective(1500px) rotate(0deg) rotateX(${afloat.x}deg) rotateY(${180 + afloat.y}deg) scale(1, 1)`;
      turnCard(from, poseAt(flight.el, { ...(flight.raft ? swell(flight.at) : {}), tilt }), TURN_MS * 0.85, [0.72, 0]);
    } else { // its place in the page is out of sight, so just fade
      flight.turn = detailDialog.animate({ opacity: [1, 0] }, { duration: 200, fill: 'both' });
      flight.fade = scrim.animate({ opacity: [0.72, 0] }, { duration: 200, fill: 'both' });
      flight.turn.onfinish = dropDetail;
    }
  }

  // Close at once and put everything back.
  function dropDetail() {
    if (flight.state === 'closed') return;
    payUp();
    const home = strip.moved && flight.el ? flight.el.closest('[data-open]') : null;
    flight.state = 'closed';
    settleBack();
    clearStrip();
    strip.moved = false;
    detailDialog.close();
    if (home) home.focus({ preventScroll: true });
    if (flight.turn) { flight.turn.onfinish = null; flight.turn.cancel(); flight.fade.cancel(); }
    flight.el = flight.turn = flight.fade = flight.raft = null;
    scrim.style.opacity = '';
    flyerFront.replaceChildren();
    backWatch?.destroy();
    backWatch = null;
  }

  // The catch view covers the page without being a modal dialog. showModal() switches off everything behind
  // it, which redraws the whole lake twice per card and froze phones. So what it did for free is done here:
  // the back gesture, Escape, keeping Tab inside, and holding the page still.
  let backWatch = null;
  function watchBack() {
    if (!window.CloseWatcher) return;
    backWatch = new CloseWatcher();
    backWatch.onclose = () => { backWatch = null; closeDetail(); };
  }
  const cardScrolls = () => detailBody.scrollHeight > detailBody.clientHeight + 1;
  document.addEventListener('keydown', e => {
    if (flight.state === 'closed') return;
    if (e.key === 'Escape') { e.preventDefault(); closeDetail(); return; }
    if (e.key === 'Tab') {
      const stops = [...detailDialog.querySelectorAll('a[href], button')].filter(x => !x.closest('[inert]') && x.getClientRects().length);
      const at = stops.indexOf(document.activeElement), last = stops.length - 1;
      if (at < 0 || at === (e.shiftKey ? 0 : last)) { e.preventDefault(); stops[e.shiftKey ? last : 0]?.focus(); }
      return;
    }
    const page = detailBody.clientHeight * 0.85;
    const by = { ArrowUp: -60, ArrowDown: 60, PageUp: -page, PageDown: page, Home: -1e6, End: 1e6, ' ': e.shiftKey ? -page : page }[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey || (e.key === ' ' && e.target.closest('a, button'))) return;
    e.preventDefault();
    detailBody.scrollBy({ top: by, behavior: calm.matches ? 'instant' : 'smooth' });
  });
  const still = e => { if (e.cancelable && !e.ctrlKey && !(e.touches?.length > 1) && !(detailBody.contains(e.target) && cardScrolls())) e.preventDefault(); };
  detailDialog.addEventListener('wheel', still, { passive: false });
  detailDialog.addEventListener('touchmove', still, { passive: false });
  // The browser can force it shut. It says so a moment late, so by then the next card may already be open.
  detailDialog.addEventListener('close', () => { if (!detailDialog.open) dropDetail(); });
  detailDialog.addEventListener('click', e => {
    if (e.target.closest('.flyer, .strip-btn')) return;
    // A tap on the neighbor peeking in goes to it; anywhere else closes.
    for (const dir of alone() ? [] : [-1, 1]) {
      const r = sides[dir].getBoundingClientRect();
      if (detailDialog.classList.contains('has-strip') && r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return go(dir);
    }
    closeDetail();
  });

  // ---------- The strip ----------
  // An open card has its neighbors beside it, in the order you came from. A swipe, an arrow key or an
  // arrow button slides all three along together: one movement on one curve, tipping a little as if
  // the water pushed them. When it lands, the cards trade places and the strip is centred again.
  const pageNow = $('#pageNow'), prevBtn = $('#prevCatch'), nextBtn = $('#nextCatch');
  const sides = { [-1]: $('#pagePrev'), 1: $('#pageNext') };
  const strip = { order: [], index: -1, step: 0, at: 0, slide: null, drag: null, moved: false, closing: false, float: null, floatFrom: 0, shine: 0, todo: [], timer: 0, owed: null };
  const SLIDE_MS = 560;

  // Where a card sits when it is `d` places from the middle. It leans a little on the way and is upright
  // at either end. Phones only: leaning three open cards made slides on large screens a third slower.
  // On a wide screen the open card is alone at rest. A neighbor comes out of the dark as it moves in,
  // and the card it replaces sinks back into it.
  const alone = () => innerWidth >= 720;
  function placeAt(d) {
    if (alone()) {
      const far = Math.min(1, Math.abs(d)), gone = clamp((far - 0.4) / 0.6, 0, 1);
      return {
        card: { transform: `translate(${d * strip.step * 0.86}px, ${far * 16}px) scale(${1 - 0.07 * far})`, opacity: 1 - gone * gone * (3 - 2 * gone) },
        veil: { opacity: 0.8 * far },
      };
    }
    const far = Math.min(1, Math.abs(d)), lean = innerWidth < 720 && far < 1 ? `rotate(${1.6 * Math.sin(Math.PI * clamp(d, -1, 1))}deg) ` : '';
    return {
      card: { transform: `translate(${d * strip.step}px, ${far * 9}px) ${lean}scale(${1 - 0.03 * far})` },
      veil: { opacity: 0.55 * far },
    };
  }
  const veilOf = page => page.querySelector('.veil');
  // Slide the three cards, each with the shade that lies over it, through these places.
  function runStrip(stops, timing) {
    const runs = [];
    eachPage((page, i) => {
      const places = stops.map(d => placeAt(i + d));
      runs.push(page.animate(places.map(p => p.card), { ...timing, fill: 'both' }));
      runs.push(veilOf(page).animate(places.map(p => p.veil), { ...timing, fill: 'both' }));
    });
    settleBack();
    eachBehind((el, i) => {
      const seen = stops.map(d => seenAt(i + d));
      if (seen.some(o => o < 1)) runs.push(shellOf(el).animate({ opacity: seen }, { ...timing, fill: 'both' }));
    });
    return runs;
  }
  // Behind the strip, a catch shows in the gallery only as far as its big card is from the middle. So the two
  // always move together, under a finger too: one fades back into its place as the next one leaves its own.
  const seenAt = d => calm.matches ? 1 : Math.min(1, Math.abs(d));
  const eachBehind = fn => { for (const i of [-1, 0, 1]) { const src = strip.order[strip.index + i]; if (src) fn(partOf(src), i); } };
  const shellOf = el => el.closest('.raft') || el; // it already has a layer of its own, so fading it is cheap
  let faded = [];
  function placeBehind(d) {
    for (const el of faded) el.style.opacity = '';
    faded = [];
    if (!d) return; // at rest, only the open card's place is empty: payUp() sees to that
    settleBack();
    eachBehind((el, i) => {
      const seen = seenAt(i + d);
      if (seen < 1) { shellOf(el).style.opacity = seen; faded.push(shellOf(el)); }
    });
  }
  const eachPage = fn => { fn(sides[-1], -1); fn(pageNow, 0); fn(sides[1], 1); };
  function placeStrip(d) {
    strip.at = d;
    eachPage((page, i) => {
      const p = placeAt(i + d);
      page.style.transform = p.card.transform;
      page.style.opacity = p.card.opacity ?? '';
      veilOf(page).style.opacity = p.veil.opacity;
    });
    if (!d) pageNow.style.transform = '';
    placeBehind(d);
  }

  // Only the middle card's sky moves. When it steps aside its clouds stay where they are, and carry on
  // from there if it comes back.
  function holdSky() {
    for (const el of detailBody.querySelectorAll('.cloud, .glow')) {
      const a = el.getAnimations()[0];
      if (!a) continue;
      const { transform, opacity } = getComputedStyle(el);
      el.style.animationDelay = `${a.effect.getTiming().delay - a.currentTime}ms`;
      el.style.transform = transform;
      el.style.opacity = opacity;
    }
  }

  function fillSide(dir) {
    const page = sides[dir], card = page.firstElementChild, body = page.querySelector('.catch-scroll');
    const src = strip.order[strip.index + dir];
    const c = src && catches.find(x => x.id === src.dataset.open);
    page.hidden = !c;
    if (!c) { body.replaceChildren(); return; }
    const img = partOf(src).querySelector('img');
    card.dataset.sky = phaseOf(c);
    body.innerHTML = detailHTML(c, img && img.naturalWidth ? img.naturalWidth / img.naturalHeight : 0);
    const pic = body.querySelector('.detail-photo img');
    if (pic && !(img && img.naturalWidth)) {
      pic.addEventListener('load', () => { pic.parentNode.style.aspectRatio = pic.naturalWidth / pic.naturalHeight; }, { once: true });
    }
  }

  const stepWidth = () => pageNow.offsetWidth + (innerWidth < 720 ? 6 : 84);
  addEventListener('resize', () => {
    if (!detailDialog.classList.contains('has-strip')) return;
    strip.step = stepWidth();
    if (!strip.slide && !strip.drag) placeStrip(0);
  });
  function openStrip() {
    const list = gallery.contains(flight.el) ? '#gallery .card' : '#statsBody .pb-item';
    strip.order = $$(list);
    strip.index = strip.order.findIndex(el => el.dataset.open === detailBody.dataset.id);
    strip.moved = strip.closing = false;
    // Everything at once would make the landing stutter, so it follows in small steps.
    strip.todo = [
      sharpen,
      () => { strip.step = stepWidth(); fillSide(-1); },
      () => { fillSide(1); placeStrip(0); markEnds(); },
      () => detailDialog.classList.add('has-strip'),
      liven,
    ];
    stepThrough(80);
  }
  function stepThrough(wait) {
    if (calm.matches) return finishStrip();
    clearTimeout(strip.timer);
    const next = () => {
      strip.todo.shift()?.();
      if (strip.todo.length) strip.timer = setTimeout(next, 60);
    };
    strip.timer = setTimeout(next, wait);
  }
  // Someone is quicker than that: do the rest now.
  function finishStrip() {
    clearTimeout(strip.timer);
    while (strip.todo.length) strip.todo.shift()();
  }
  function closeStrip() {
    clearTimeout(strip.timer);
    strip.todo = [];
    quiet();
    detailDialog.classList.remove('has-strip');
    // The neighbors leave the page as soon as they have faded, so the turn home carries only one card.
    for (const page of [sides[-1], sides[1]]) {
      if (page.hidden) continue;
      if (calm.matches || flight.state === 'closed') { page.hidden = true; continue; }
      page.animate({ opacity: [getComputedStyle(page).opacity, 0] }, { duration: 140, fill: 'both' }).onfinish = e => { page.hidden = true; e.target.cancel(); };
    }
  }
  function clearStrip() {
    strip.slide?.runs.forEach(a => { a.onfinish = null; a.cancel(); });
    strip.slide = strip.drag = null;
    closeStrip();
    strip.at = 0;
    for (const el of faded) el.style.opacity = '';
    faded = [];
    // Nothing of the strip may stay behind: the next card opens as light as the first.
    eachPage((page, i) => {
      page.getAnimations().forEach(a => a.cancel());
      page.style.transform = page.style.opacity = veilOf(page).style.opacity = '';
      if (i) { page.hidden = true; page.querySelector('.catch-scroll').replaceChildren(); }
    });
    $('#stripSay').textContent = '';
  }
  function markEnds() {
    prevBtn.setAttribute('aria-disabled', strip.index <= 0);
    nextBtn.setAttribute('aria-disabled', strip.index < 0 || strip.index >= strip.order.length - 1);
  }
  const hasNeighbor = dir => strip.index >= 0 && !!strip.order[strip.index + dir];

  // How far along the strip is this instant, even halfway through a slide.
  function stripNow() {
    const s = strip.slide;
    return s ? s.from + (s.to - s.from) * (s.runs[0].effect.getComputedTiming().progress ?? 1) : strip.at;
  }

  function slideTo(dir, ms, easing) {
    const from = strip.at, to = -dir;
    if (calm.matches) { placeStrip(0); if (dir) { trade(dir); payUp(); fillSide(dir); sharpen(); } return; }
    easeFloat(ms);
    const stops = Array.from({ length: 9 }, (_, i) => from + (to - from) * i / 8);
    const runs = runStrip(stops, { duration: ms, easing });
    strip.slide = { dir, from, to, runs };
    runs[0].onfinish = land;
    if (dir) followBehind(strip.order[strip.index + dir]);
  }
  function land() {
    const s = strip.slide;
    if (!s) return;
    strip.slide = null;
    s.runs[0].onfinish = null;
    placeStrip(0);
    if (s.dir) trade(s.dir);
    payUp();
    s.runs.forEach(a => a.cancel());
    if (strip.closing) { strip.closing = false; closeDetail(); return; }
    strip.todo = s.dir ? [() => { fillSide(s.dir); appear(sides[s.dir]); }, () => soften(sides[-s.dir]), sharpen, liven] : [sharpen, liven];
    stepThrough(30);
  }
  const appear = page => { if (!page.hidden) page.animate([{ opacity: 0 }, {}], { duration: 200 }); };
  // Catch a slide in the air: finish its trade, and carry on from exactly where the cards are.
  function interrupt() {
    const s = strip.slide;
    if (!s) return;
    const d = stripNow() + s.dir;
    strip.slide = null;
    s.runs[0].onfinish = null;
    if (s.dir) { trade(s.dir); payUp(); fillSide(s.dir); soften(sides[-s.dir]); }
    placeStrip(d);
    s.runs.forEach(a => a.cancel());
  }

  // The neighbor becomes the open card, the open card becomes a neighbor, and a new one joins the end.
  function trade(dir) {
    const inn = sides[dir], out = sides[-dir];
    const innBody = inn.querySelector('.catch-scroll'), outBody = out.querySelector('.catch-scroll');
    holdSky();
    const leaving = [...detailBody.childNodes], arriving = [...innBody.childNodes], scrolled = detailBody.scrollTop;
    out.hidden = false;
    outBody.replaceChildren(...leaving);
    outBody.scrollTop = scrolled;
    out.firstElementChild.dataset.sky = flyer.dataset.sky;
    flyer.dataset.sky = inn.firstElementChild.dataset.sky;
    detailBody.replaceChildren(...arriving);
    detailBody.scrollTop = 0;
    strip.index += dir;
    strip.moved = true;
    const src = strip.order[strip.index];
    detailBody.dataset.id = src.dataset.open;
    inn.hidden = true; // until its next card is in
    strip.owed = src;
    markEnds();
    $('#stripSay').textContent = `${detailBody.querySelector('h2').textContent}, ${strip.index + 1} of ${strip.order.length}`;
  }

  // The gallery's side of a trade: the card you left goes back to its place, the new one leaves its own.
  function payUp() {
    const src = strip.owed;
    strip.owed = null;
    if (src) {
      settleBack();
      leaveFrom(partOf(src), !calm.matches);
    }
    if (!calm.matches && !strip.slide && !strip.drag && !strip.at && flight.state === 'open') vacate();
  }

  // The gallery follows along behind, so closing always lands on the catch you ended on.
  function followBehind(src) {
    const r = partOf(src).getBoundingClientRect();
    if (r.top > 70 && r.bottom < innerHeight - 110) return;
    scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: calm.matches ? 'instant' : 'smooth' });
  }

  function go(dir) {
    if (flight.state !== 'open' || strip.drag || strip.closing) return;
    finishStrip();
    interrupt();
    if (hasNeighbor(dir)) return slideTo(dir, SLIDE_MS, TURN_EASE);
    // First or last catch: give a little, then ease back.
    if (calm.matches) return;
    if (strip.at) return slideTo(0, 420, SETTLE_EASE);
    easeFloat(420);
    const runs = runStrip([0, -dir * 0.07, 0], { duration: 420, easing: 'ease-in-out' });
    strip.slide = { dir: 0, from: 0, to: 0, runs };
    runs[0].onfinish = land;
  }
  prevBtn.addEventListener('click', () => go(-1));
  nextBtn.addEventListener('click', () => go(1));
  document.addEventListener('keydown', e => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir || flight.state !== 'open' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (!(e.repeat && strip.slide)) go(dir);
  });

  // Swiping. The browser keeps up-and-down for scrolling the card; sideways is ours.
  const SETTLE_EASE = 'cubic-bezier(.22, .75, .3, 1)';
  let swipe = null, swiped = 0;
  detailDialog.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary || flight.state !== 'open' || strip.closing) return;
    swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, time: e.timeStamp, speed: 0 };
  });
  detailDialog.addEventListener('pointermove', e => {
    if (!swipe || e.pointerId !== swipe.id) return;
    if (!strip.drag) {
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (flight.state !== 'open' || strip.closing) { swipe = null; return; }
      finishStrip();
      interrupt();
      easeFloat(260);
      strip.drag = { x: e.clientX, from: strip.at, queued: false };
      detailDialog.setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - swipe.time;
    if (dt > 0) swipe.speed = swipe.speed * 0.4 + (e.clientX - swipe.last) / dt * 0.6;
    swipe.last = e.clientX;
    swipe.time = e.timeStamp;
    if (strip.drag.queued) return;
    strip.drag.queued = true;
    requestAnimationFrame(() => {
      if (!strip.drag) return;
      strip.drag.queued = false;
      let d = strip.drag.from + (swipe.last - strip.drag.x) / strip.step;
      if (!hasNeighbor(d < 0 ? 1 : -1)) d *= 0.22; // nothing that way: it pulls back
      placeStrip(clamp(d, -1, 1));
    });
  });
  function letGo(e) {
    if (!swipe || e.pointerId !== swipe.id) return;
    const held = strip.drag, speed = e.type === 'pointercancel' || e.timeStamp - swipe.time > 90 ? 0 : swipe.speed;
    swipe = strip.drag = null;
    if (!held) return;
    swiped = performance.now();
    const d = strip.at;
    let dir = Math.abs(speed) > 0.35 ? -Math.sign(speed) : Math.abs(d) > 0.3 ? -Math.sign(d) : 0;
    if (dir && (!hasNeighbor(dir) || Math.sign(d) === dir)) dir = 0;
    const left = Math.abs(-dir - d) * strip.step;
    slideTo(dir, clamp(left / Math.max(0.7, Math.abs(speed)) * 1.5, 300, 520), SETTLE_EASE);
  }
  detailDialog.addEventListener('pointerup', letGo);
  detailDialog.addEventListener('pointercancel', letGo);
  // A swipe that ends on a link or button is not a tap on it.
  detailDialog.addEventListener('click', e => {
    if (performance.now() - swiped < 80) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------- An open card, alive ----------
  // It rides a much smaller version of the gallery's current, so the words stay easy to read.
  const drifted = t => {
    const a = t / CURRENT * TAU, bob = Math.sin(a * 3);
    return { my: -3 * bob, x: 0.9 * bob, y: 1.6 * Math.sin(a * 2) };
  };
  const FLOAT = Array.from({ length: 49 }, (_, i) => ({ transform: poseCSS(drifted(CURRENT * i / 48)) }));
  const floatNow = () => strip.float ? drifted(now() - strip.floatFrom) : { my: 0, x: 0, y: 0 };

  function liven() {
    if (calm.matches || flight.state !== 'open') return;
    flyer.classList.add('is-alive');
    strip.float?.cancel();
    strip.floatFrom = now();
    strip.float = flyer.animate(FLOAT, { duration: CURRENT, iterations: Infinity });
    strip.float.startTime = strip.floatFrom;
    clearTimeout(strip.shine);
    strip.shine = setTimeout(shineOpen, 900);
  }
  // Ease the float out before the strip moves, so the cards change places without a hop.
  function easeFloat(ms) {
    clearTimeout(strip.shine);
    if (!strip.float) return;
    const from = poseCSS(floatNow());
    strip.float.cancel();
    strip.float = null;
    flyer.animate({ transform: [from, poseCSS({ my: 0, x: 0, y: 0 })] }, { duration: Math.min(ms, 300), easing: 'ease-out' });
  }
  function quiet() {
    clearTimeout(strip.shine);
    strip.float?.cancel();
    strip.float = null;
  }
  // A personal best catches the light now and then, as it does in the gallery.
  function shineOpen() {
    if (flight.state !== 'open' || !detailBody.querySelector('.pb-tag')) return;
    const foil = $('#openFoil');
    foil.classList.add('is-on');
    foil.animate({ transform: ['translateX(-110%)', 'translateX(110%)'] }, { duration: 2000, easing: 'ease-in-out' }).onfinish = () => foil.classList.remove('is-on');
    strip.shine = setTimeout(shineOpen, 5500);
  }

  // ---------- Global events ----------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-open], [data-action="new"], [data-view], [data-close]');
    if (!el) return;
    if (el.dataset.open) openDetail(el.dataset.open, el);
    else if (el.dataset.action === 'new') openForm();
    else if (el.dataset.view) switchView(el.dataset.view);
    else if (el.hasAttribute('data-close')) {
      const d = el.closest('dialog');
      if (d === detailDialog) closeDetail(); else d.close();
    }
  });

  for (const d of [catchDialog, $('#editorDialog')]) {
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
  }

  filterSel.addEventListener('change', () => {
    filterSpecies = filterSel.value;
    prefs.set('filter', filterSpecies);
    renderGallery();
  });

  sortSel.addEventListener('change', () => {
    sortBy = sortSel.value;
    prefs.set('sort', sortBy);
    renderGallery();
  });

  $('#unitToggle').addEventListener('click', () => {
    units = units === 'imperial' ? 'metric' : 'imperial';
    prefs.set('units', units);
    updateUnitUI();
    renderGallery();
    renderStats();
    toast(units === 'imperial' ? 'Showing inches & pounds' : 'Showing centimeters & kilograms');
  });

  // ---------- Bubbles ----------
  function makeBubbles() {
    const layer = $('.bubbles');
    const count = window.innerWidth < 600 ? 8 : 14;
    for (let i = 0; i < count; i++) {
      const b = document.createElement('span');
      b.style.setProperty('--size', (6 + Math.random() * 20).toFixed(1) + 'px');
      b.style.setProperty('--left', (Math.random() * 100).toFixed(1) + '%');
      b.style.setProperty('--dur', (9 + Math.random() * 10).toFixed(1) + 's');
      b.style.setProperty('--delay', (-Math.random() * 19).toFixed(1) + 's');
      b.style.setProperty('--drift', (Math.random() * 40 - 20).toFixed(0) + 'px');
      layer.appendChild(b);
    }
  }

  // ---------- Start ----------
  async function init() {
    makeBubbles();
    sortSel.value = SORTERS[sortBy] ? sortBy : 'newest';
    sortBy = sortSel.value;
    updateUnitUI();

    if (DEMO) {
      try {
        const res = await fetch('demo.json');
        const data = await res.json();
        catches = data.catches
          .filter(raw => raw && raw.id && typeof raw.species === 'string' && raw.species.trim())
          .map(sanitize);
      } catch (err) {
        console.error(err);
        toast("Couldn't load the sample diary", 5000);
      }
      renderAll();
      return;
    }

    try {
      db = await openDB();
      catches = await store.all();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (err) {
      console.error(err);
      toast("This browser is blocking storage, so catches won't be saved.", 6000);
    }
    renderAll();
  }

  init();
})();
