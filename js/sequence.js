// Sequenz-Modus: eigene Abfolgen zusammenstellen, speichern und mit Atem-Timer üben.
// Nutzt POSES/CATEGORIES (data.js) sowie root, state, speak und poseVisualParts (app.js, zur Laufzeit).

const SEQ_STORAGE_KEY = 'ashtanga-sequences-v1';
const SEQ_BREATH_OPTIONS = [3, 4, 5, 6, 7, 8, 10];
const SEQ_TRANSITION_OPTIONS = [0, 5, 10, 15, 20, 30];
const SEQ_LIMITS = { breaths: 200, reps: 20 };

// Posen, die abwechselnd auf beiden Seiten geübt werden (Standard: 2 Durchgänge)
const SEQ_SIDED = new Set([
  'utthita-trikonasana', 'parivrtta-trikonasana', 'utthita-parsvakonasana', 'parivrtta-parsvakonasana',
  'parsvottanasana', 'utthita-hasta-padangusthasana', 'ardha-baddha-padmottanasana',
  'virabhadrasana-a', 'virabhadrasana-b', 'ardha-baddha-padma-paschimottanasana',
  'trianga-mukhaikapada-paschimottanasana', 'janu-sirsasana', 'marichyasana', 'supta-padangusthasana',
]);

// Abweichungen vom Standard (5 Atemzüge, 1 Durchgang bzw. 2 bei Seiten-Posen).
// Sonnengrüße: Atemzüge pro Runde = Vinyasas + 5 Atemzüge im herabschauenden Hund.
const SEQ_DEFAULTS = {
  'samasthiti': { breaths: 3 },
  'surya-a': { breaths: 10, reps: 5 },
  'surya-b': { breaths: 14, reps: 3 },
  'urdhva-hastasana': { breaths: 1 },
  'uttanasana': { breaths: 1 },
  'ardha-uttanasana': { breaths: 1 },
  'chaturanga': { breaths: 1 },
  'urdhva-mukha-svanasana': { breaths: 1 },
  'prasarita-padottanasana': { reps: 4 }, // A–D
  'janu-sirsasana': { reps: 6 },          // A–C, je beide Seiten
  'marichyasana': { reps: 8 },            // A–D, je beide Seiten
  'navasana': { reps: 5 },
  'urdhva-dhanurasana': { reps: 3 },
  'salamba-sarvangasana': { breaths: 25 },
  'halasana': { breaths: 8 },
  'karnapidasana': { breaths: 8 },
  'urdhva-padmasana': { breaths: 8 },
  'pindasana': { breaths: 8 },
  'matsyasana': { breaths: 8 },
  'uttana-padasana': { breaths: 8 },
  'sirsasana': { breaths: 25 },
  'yoga-mudra': { breaths: 10 },
  'padmasana': { breaths: 10 },
  'uth-pluthih': { breaths: 10 },
  'savasana': { breaths: 60 },
};

function seqIdsOf(category) { return POSES.filter(p => p.category === category).map(p => p.id); }

// Einträge: Pose-ID oder [Pose-ID, { breaths, reps }]
const SEQ_TEMPLATES = [
  { id: 'sun', name: 'Sonnengrüße', items: () => ['samasthiti', 'surya-a', 'surya-b', ['savasana', { breaths: 30 }]] },
  { id: 'short', name: 'Kurze Praxis', items: () => [
    'samasthiti', ['surya-a', { reps: 3 }], ['surya-b', { reps: 2 }],
    'padangusthasana', 'utthita-trikonasana', 'utthita-parsvakonasana', ['prasarita-padottanasana', { reps: 1 }], 'parsvottanasana',
    'dandasana', 'paschimottanasana', 'purvottanasana', ['janu-sirsasana', { reps: 2 }], ['marichyasana', { reps: 2 }], ['navasana', { reps: 3 }],
    'setu-bandhasana', ['salamba-sarvangasana', { breaths: 15 }], 'halasana', 'matsyasana', 'padmasana', 'savasana',
  ] },
  { id: 'half', name: 'Halbe Primary Series', items: () => {
    const seated = seqIdsOf('seated');
    return ['samasthiti', 'surya-a', 'surya-b', ...seqIdsOf('standing'),
      ...seated.slice(0, seated.indexOf('navasana') + 1), 'urdhva-dhanurasana', ...seqIdsOf('finishing')];
  } },
  { id: 'full', name: 'Volle Primary Series', items: () =>
    ['samasthiti', 'surya-a', 'surya-b', ...seqIdsOf('standing'), ...seqIdsOf('seated'), ...seqIdsOf('backbend'), ...seqIdsOf('finishing')] },
];

