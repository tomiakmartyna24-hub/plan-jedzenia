const PIN_HASH = 'b971f3f5'; // FNV-1a of "pj-pin-v1::<PIN>"
const USER_HEIGHT_CM = 163;

const STORAGE_KEYS = {
  unlocked: 'pj_unlocked_v1',
  colorScheme: 'pj_color_scheme',
  eaten: 'pj_eaten_v1',
  shopChecked: 'pj_shop_checked_v1',
  shopCustom: 'pj_shop_custom_v1',
  hideChecked: 'pj_hide_checked_v1',
  water: 'pj_water_v1',
  cardio: 'pj_cardio_v1',
  watchSteps: 'pj_watch_steps_v1',
  treadmill: 'pj_treadmill_v1',
  workouts: 'pj_workouts_v1',
  workoutHistory: 'pj_workout_history_v1',
  planVersion: 'pj_plan_version_v1'
};

const DEFAULT_WORKOUTS = [
  {
    id: 'tr-a',
    name: 'Trening A (Dół)',
    exercises: [
      { id: 'ex-1', name: 'Hip Thrust', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-2', name: 'RDL (Martwy ciąg rumuński)', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-3', name: 'Przysiad bułgarski', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] }
    ]
  },
  {
    id: 'tr-b',
    name: 'Trening B (Góra)',
    exercises: [
      { id: 'ex-4', name: 'Ściąganie drążka górnego', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-5', name: 'Wyciskanie hantli na skosie', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-6', name: 'Wznosy bokiem hantli', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] }
    ]
  }
];

let planData = null;
let activeDayId = null;
let activeTripId = 'all';
let activeWorkoutId = null;
let enteredPin = '';

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function escapeHTML(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatNum(n) {
  return Math.round(n).toLocaleString('pl-PL');
}

/* ---------- DARK MODE TOGGLE (Modern Web Guidance pattern) ---------- */
function getEffectiveTheme() {
  const stored = localStorage.getItem(STORAGE_KEYS.colorScheme);
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncThemeColorMeta() {
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = getEffectiveTheme() === 'dark' ? '#111614' : '#2D6A4F';
  }
}

function toggleColorScheme() {
  const current = getEffectiveTheme();
  const target = current === 'dark' ? 'light' : 'dark';
  const systemScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const metaScheme = document.querySelector('meta[name="color-scheme"]');

  if (target === systemScheme) {
    localStorage.removeItem(STORAGE_KEYS.colorScheme);
    if (metaScheme) metaScheme.content = 'light dark';
  } else {
    localStorage.setItem(STORAGE_KEYS.colorScheme, target);
    if (metaScheme) metaScheme.content = target;
  }
  syncThemeColorMeta();
}

document.getElementById('theme-toggle-btn').addEventListener('click', toggleColorScheme);
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncThemeColorMeta);
syncThemeColorMeta();

/* ---------- PIN GATE ---------- */
function initPinGate() {
  const pinScreen = document.getElementById('pin-screen');
  const appShell = document.getElementById('app-shell');

  if (localStorage.getItem(STORAGE_KEYS.unlocked) === PIN_HASH) {
    pinScreen.hidden = true;
    appShell.hidden = false;
    loadPlan();
    return;
  }

  pinScreen.hidden = false;
  appShell.hidden = true;
  renderPinDots();
}

function renderPinDots() {
  const dots = document.querySelectorAll('#pin-dots span');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('filled', idx < enteredPin.length);
  });
}

function handlePinInput(digit) {
  const errorEl = document.getElementById('pin-error');
  errorEl.textContent = '';

  if (enteredPin.length >= 4) return;
  enteredPin += digit;
  renderPinDots();

  if (enteredPin.length === 4) {
    if (fnv1a(`pj-pin-v1::${enteredPin}`) === PIN_HASH) {
      localStorage.setItem(STORAGE_KEYS.unlocked, PIN_HASH);
      enteredPin = '';
      document.getElementById('pin-screen').hidden = true;
      document.getElementById('app-shell').hidden = false;
      window.scrollTo({ top: 0, behavior: 'instant' });
      loadPlan();
    } else {
      errorEl.textContent = 'Nieprawidłowy PIN, spróbuj ponownie';
      setTimeout(() => {
        enteredPin = '';
        renderPinDots();
      }, 320);
    }
  }
}