// ---------------------------------------------------------------- Daten
function seqEsc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function seqUid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function seqClamp(value, max, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : fallback;
}
function seqPose(id) { return POSES.find(p => p.id === id); }

function seqNewItem(poseId, overrides = {}) {
  return { uid: seqUid(), poseId, breaths: 5, reps: SEQ_SIDED.has(poseId) ? 2 : 1, ...SEQ_DEFAULTS[poseId], ...overrides };
}
function seqNew(name, items = []) {
  return { id: seqUid(), name, breathSec: 5, transitionSec: 5, items };
}

// Gespeicherte Daten prüfen, damit unbekannte Posen oder kaputte Werte die App nicht blockieren
function seqLoad() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SEQ_STORAGE_KEY)); } catch (e) {}
  const list = (raw && Array.isArray(raw.list) ? raw.list : []).filter(s => s && Array.isArray(s.items)).map(s => ({
    id: String(s.id || seqUid()),
    name: String(s.name || ''),
    breathSec: SEQ_BREATH_OPTIONS.includes(s.breathSec) ? s.breathSec : 5,
    transitionSec: SEQ_TRANSITION_OPTIONS.includes(s.transitionSec) ? s.transitionSec : 5,
    items: s.items.filter(i => i && seqPose(i.poseId)).map(i => ({
      uid: seqUid(), poseId: i.poseId,
      breaths: seqClamp(i.breaths, SEQ_LIMITS.breaths, 5),
      reps: seqClamp(i.reps, SEQ_LIMITS.reps, 1),
    })),
  }));
  if (!list.length) list.push(seqNew('Meine Sequenz'));
  const currentId = list.some(s => s.id === (raw && raw.currentId)) ? raw.currentId : list[0].id;
  return { list, currentId };
}
let seqStore = seqLoad();
let seqLibrary = { filter: 'all', query: '' };

function seqSave() {
  let ok = true;
  try { localStorage.setItem(SEQ_STORAGE_KEY, JSON.stringify(seqStore)); } catch (e) { ok = false; }
  const warn = document.getElementById('seq-save-warning');
  if (warn) warn.hidden = ok;
}
function seqCurrent() { return seqStore.list.find(s => s.id === seqStore.currentId); }
function seqAddAndSelect(seq) {
  seqStore.list.push(seq);
  seqStore.currentId = seq.id;
  seqSave();
  renderSequence();
}

function seqItemSeconds(seq, item) { return item.reps * (item.breaths * seq.breathSec + seq.transitionSec); }
function seqTotalSeconds(seq) { return seq.items.reduce((sum, i) => sum + seqItemSeconds(seq, i), 0); }
function seqFormatTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function seqThumb(pose) { return `<svg viewBox="0 0 100 100" aria-hidden="true">${renderShape(pose.shape)}</svg>`; }