document.querySelector('.pin-pad').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.digit !== undefined) {
    handlePinInput(btn.dataset.digit);
  } else if (btn.dataset.action === 'clear') {
    enteredPin = '';
    document.getElementById('pin-error').textContent = '';
    renderPinDots();
  } else if (btn.dataset.action === 'back') {
    enteredPin = enteredPin.slice(0, -1);
    renderPinDots();
  }
});

/* ---------- LOAD PLAN ---------- */
async function loadPlan(forceFresh = false) {
  try {
    const url = forceFresh ? `./plan.json?t=${Date.now()}` : './plan.json';
    const res = await fetch(url);
    planData = await res.json();

    const prevVer = localStorage.getItem(STORAGE_KEYS.planVersion);
    if (prevVer && prevVer !== planData.version) {
      // Only reset checkboxes when a new week is published (not minor -v2 bump of same week)
      if (!prevVer.startsWith(planData.version.slice(0, 10))) {
        localStorage.removeItem(STORAGE_KEYS.eaten);
        localStorage.removeItem(STORAGE_KEYS.shopChecked);
      }
    }
    localStorage.setItem(STORAGE_KEYS.planVersion, planData.version);

    document.getElementById('plan-title').textContent = planData.title || 'Plan Jedzenia';
    document.getElementById('plan-subtitle').textContent = planData.subtitle || '';

    const dayNames = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
    const todayName = dayNames[new Date().getDay()];
    const matched = planData.days.find((d) => d.name.toLowerCase() === todayName.toLowerCase());
    if (!activeDayId || (activeDayId !== 'favorites' && !planData.days.some((d) => d.id === activeDayId))) {
      activeDayId = matched ? matched.id : planData.days[0].id;
    }

    if (planData.shoppingTrips && planData.shoppingTrips.length > 0 && activeTripId === 'all') {
      activeTripId = planData.shoppingTrips[0].id;
    }

    renderMealsTab();
    renderShoppingTab();
    renderWorkoutTab();
    renderTrackerTab();
  } catch (err) {
    document.getElementById('plan-subtitle').textContent = 'Błąd ładowania planu — sprawdź połączenie';
    console.error(err);
  }
}

/* ---------- TAB 1: MEALS + FAVORITE RECIPES ---------- */
function renderMealsTab() {
  if (!planData) return;
  const pillsEl = document.getElementById('day-pills');
  const dayButtons = planData.days.map(
    (d) => `<button type="button" class="pill-btn ${d.id === activeDayId ? 'active' : ''}" role="tab" aria-selected="${d.id === activeDayId}" data-day="${escapeHTML(d.id)}">${escapeHTML(d.name)}</button>`
  );
  if (planData.favoriteRecipes && planData.favoriteRecipes.length) {
    dayButtons.push(
      `<button type="button" class="pill-btn ${activeDayId === 'favorites' ? 'active' : ''}" role="tab" aria-selected="${activeDayId === 'favorites'}" data-day="favorites">❤️ Ulubione</button>`
    );
  }
  pillsEl.innerHTML = dayButtons.join('');

  const summaryEl = document.getElementById('day-summary');
  const listEl = document.getElementById('meals-list');

  if (activeDayId === 'favorites') {
    summaryEl.innerHTML = `
      <div class="summary-top" style="margin-bottom:0">
        <span class="summary-day-note">Twoja baza sprawdzonych przepisów (${planData.favoriteRecipes.length} dań)</span>
        <span class="summary-kcal">❤️ Ulubione</span>
      </div>
    `;
    listEl.innerHTML = planData.favoriteRecipes
      .map((m) => renderRecipeCard(m, false, false))
      .join('');
    return;
  }

  const day = planData.days.find((d) => d.id === activeDayId) || planData.days[0];
  const eatenMap = loadJSON(STORAGE_KEYS.eaten, {});

  let eatenKcal = 0;
  let eatenCount = 0;
  day.meals.forEach((m) => {
    if (eatenMap[m.id]) {
      eatenKcal += m.macros.kcal;
      eatenCount += 1;
    }
  });

  const pct = day.totals.kcal > 0 ? Math.min(100, Math.round((eatenKcal / day.totals.kcal) * 100)) : 0;

  summaryEl.innerHTML = `
    <div class="summary-top">
      <span class="summary-day-note">${escapeHTML(day.mode)}</span>
      <span class="summary-kcal">${day.totals.kcal} kcal</span>
    </div>
    <div class="macro-grid">
      <div class="macro-box">
        <span class="macro-label">Białko</span>
        <span class="macro-val">${day.totals.b} g</span>
      </div>
      <div class="macro-box">
        <span class="macro-label">Tłuszcze</span>
        <span class="macro-val">${day.totals.t} g</span>
      </div>
      <div class="macro-box">
        <span class="macro-label">Węgle</span>
        <span class="macro-val">${day.totals.w} g</span>
      </div>
    </div>
    <div class="eaten-bar-wrap">
      <div class="eaten-bar-label">
        <span>Zjedzone: ${eatenCount} / ${day.meals.length} posiłków</span>
        <span>${eatenKcal} / ${day.totals.kcal} kcal</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
    </div>
  `;

  listEl.innerHTML = day.meals
    .map((m) => renderRecipeCard(m, true, Boolean(eatenMap[m.id])))
    .join('');
}