// ---------------------------------------------------------------- Builder
function renderSequence() {
  const seq = seqCurrent();
  root.innerHTML = `
    <div class="seq-layout">
      <section class="seq-panel" aria-label="Posen hinzufügen">
        <h3>Posen hinzufügen</h3>
        <input type="search" id="seq-search" placeholder="Sanskrit, Deutsch, Englisch …" aria-label="Posen suchen" value="${seqEsc(seqLibrary.query)}">
        <div class="filter-chips" id="seq-chips">
          ${CATEGORIES.map(c => `<button class="chip ${seqLibrary.filter === c.id ? 'active' : ''}" data-cat="${c.id}">${c.label}</button>`).join('')}
        </div>
        <div class="seq-library" id="seq-library"></div>
      </section>

      <section class="seq-panel" aria-label="Sequenz">
        <div class="seq-toolbar">
          <select id="seq-select" aria-label="Gespeicherte Sequenz wählen">
            ${seqStore.list.map(s => `<option value="${seqEsc(s.id)}" ${s.id === seq.id ? 'selected' : ''}>${seqEsc(s.name || 'Ohne Namen')}</option>`).join('')}
          </select>
          <select id="seq-new" aria-label="Neue Sequenz anlegen">
            <option value="">＋ Neu …</option>
            <option value="empty">Leere Sequenz</option>
            <optgroup label="Aus Vorlage">
              ${SEQ_TEMPLATES.map(t => `<option value="${t.id}">${t.name}</option>`).join('')}
            </optgroup>
          </select>
          <button class="secondary-btn" id="seq-copy">Duplizieren</button>
          <button class="secondary-btn" id="seq-delete">Löschen</button>
        </div>
        <input type="text" id="seq-name" class="seq-name" maxlength="80" aria-label="Name der Sequenz" placeholder="Name der Sequenz" value="${seqEsc(seq.name)}">
        <div class="seq-settings">
          <label>Sekunden pro Atemzug
            <select id="seq-breath">${SEQ_BREATH_OPTIONS.map(n => `<option ${n === seq.breathSec ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </label>
          <label>Sekunden für Übergänge
            <select id="seq-transition">${SEQ_TRANSITION_OPTIONS.map(n => `<option ${n === seq.transitionSec ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </label>
        </div>
        <div class="seq-start-row">
          <span id="seq-total" aria-live="polite"></span>
          <button class="primary-btn" id="seq-play">▶ Üben</button>
        </div>
        <p class="seq-warning" id="seq-save-warning" hidden>Speichern nicht möglich: Der Browser blockiert den lokalen Speicher. Die Sequenz geht beim Schließen verloren.</p>
        <ol class="seq-items" id="seq-items"></ol>
      </section>
    </div>
  `;

  const byId = id => document.getElementById(id);
  byId('seq-search').oninput = e => { seqLibrary.query = e.target.value; renderSeqLibrary(); };
  byId('seq-chips').onclick = e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    seqLibrary.filter = chip.dataset.cat;
    byId('seq-chips').querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === chip));
    renderSeqLibrary();
  };
  byId('seq-library').onclick = e => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    seq.items.push(seqNewItem(btn.dataset.add));
    seqSave();
    renderSeqItems();
    const last = byId('seq-items').lastElementChild;
    last.classList.add('just-added');
    // Rückmeldung direkt am Knopf: auf dem Handy liegt die Liste außerhalb des Sichtfelds
    const plus = btn.querySelector('.seq-plus');
    plus.textContent = '✓';
    setTimeout(() => { plus.textContent = '＋'; }, 800);
  };

  byId('seq-select').onchange = e => { seqStore.currentId = e.target.value; seqSave(); renderSequence(); };
  byId('seq-new').onchange = e => {
    const tpl = SEQ_TEMPLATES.find(t => t.id === e.target.value);
    if (tpl) seqAddAndSelect(seqNew(tpl.name, tpl.items().map(i => Array.isArray(i) ? seqNewItem(i[0], i[1]) : seqNewItem(i))));
    else if (e.target.value === 'empty') seqAddAndSelect(seqNew('Neue Sequenz'));
  };
  byId('seq-copy').onclick = () => seqAddAndSelect({
    ...seq, id: seqUid(), name: `${seq.name || 'Ohne Namen'} (Kopie)`.slice(0, 80), items: seq.items.map(i => ({ ...i, uid: seqUid() })),
  });
  byId('seq-delete').onclick = () => {
    if (!confirm(`Sequenz „${seq.name || 'Ohne Namen'}“ wirklich löschen?`)) return;
    seqStore.list = seqStore.list.filter(s => s.id !== seq.id);
    if (!seqStore.list.length) seqStore.list.push(seqNew('Meine Sequenz'));
    seqStore.currentId = seqStore.list[0].id;
    seqSave();
    renderSequence();
  };
  byId('seq-name').oninput = e => {
    seq.name = e.target.value;
    byId('seq-select').selectedOptions[0].textContent = seq.name || 'Ohne Namen';
    seqSave();
  };
  byId('seq-breath').onchange = e => { seq.breathSec = Number(e.target.value); seqSave(); updateSeqTimes(); };
  byId('seq-transition').onchange = e => { seq.transitionSec = Number(e.target.value); seqSave(); updateSeqTimes(); };
  byId('seq-play').onclick = () => startSeqPlayer(seq);
  bindSeqItems(seq);

  renderSeqLibrary();
  renderSeqItems();
}