function renderRecipeCard(m, showCheck, isEaten) {
  const badges = (m.badges || [])
    .map((b) => `<span class="badge ${escapeHTML(b.type || '')}">${escapeHTML(b.label)}</span>`)
    .join('');
  const ingredients = m.ingredients.map((ing) => `<li>${escapeHTML(ing)}</li>`).join('');
  const steps = m.steps && m.steps.length
    ? `<ol class="recipe-steps">${m.steps.map((s) => `<li>${escapeHTML(s)}</li>`).join('')}</ol>`
    : '';
  const tip = m.tip ? `<p class="recipe-tip">💡 ${escapeHTML(m.tip)}</p>` : '';
  const detailsHtml = steps || tip
    ? `<details><summary>Przygotowanie</summary>${steps}${tip}</details>`
    : '';

  const checkHtml = showCheck
    ? `<label class="meal-check-label" aria-label="Oznacz jako zjedzone: ${escapeHTML(m.title)}">
         <input type="checkbox" data-meal-id="${escapeHTML(m.id)}" ${isEaten ? 'checked' : ''} />
       </label>`
    : '';

  return `
    <article class="meal-card ${isEaten ? 'eaten' : ''}">
      <div class="meal-header">
        ${checkHtml}
        <div class="meal-meta">
          <div class="meal-badges">${badges}</div>
          <h2 class="meal-title">${escapeHTML(m.title)}</h2>
          <div class="meal-macros">${m.macros.kcal} kcal · ${m.macros.b}g B · ${m.macros.t}g T · ${m.macros.w}g W</div>
        </div>
      </div>
      <ul class="meal-ingredients">${ingredients}</ul>
      ${detailsHtml}
    </article>
  `;
}

document.getElementById('day-pills').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-day]');
  if (!btn) return;
  activeDayId = btn.dataset.day;
  renderMealsTab();
});

document.getElementById('meals-list').addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-meal-id]');
  if (!cb) return;
  const eatenMap = loadJSON(STORAGE_KEYS.eaten, {});
  eatenMap[cb.dataset.mealId] = cb.checked;
  saveJSON(STORAGE_KEYS.eaten, eatenMap);
  renderMealsTab();
});