// Akzente ignorieren, damit die Suche auch ohne Umlaute trifft
function seqNormalize(s) { return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss'); }

function renderSeqLibrary() {
  const q = seqNormalize(seqLibrary.query.trim());
  const list = POSES.filter(p => (seqLibrary.filter === 'all' || p.category === seqLibrary.filter)
    && (!q || seqNormalize(`${p.sanskrit} ${p.german} ${p.english}`).includes(q)));
  document.getElementById('seq-library').innerHTML = list.length
    ? list.map(p => `
      <button class="seq-lib-item" data-add="${p.id}" aria-label="${p.sanskrit} hinzufügen">
        <span class="seq-thumb">${seqThumb(p)}</span>
        <span class="seq-label"><strong>${p.sanskrit}</strong><small>${p.german}</small></span>
        <span class="seq-plus" aria-hidden="true">＋</span>
      </button>`).join('')
    : '<p class="seq-empty">Keine Pose gefunden.</p>';
}

function renderSeqItems() {
  const seq = seqCurrent();
  const last = seq.items.length - 1;
  document.getElementById('seq-items').innerHTML = seq.items.length
    ? seq.items.map((item, i) => {
      const p = seqPose(item.poseId);
      return `
      <li class="seq-item" data-uid="${item.uid}">
        <span class="seq-handle" title="Ziehen zum Verschieben" aria-hidden="true">⠿</span>
        <span class="seq-thumb">${seqThumb(p)}</span>
        <span class="seq-label"><strong>${p.sanskrit}</strong><small>${p.german}</small></span>
        <span class="seq-controls">
          <label><input type="number" inputmode="numeric" min="1" max="${SEQ_LIMITS.breaths}" data-field="breaths" value="${item.breaths}" aria-label="Atemzüge für ${p.sanskrit}"> Atemzüge</label>
          <label>× <input type="number" inputmode="numeric" min="1" max="${SEQ_LIMITS.reps}" data-field="reps" value="${item.reps}" aria-label="Durchgänge für ${p.sanskrit}"></label>
          <span class="seq-item-time"></span>
          <span class="seq-item-actions">
            <button data-act="up" aria-label="${p.sanskrit} nach oben" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button data-act="down" aria-label="${p.sanskrit} nach unten" ${i === last ? 'disabled' : ''}>↓</button>
            <button data-act="remove" aria-label="${p.sanskrit} entfernen">✕</button>
          </span>
        </span>
      </li>`;
    }).join('')
    : '<li class="seq-empty">Noch leer. Tippe auf eine Pose, um sie hinzuzufügen, oder starte über „＋ Neu …“ mit einer Vorlage.</li>';
  updateSeqTimes();
}

function updateSeqTimes() {
  const seq = seqCurrent();
  const n = seq.items.length;
  document.getElementById('seq-total').textContent = `${n} ${n === 1 ? 'Pose' : 'Posen'} · ca. ${seqFormatTime(seqTotalSeconds(seq))}`;
  document.getElementById('seq-play').disabled = n === 0;
  document.querySelectorAll('#seq-items .seq-item').forEach((li, i) => {
    li.querySelector('.seq-item-time').textContent = seqFormatTime(seqItemSeconds(seq, seq.items[i]));
  });
}

function bindSeqItems(seq) {
  const listEl = document.getElementById('seq-items');
  const indexOf = el => seq.items.findIndex(i => i.uid === el.closest('.seq-item').dataset.uid);

  listEl.onclick = e => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const from = indexOf(btn);
    const [item] = seq.items.splice(from, 1);
    if (act !== 'remove') seq.items.splice(from + (act === 'up' ? -1 : 1), 0, item);
    seqSave();
    renderSeqItems();
    // Fokus behalten, damit sich eine Pose per Tastatur mehrfach verschieben lässt
    const li = act === 'remove' ? listEl.children[Math.min(from, seq.items.length - 1)] : listEl.querySelector(`[data-uid="${item.uid}"]`);
    const next = li && (li.querySelector(`[data-act="${act}"]:not(:disabled)`) || li.querySelector('[data-act]:not(:disabled)'));
    if (next) next.focus();
  };

  listEl.onchange = e => {
    const field = e.target.dataset.field;
    if (!field) return;
    const item = seq.items[indexOf(e.target)];
    item[field] = seqClamp(e.target.value, SEQ_LIMITS[field], item[field]);
    e.target.value = item[field];
    seqSave();
    updateSeqTimes();
  };

  // Drag & Drop per Pointer-Events (Maus und Touch). Listener am Listen-Element,
  // weil das Verschieben des Griffs im DOM seine Pointer-Capture beenden würde.
  let drag = null;
  let lastY = 0;
  function place() {
    const others = [...listEl.querySelectorAll('.seq-item:not(.dragging)')];
    const before = others.find(li => { const r = li.getBoundingClientRect(); return lastY < r.top + r.height / 2; }) || null;
    if (drag.nextElementSibling !== before) listEl.insertBefore(drag, before);
  }
  function autoScroll() {
    if (!drag || !drag.isConnected) return;
    const edge = 60;
    const top = document.querySelector('.topbar').getBoundingClientRect().bottom + edge;
    const dy = lastY < top ? -10 : lastY > window.innerHeight - edge ? 10 : 0;
    if (dy) { window.scrollBy(0, dy); place(); }
    requestAnimationFrame(autoScroll);
  }
  listEl.onpointerdown = e => {
    if (!e.target.closest('.seq-handle') || e.button !== 0) return;
    e.preventDefault();
    drag = e.target.closest('.seq-item');
    drag.classList.add('dragging');
    lastY = e.clientY;
    listEl.setPointerCapture(e.pointerId);
    requestAnimationFrame(autoScroll);
  };
  listEl.onpointermove = e => { if (drag) { lastY = e.clientY; place(); } };
  listEl.onpointerup = listEl.onpointercancel = () => {
    if (!drag) return;
    drag = null;
    const order = [...listEl.querySelectorAll('.seq-item')].map(li => li.dataset.uid);
    seq.items.sort((a, b) => order.indexOf(a.uid) - order.indexOf(b.uid));
    seqSave();
    renderSeqItems();
  };
}

// ---------------------------------------------------------------- Üben (Player)
let seqPlayer = null;
let seqVoice = true;

function startSeqPlayer(seq) {
  if (!seq.items.length) return;
  const steps = seq.items.flatMap(item =>
    Array.from({ length: item.reps }, (_, rep) => ({ pose: seqPose(item.poseId), breaths: item.breaths, reps: item.reps, rep })));
  seqPlayer = { seq, steps, index: 0, phase: 'transition', elapsed: 0, paused: false, last: performance.now(), wakeLock: null };
  seqPlayer.timer = setInterval(tickSeqPlayer, 100);
  requestSeqWakeLock();
  enterSeqStep(0);
}

function stopSeqPlayer() {
  if (!seqPlayer) return;
  clearInterval(seqPlayer.timer);
  if (seqPlayer.wakeLock) seqPlayer.wakeLock.release().catch(() => {});
  seqPlayer = null;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

// Bildschirm während der Praxis anlassen (falls vom Browser unterstützt)
async function requestSeqWakeLock() {
  const player = seqPlayer;
  if (!player || !('wakeLock' in navigator)) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (seqPlayer === player) player.wakeLock = lock; else lock.release();
  } catch (e) {}
}

function enterSeqStep(index) {
  const pl = seqPlayer;
  if (index >= pl.steps.length) { finishSeqPlayer(); return; }
  pl.index = Math.max(0, index);
  pl.elapsed = 0;
  pl.phase = pl.seq.transitionSec ? 'transition' : 'hold';
  const step = pl.steps[pl.index];
  if (seqVoice && step.rep === 0) speak(step.pose.sanskrit);
  renderSeqPlayer();
}