/* ---------- TAB 2: SHOPPING ---------- */
function renderShoppingTab() {
  if (!planData) return;

  const trips = [
    ...(planData.shoppingTrips || []),
    { id: 'all', label: 'Wszystko' }
  ];

  const tripPills = document.getElementById('trip-pills');
  tripPills.innerHTML = trips
    .map(
      (t) => `<button type="button" class="pill-btn ${t.id === activeTripId ? 'active' : ''}" role="tab" aria-selected="${t.id === activeTripId}" data-trip="${escapeHTML(t.id)}">${escapeHTML(t.label)}</button>`
    )
    .join('');

  const fridgeBox = document.getElementById('fridge-box');
  const fridgeList = document.getElementById('fridge-list');
  if (planData.inFridge && planData.inFridge.length) {
    fridgeBox.hidden = false;
    fridgeList.innerHTML = planData.inFridge.map((item) => `<li>${escapeHTML(item)}</li>`).join('');
  } else {
    fridgeBox.hidden = true;
  }

  const checkedMap = loadJSON(STORAGE_KEYS.shopChecked, {});
  const customItems = loadJSON(STORAGE_KEYS.shopCustom, []);
  const hideChecked = loadJSON(STORAGE_KEYS.hideChecked, false);

  const hideBtn = document.getElementById('toggle-hide-checked');
  hideBtn.setAttribute('aria-pressed', String(hideChecked));
  hideBtn.textContent = hideChecked ? 'Pokaż kupione' : 'Ukryj kupione';

  const baseItems = (planData.shoppingItems || []).filter(
    (item) => activeTripId === 'all' || item.trip === activeTripId
  );

  const allVisibleItems = [
    ...baseItems,
    ...customItems.map((c) => ({ ...c, category: 'Dopisane w sklepie', isCustom: true }))
  ];

  const totalCount = allVisibleItems.length;
  const doneCount = allVisibleItems.filter((i) => checkedMap[i.id]).length;
  document.getElementById('shopping-progress').textContent = `${doneCount} / ${totalCount} kupione`;

  const groups = new Map();
  allVisibleItems.forEach((item) => {
    const isChecked = Boolean(checkedMap[item.id]);
    if (hideChecked && isChecked) return;
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push({ ...item, isChecked });
  });

  const groupsEl = document.getElementById('shopping-groups');
  if (groups.size === 0) {
    groupsEl.innerHTML = `<div class="shop-group"><p style="margin:0.4rem 0;color:var(--text-muted);text-align:center;">🎉 Wszystko z tej listy już kupione!</p></div>`;
    return;
  }

  groupsEl.innerHTML = Array.from(groups.entries())
    .map(([cat, items]) => {
      items.sort((a, b) => Number(a.isChecked) - Number(b.isChecked));
      const rows = items
        .map(
          (item) => `
            <div class="shop-item ${item.isChecked ? 'checked' : ''}">
              <label>
                <input type="checkbox" data-shop-id="${escapeHTML(item.id)}" ${item.isChecked ? 'checked' : ''} />
                <span class="shop-item-text">
                  <span class="shop-item-name">${escapeHTML(item.name)}${item.amount ? ` — <strong>${escapeHTML(item.amount)}</strong>` : ''}</span>
                  ${item.note ? `<span class="shop-item-note">${escapeHTML(item.note)}</span>` : ''}
                </span>
              </label>
              ${item.isCustom ? `<button type="button" class="delete-custom-btn" data-del-custom="${escapeHTML(item.id)}" aria-label="Usuń ${escapeHTML(item.name)}">✕</button>` : ''}
            </div>
          `
        )
        .join('');
      return `<section class="shop-group"><h3>${escapeHTML(cat)}</h3>${rows}</section>`;
    })
    .join('');
}

document.getElementById('trip-pills').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-trip]');
  if (!btn) return;
  activeTripId = btn.dataset.trip;
  renderShoppingTab();
});

document.getElementById('shopping-groups').addEventListener('change', (e) => {
  const cb = e.target.closest('input[data-shop-id]');
  if (!cb) return;
  const checkedMap = loadJSON(STORAGE_KEYS.shopChecked, {});
  checkedMap[cb.dataset.shopId] = cb.checked;
  saveJSON(STORAGE_KEYS.shopChecked, checkedMap);
  renderShoppingTab();
});

document.getElementById('shopping-groups').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-del-custom]');
  if (!btn) return;
  const custom = loadJSON(STORAGE_KEYS.shopCustom, []).filter((c) => c.id !== btn.dataset.delCustom);
  saveJSON(STORAGE_KEYS.shopCustom, custom);
  renderShoppingTab();
});

document.getElementById('toggle-hide-checked').addEventListener('click', () => {
  const cur = loadJSON(STORAGE_KEYS.hideChecked, false);
  saveJSON(STORAGE_KEYS.hideChecked, !cur);
  renderShoppingTab();
});

document.getElementById('reset-shopping-btn').addEventListener('click', () => {
  if (!confirm('Odznaczyć wszystkie kupione produkty?')) return;
  localStorage.removeItem(STORAGE_KEYS.shopChecked);
  renderShoppingTab();
});

document.getElementById('custom-item-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('custom-item-input');
  const val = input.value.trim();
  if (!val) return;
  const custom = loadJSON(STORAGE_KEYS.shopCustom, []);
  custom.push({ id: `custom-${Date.now()}`, name: val, amount: '', note: '' });
  saveJSON(STORAGE_KEYS.shopCustom, custom);
  input.value = '';
  renderShoppingTab();
});

/* ---------- TAB 3: WORKOUT LOG ---------- */
function getWorkouts() {
  const saved = loadJSON(STORAGE_KEYS.workouts, null);
  if (saved && Array.isArray(saved) && saved.length > 0) return saved;
  saveJSON(STORAGE_KEYS.workouts, DEFAULT_WORKOUTS);
  return structuredClone(DEFAULT_WORKOUTS);
}