function seqSideLabel(step) {
  const parts = [];
  if (step.reps > 1) parts.push(`Durchgang ${step.rep + 1} / ${step.reps}`);
  if (SEQ_SIDED.has(step.pose.id) && step.reps > 1) parts.push(`${step.rep % 2 + 1}. Seite`);
  return parts.join(' · ');
}

function renderSeqPlayer() {
  const pl = seqPlayer;
  const step = pl.steps[pl.index];
  const next = pl.steps[pl.index + 1];
  const v = poseVisualParts(step.pose);
  root.innerHTML = `
    <div class="seq-player">
      <div class="quiz-progress"><span>${pl.index + 1} / ${pl.steps.length}</span><span id="sp-left"></span></div>
      <div class="bar-track"><div class="bar-fill" id="sp-bar"></div></div>
      <div class="figure-col">
        <div class="pose-figure ${v.hasPhoto ? 'has-photo' : ''}">${v.figure}</div>
        ${v.credit}
      </div>
      <h2>${step.pose.sanskrit}</h2>
      <div class="card-pron">${step.pose.pronunciation}</div>
      <div>${step.pose.german}</div>
      <div class="sp-side">${seqSideLabel(step)}</div>
      <div class="sp-breath"><div class="sp-circle" id="sp-circle"></div><div class="sp-count" id="sp-count"></div></div>
      <div class="sp-cue" id="sp-cue"></div>
      <div class="sp-buttons">
        <button class="secondary-btn" id="sp-prev" aria-label="Vorherige Pose" ${pl.index === 0 ? 'disabled' : ''}>⏮</button>
        <button class="primary-btn" id="sp-pause"></button>
        <button class="secondary-btn" id="sp-next" aria-label="Nächste Pose">⏭</button>
      </div>
      <div class="sp-next">${next ? `Danach: ${next.pose === step.pose ? seqSideLabel(next) : next.pose.sanskrit}` : 'Letzte Pose'}</div>
      <div class="sp-buttons">
        <button class="secondary-btn" id="sp-voice" aria-pressed="${seqVoice}">${seqVoice ? '🔊 Ansage an' : '🔇 Ansage aus'}</button>
        <button class="secondary-btn" id="sp-stop">Beenden</button>
      </div>
    </div>
  `;
  document.getElementById('sp-prev').onclick = () => enterSeqStep(pl.index - 1);
  document.getElementById('sp-next').onclick = () => enterSeqStep(pl.index + 1);
  document.getElementById('sp-pause').onclick = () => setSeqPaused(!pl.paused);
  document.getElementById('sp-stop').onclick = () => { stopSeqPlayer(); renderSequence(); };
  document.getElementById('sp-voice').onclick = e => {
    seqVoice = !seqVoice;
    if (!seqVoice && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    e.target.textContent = seqVoice ? '🔊 Ansage an' : '🔇 Ansage aus';
    e.target.setAttribute('aria-pressed', seqVoice);
  };
  updateSeqPlayer();
}

function setSeqPaused(paused) {
  if (!seqPlayer) return;
  seqPlayer.paused = paused;
  seqPlayer.last = performance.now();
  updateSeqPlayer();
}

function tickSeqPlayer() {
  const pl = seqPlayer;
  const now = performance.now();
  const dt = (now - pl.last) / 1000;
  pl.last = now;
  if (pl.paused) return;
  pl.elapsed += dt;
  if (pl.phase === 'transition' && pl.elapsed >= pl.seq.transitionSec) {
    pl.phase = 'hold';
    pl.elapsed -= pl.seq.transitionSec;
  }
  if (pl.phase === 'hold' && pl.elapsed >= pl.steps[pl.index].breaths * pl.seq.breathSec) {
    enterSeqStep(pl.index + 1);
    return;
  }
  updateSeqPlayer();
}

function updateSeqPlayer() {
  const pl = seqPlayer;
  const { breathSec, transitionSec } = pl.seq;
  const step = pl.steps[pl.index];
  const duration = s => transitionSec + s.breaths * breathSec;
  const done = pl.steps.slice(0, pl.index).reduce((sum, s) => sum + duration(s), 0)
    + (pl.phase === 'hold' ? transitionSec : 0) + pl.elapsed;
  const total = pl.steps.reduce((sum, s) => sum + duration(s), 0);
  const el = id => document.getElementById(id);

  el('sp-left').textContent = `noch ${seqFormatTime(total - done)}`;
  el('sp-bar').style.width = `${(done / total) * 100}%`;
  el('sp-pause').textContent = pl.paused ? '▶ Weiter' : '⏸ Pause';

  let scale = 0.55;
  if (pl.phase === 'transition') {
    el('sp-count').textContent = Math.ceil(transitionSec - pl.elapsed);
    el('sp-cue').textContent = 'In die Haltung kommen';
  } else {
    const t = (pl.elapsed % breathSec) / breathSec;
    scale = 0.55 + 0.45 * (1 - Math.cos(t * 2 * Math.PI)) / 2;
    el('sp-count').textContent = `${Math.min(step.breaths, Math.floor(pl.elapsed / breathSec) + 1)} / ${step.breaths}`;
    el('sp-cue').textContent = t < 0.5 ? 'Einatmen' : 'Ausatmen';
  }
  el('sp-circle').style.transform = `scale(${scale})`;
}

function finishSeqPlayer() {
  const { seq } = seqPlayer;
  stopSeqPlayer();
  root.innerHTML = `
    <div class="results-card">
      <div class="score">🙏</div>
      <h2>Namaste!</h2>
      <div class="score-sub">„${seqEsc(seq.name || 'Ohne Namen')}“ abgeschlossen</div>
      <div class="results-actions">
        <button class="secondary-btn" id="sp-back">Zur Sequenz</button>
        <button class="primary-btn" id="sp-again">Nochmal üben</button>
      </div>
    </div>
  `;
  document.getElementById('sp-back').onclick = renderSequence;
  document.getElementById('sp-again').onclick = () => startSeqPlayer(seq);
}

// Im Hintergrund drosseln Browser die Timer: pausieren statt aus dem Takt zu geraten
document.addEventListener('visibilitychange', () => {
  if (!seqPlayer) return;
  if (document.hidden) setSeqPaused(true);
  else requestSeqWakeLock(); // wird beim Ausblenden vom System freigegeben
});

document.addEventListener('keydown', e => {
  if (!seqPlayer || e.repeat) return;
  if (e.key === 'ArrowRight') enterSeqStep(seqPlayer.index + 1);
  else if (e.key === 'ArrowLeft') enterSeqStep(seqPlayer.index - 1);
  else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); setSeqPaused(!seqPlayer.paused); }
});