function getLastExerciseSummary(exName) {
  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  const norm = exName.trim().toLowerCase();
  for (const session of history) {
    const found = (session.exercises || []).find((ex) => ex.name.trim().toLowerCase() === norm);
    if (found && found.sets && found.sets.length) {
      const summary = found.sets
        .filter((s) => s.kg || s.reps)
        .map((s) => `${s.kg || '?'}kg×${s.reps || '?'}`)
        .join(', ');
      if (summary) return `${session.date}: ${summary}`;
    }
  }
  return null;
}

function renderWorkoutTab() {
  const workouts = getWorkouts();
  if (!activeWorkoutId || !workouts.some((w) => w.id === activeWorkoutId)) {
    activeWorkoutId = workouts[0].id;
  }

  const pillsEl = document.getElementById('workout-day-pills');
  pillsEl.innerHTML = [
    ...workouts.map(
      (w) => `<button type="button" class="pill-btn ${w.id === activeWorkoutId ? 'active' : ''}" role="tab" aria-selected="${w.id === activeWorkoutId}" data-wday="${escapeHTML(w.id)}">${escapeHTML(w.name)}</button>`
    ),
    `<button type="button" class="pill-btn add-pill" data-wday="__add__">+ Dzień</button>`
  ].join('');

  const cur = workouts.find((w) => w.id === activeWorkoutId) || workouts[0];
  document.getElementById('workout-active-name').textContent = cur.name;

  const exListEl = document.getElementById('workout-exercises');
  if (cur.exercises.length === 0) {
    exListEl.innerHTML = `<div class="exercise-card"><p style="margin:0;color:var(--text-muted);text-align:center;">Dodaj pierwsze ćwiczenie poniżej 👇</p></div>`;
  } else {
    exListEl.innerHTML = cur.exercises
      .map((ex) => {
        const last = getLastExerciseSummary(ex.name);
        const setsHtml = ex.sets
          .map(
            (s, idx) => `
              <div class="set-row ${s.done ? 'done' : ''}">
                <span class="set-num">S${idx + 1}</span>
                <input class="set-input" type="number" inputmode="decimal" step="0.5" min="0" placeholder="kg" value="${escapeHTML(s.kg)}" data-ex="${escapeHTML(ex.id)}" data-set="${idx}" data-field="kg" aria-label="Ciężar kg seria ${idx + 1}" />
                <input class="set-input" type="number" inputmode="numeric" min="0" placeholder="powt." value="${escapeHTML(s.reps)}" data-ex="${escapeHTML(ex.id)}" data-set="${idx}" data-field="reps" aria-label="Powtórzenia seria ${idx + 1}" />
                <button type="button" class="set-done-btn" data-toggle-set="${escapeHTML(ex.id)}:${idx}" aria-label="Oznacz serię ${idx + 1} jako wykonaną">✓</button>
              </div>
            `
          )
          .join('');
        return `
          <article class="exercise-card">
            <div class="exercise-head">
              <h3>${escapeHTML(ex.name)}</h3>
              <button type="button" class="delete-custom-btn" data-del-ex="${escapeHTML(ex.id)}" aria-label="Usuń ćwiczenie ${escapeHTML(ex.name)}">✕</button>
            </div>
            ${last ? `<div class="last-result">⏮️ Ostatnio (${escapeHTML(last)})</div>` : ''}
            <div class="sets-list">${setsHtml}</div>
            <div class="exercise-footer">
              <button type="button" class="chip-btn" data-add-set="${escapeHTML(ex.id)}">+ Seria</button>
              ${ex.sets.length > 1 ? `<button type="button" class="chip-btn subtle" data-rem-set="${escapeHTML(ex.id)}">− Seria</button>` : ''}
            </div>
          </article>
        `;
      })
      .join('');
  }

  // Render history
  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  const histEl = document.getElementById('workout-history-list');
  if (history.length === 0) {
    histEl.innerHTML = `<p style="margin:0;font-size:0.84rem;color:var(--text-muted);">Brak zapisanych treningów. Kliknij „Zapisz dzisiejszy trening” po skończeniu!</p>`;
  } else {
    histEl.innerHTML = history
      .slice(0, 12)
      .map((h) => {
        const lines = (h.exercises || [])
          .map((ex) => {
            const s = ex.sets.filter((x) => x.kg || x.reps).map((x) => `${x.kg || '?'}×${x.reps || '?'}`).join(', ');
            return s ? `<div>${escapeHTML(ex.name)}: <strong>${escapeHTML(s)}</strong></div>` : '';
          })
          .filter(Boolean)
          .join('');
        return `<div class="history-entry"><strong>${escapeHTML(h.date)} · ${escapeHTML(h.name)}</strong>${lines}</div>`;
      })
      .join('');
  }
}

document.getElementById('workout-day-pills').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-wday]');
  if (!btn) return;
  if (btn.dataset.wday === '__add__') {
    const name = prompt('Nazwa nowego dnia treningowego (np. Trening C - Pośladki):');
    if (!name || !name.trim()) return;
    const workouts = getWorkouts();
    const newDay = { id: `tr-${Date.now()}`, name: name.trim(), exercises: [] };
    workouts.push(newDay);
    saveJSON(STORAGE_KEYS.workouts, workouts);
    activeWorkoutId = newDay.id;
    renderWorkoutTab();
    return;
  }
  activeWorkoutId = btn.dataset.wday;
  renderWorkoutTab();
});

document.getElementById('rename-workout-btn').addEventListener('click', () => {
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  if (!cur) return;
  const next = prompt('Nowa nazwa dnia treningowego:', cur.name);
  if (!next || !next.trim()) return;
  cur.name = next.trim();
  saveJSON(STORAGE_KEYS.workouts, workouts);
  renderWorkoutTab();
});

document.getElementById('add-exercise-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('new-exercise-input');
  const name = input.value.trim();
  if (!name) return;
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  if (!cur) return;
  cur.exercises.push({
    id: `ex-${Date.now()}`,
    name,
    sets: [
      { kg: '', reps: '', done: false },
      { kg: '', reps: '', done: false },
      { kg: '', reps: '', done: false }
    ]
  });
  saveJSON(STORAGE_KEYS.workouts, workouts);
  input.value = '';
  renderWorkoutTab();
});

document.getElementById('workout-exercises').addEventListener('input', (e) => {
  const inp = e.target.closest('input[data-ex]');
  if (!inp) return;
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  const ex = cur && cur.exercises.find((x) => x.id === inp.dataset.ex);
  if (!ex) return;
  ex.sets[Number(inp.dataset.set)][inp.dataset.field] = inp.value;
  saveJSON(STORAGE_KEYS.workouts, workouts);
});

document.getElementById('workout-exercises').addEventListener('click', (e) => {
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  if (!cur) return;

  const toggleBtn = e.target.closest('button[data-toggle-set]');
  if (toggleBtn) {
    const [exId, idxStr] = toggleBtn.dataset.toggleSet.split(':');
    const ex = cur.exercises.find((x) => x.id === exId);
    if (ex) {
      const idx = Number(idxStr);
      ex.sets[idx].done = !ex.sets[idx].done;
      saveJSON(STORAGE_KEYS.workouts, workouts);
      renderWorkoutTab();
    }
    return;
  }

  const addSetBtn = e.target.closest('button[data-add-set]');
  if (addSetBtn) {
    const ex = cur.exercises.find((x) => x.id === addSetBtn.dataset.addSet);
    if (ex) {
      const prev = ex.sets[ex.sets.length - 1] || { kg: '', reps: '' };
      ex.sets.push({ kg: prev.kg, reps: prev.reps, done: false });
      saveJSON(STORAGE_KEYS.workouts, workouts);
      renderWorkoutTab();
    }
    return;
  }

  const remSetBtn = e.target.closest('button[data-rem-set]');
  if (remSetBtn) {
    const ex = cur.exercises.find((x) => x.id === remSetBtn.dataset.remSet);
    if (ex && ex.sets.length > 1) {
      ex.sets.pop();
      saveJSON(STORAGE_KEYS.workouts, workouts);
      renderWorkoutTab();
    }
    return;
  }

  const delExBtn = e.target.closest('button[data-del-ex]');
  if (delExBtn) {
    if (!confirm('Usunąć to ćwiczenie z planu?')) return;
    cur.exercises = cur.exercises.filter((x) => x.id !== delExBtn.dataset.delEx);
    saveJSON(STORAGE_KEYS.workouts, workouts);
    renderWorkoutTab();
  }
});

document.getElementById('save-workout-btn').addEventListener('click', () => {
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  if (!cur) return;

  const hasData = cur.exercises.some((ex) => ex.sets.some((s) => s.kg || s.reps));
  const statusEl = document.getElementById('workout-save-status');
  if (!hasData) {
    statusEl.textContent = 'Wpisz najpierw ciężar lub powtórzenia w choć jednym ćwiczeniu.';
    return;
  }

  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  history.unshift({
    id: `hist-${Date.now()}`,
    date: todayKey(),
    name: cur.name,
    exercises: structuredClone(cur.exercises)
  });
  saveJSON(STORAGE_KEYS.workoutHistory, history.slice(0, 60));

  // Uncheck "done" flags so next session starts clean with values ready to edit
  cur.exercises.forEach((ex) => ex.sets.forEach((s) => { s.done = false; }));
  saveJSON(STORAGE_KEYS.workouts, workouts);

  renderWorkoutTab();
  statusEl.textContent = '✓ Trening zapisany! Następnym razem podpowie te wyniki.';
  setTimeout(() => { statusEl.textContent = ''; }, 4000);
});

/* ---------- TAB 4: TRACKER (STEPS + 163CM TREADMILL + WATER + CARDIO) ---------- */
function calcTreadmillSteps(minutes, speedKmh, heightCm = USER_HEIGHT_CM) {
  // Speed-adaptive step length calibrated for 163 cm walking/jogging
  const baseStepM = Math.max(0.42, Math.min(0.78, 0.45 + (speedKmh - 2.0) * 0.065));
  const stepM = baseStepM * (heightCm / 163);
  const distanceM = speedKmh * 1000 * (minutes / 60);
  return Math.round(distanceM / stepM);
}

function renderTrackerTab() {
  if (!planData) return;
  const targets = planData.targets;
  const tKey = todayKey();

  // Steps: watch + treadmill segments
  const watchStore = loadJSON(STORAGE_KEYS.watchSteps, {});
  const watchSteps = Number(watchStore[tKey] || 0);
  const watchInput = document.getElementById('watch-steps-input');
  if (document.activeElement !== watchInput) {
    watchInput.value = watchSteps > 0 ? String(watchSteps) : '';
  }

  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const segments = tmStore[tKey] || [];
  const tmSteps = segments.reduce((acc, s) => acc + s.steps, 0);

  document.getElementById('treadmill-steps-value').textContent = formatNum(tmSteps);
  document.getElementById('steps-total-value').textContent = formatNum(watchSteps + tmSteps);

  const segEl = document.getElementById('treadmill-segments');
  segEl.innerHTML = segments
    .map((s) => {
      const km = ((s.speed * s.minutes) / 60).toFixed(1).replace('.', ',');
      return `
        <div class="tm-seg-row">
          <span>${s.minutes} min · ${String(s.speed).replace('.', ',')} km/h (${km} km) → <strong>${formatNum(s.steps)} kr.</strong></span>
          <button type="button" class="delete-custom-btn" data-del-tm="${escapeHTML(s.id)}" aria-label="Usuń odcinek">✕</button>
        </div>
      `;
    })
    .join('');

  // Water
  const waterStore = loadJSON(STORAGE_KEYS.water, {});
  const waterMl = waterStore[tKey] || 0;
  const waterGoal = targets.waterMl || 2500;
  document.getElementById('water-goal-label').textContent = `${(waterGoal / 1000).toFixed(1).replace('.', ',')} L`;
  document.getElementById('water-value').textContent = `${(waterMl / 1000).toFixed(2).replace('.', ',')} L`;
  document.getElementById('water-bar').style.width = `${Math.min(100, Math.round((waterMl / waterGoal) * 100))}%`;

  // Cardio
  const cardioMin = loadJSON(STORAGE_KEYS.cardio, 0);
  const cardioGoal = targets.cardioMinGoal || 150;
  const hrs = Math.floor(cardioMin / 60);
  const mins = cardioMin % 60;
  document.getElementById('cardio-goal-label').textContent = targets.cardioLabel || '2–2,5 h (120–150 min)';
  document.getElementById('cardio-value').textContent = hrs > 0 ? `${hrs} h ${mins} min` : `${cardioMin} min`;
  document.getElementById('cardio-bar').style.width = `${Math.min(100, Math.round((cardioMin / cardioGoal) * 100))}%`;

  // Targets info
  document.getElementById('plan-targets-info').innerHTML = `
    <div class="target-item"><span>Kalorie (${escapeHTML(targets.phase || 'Plan')})</span><strong>${targets.kcal} kcal</strong></div>
    <div class="target-item"><span>Białko</span><strong>${targets.b} g</strong></div>
    <div class="target-item"><span>Tłuszcze</span><strong>${targets.t} g</strong></div>
    <div class="target-item"><span>Węglowodany</span><strong>${targets.w} g</strong></div>
  `;
  document.getElementById('plan-updated-at').textContent = `Wersja planu: ${planData.version}`;
}

document.getElementById('watch-steps-input').addEventListener('input', (e) => {
  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
  const watchStore = loadJSON(STORAGE_KEYS.watchSteps, {});
  watchStore[todayKey()] = val;
  saveJSON(STORAGE_KEYS.watchSteps, watchStore);
  renderTrackerTab();
});

document.getElementById('tm-add-btn').addEventListener('click', () => {
  const minutes = Math.max(1, parseInt(document.getElementById('tm-minutes').value, 10) || 0);
  const speed = Math.max(0.5, parseFloat(String(document.getElementById('tm-speed').value).replace(',', '.')) || 0);
  if (!minutes || !speed) return;

  const steps = calcTreadmillSteps(minutes, speed);
  const syncCardio = document.getElementById('tm-sync-cardio').checked;
  const tKey = todayKey();

  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const list = tmStore[tKey] || [];
  list.push({ id: `tm-${Date.now()}`, minutes, speed, steps, syncedCardio: syncCardio });
  tmStore[tKey] = list;
  saveJSON(STORAGE_KEYS.treadmill, tmStore);

  if (syncCardio) {
    const curCardio = loadJSON(STORAGE_KEYS.cardio, 0);
    saveJSON(STORAGE_KEYS.cardio, curCardio + minutes);
  }

  renderTrackerTab();
});

document.getElementById('tab-tracker').addEventListener('click', (e) => {
  const presetBtn = e.target.closest('button[data-speed]');
  if (presetBtn) {
    document.getElementById('tm-speed').value = presetBtn.dataset.speed;
    return;
  }

  const delTmBtn = e.target.closest('button[data-del-tm]');
  if (delTmBtn) {
    const tKey = todayKey();
    const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
    const list = tmStore[tKey] || [];
    const target = list.find((s) => s.id === delTmBtn.dataset.delTm);
    tmStore[tKey] = list.filter((s) => s.id !== delTmBtn.dataset.delTm);
    saveJSON(STORAGE_KEYS.treadmill, tmStore);
    if (target && target.syncedCardio) {
      const curCardio = loadJSON(STORAGE_KEYS.cardio, 0);
      saveJSON(STORAGE_KEYS.cardio, Math.max(0, curCardio - target.minutes));
    }
    renderTrackerTab();
    return;
  }

  const wBtn = e.target.closest('button[data-water]');
  if (wBtn) {
    const delta = Number(wBtn.dataset.water);
    const waterStore = loadJSON(STORAGE_KEYS.water, {});
    const tKey = todayKey();
    waterStore[tKey] = Math.max(0, (waterStore[tKey] || 0) + delta);
    saveJSON(STORAGE_KEYS.water, waterStore);
    renderTrackerTab();
    return;
  }

  const cBtn = e.target.closest('button[data-cardio]');
  if (cBtn) {
    const delta = Number(cBtn.dataset.cardio);
    const cur = loadJSON(STORAGE_KEYS.cardio, 0);
    saveJSON(STORAGE_KEYS.cardio, Math.max(0, cur + delta));
    renderTrackerTab();
  }
});

document.getElementById('reset-cardio-btn').addEventListener('click', () => {
  if (!confirm('Wyzerować licznik cardio na nowy tydzień?')) return;
  saveJSON(STORAGE_KEYS.cardio, 0);
  renderTrackerTab();
});

document.getElementById('lock-btn').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEYS.unlocked);
  enteredPin = '';
  initPinGate();
});

/* ---------- NAVIGATION & REFRESH ---------- */
document.querySelector('.bottom-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (!btn) return;
  const tab = btn.dataset.tab;

  document.querySelectorAll('.bottom-nav .nav-btn').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  document.querySelectorAll('.tab-panel').forEach((sec) => {
    sec.hidden = sec.id !== `tab-${tab}`;
  });
  window.scrollTo({ top: 0, behavior: 'instant' });
});

document.getElementById('refresh-btn').addEventListener('click', () => {
  loadPlan(true);
});

/* ---------- SERVICE WORKER ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

initPinGate();
