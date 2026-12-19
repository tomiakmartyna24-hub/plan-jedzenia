const PIN_HASH = 'b971f3f5'; // FNV-1a of "pj-pin-v1::<PIN>"
const USER_HEIGHT_CM = 163;
const CARDIO_MIN_SPEED_KMH = 3.5;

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
  workouts: 'pj_workouts_v3',
  workoutHistory: 'pj_workout_history_v1',
  planVersion: 'pj_plan_version_v1',
  cardioSpeedFix: 'pj_cardio_speed_fix_v1'
};

const DEFAULT_WORKOUTS = [
  {
    id: 'tr-leg',
    name: 'Leg day',
    exercises: [
      { id: 'ex-1', name: 'Smith Machine RDL', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-2', name: 'Cable Glute Kick Back', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-3', name: 'Leaning Forward Seated Hip Abduction', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] }
    ]
  },
  {
    id: 'tr-upper',
    name: 'Upper day',
    exercises: [
      { id: 'ex-4', name: 'Lat Pulldown', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-5', name: 'Incline Dumbbell Press', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] },
      { id: 'ex-6', name: 'Lateral Raises', sets: [{ kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }, { kg: '', reps: '', done: false }] }
    ]
  }
];

let planData = null;
let activeTab = 'meals';
let activeDayId = null;
let activeTripId = 'all';
let activeWorkoutId = null;
let enteredPin = '';

function updateHeaderForTab(tab) {
  const titleEl = document.getElementById('plan-title');
  const subEl = document.getElementById('plan-subtitle');
  if (tab === 'meals') {
    titleEl.textContent = (planData && planData.title) || 'Plan Jedzenia';
    subEl.textContent = (planData && planData.subtitle) || '1650 kcal MINICUT';
  } else if (tab === 'shopping') {
    titleEl.textContent = 'Lista Zakupów';
    subEl.textContent = 'Podział na tury zakupowe';
  } else if (tab === 'workout') {
    titleEl.textContent = 'Plan Treningowy';
    subEl.textContent = 'Blok 26.10 – 25.01 · 3 dni';
  } else if (tab === 'tracker') {
    titleEl.textContent = 'Tracker';
    subEl.textContent = 'Kroki · Woda 2,5 L · Cardio';
  }
}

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

function dateKeyFromDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayKey() {
  return dateKeyFromDate(new Date());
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

function formatKg(val) {
  const num = parseFloat(String(val).replace(',', '.'));
  if (!Number.isFinite(num)) return '';
  return Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.', ',');
}

/* ---------- DARK MODE TOGGLE ---------- */
function getEffectiveTheme() {
  const stored = localStorage.getItem(STORAGE_KEYS.colorScheme);
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncThemeColorMeta() {
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = getEffectiveTheme() === 'dark' ? '#0A0A0C' : '#F2F2F7';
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
    renderTrackerTab();
    renderWorkoutTab();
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
      if (!prevVer.startsWith(planData.version.slice(0, 10))) {
        localStorage.removeItem(STORAGE_KEYS.eaten);
        localStorage.removeItem(STORAGE_KEYS.shopChecked);
      }
    }
    localStorage.setItem(STORAGE_KEYS.planVersion, planData.version);

    updateHeaderForTab(activeTab);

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
      `<button type="button" class="pill-btn ${activeDayId === 'favorites' ? 'active' : ''}" role="tab" aria-selected="${activeDayId === 'favorites'}" data-day="favorites">Ulubione</button>`
    );
  }
  pillsEl.innerHTML = dayButtons.join('');

  const summaryEl = document.getElementById('day-summary');
  const listEl = document.getElementById('meals-list');

  if (activeDayId === 'favorites') {
    summaryEl.innerHTML = `
      <div class="summary-top" style="margin-bottom:0">
        <span class="muted-meta">Baza Twoich sprawdzonych przepisów (${planData.favoriteRecipes.length} dań)</span>
        <span class="summary-kcal">Ulubione</span>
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
      <span class="muted-meta">${escapeHTML(day.mode)}</span>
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
        <span>Zjedzone: ${eatenCount} / ${day.meals.length}</span>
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
  const tip = m.tip ? `<p class="recipe-tip">${escapeHTML(m.tip)}</p>` : '';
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
    groupsEl.innerHTML = `<div class="shop-group"><p style="margin:0.4rem 0;color:var(--text-muted);text-align:center;">Wszystko z tej listy już kupione!</p></div>`;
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

/* ---------- TAB 3: WORKOUT LOG + PROGRESSION + PR ---------- */
function buildWorkoutsFromPlan() {
  if (planData && Array.isArray(planData.workouts) && planData.workouts.length > 0) {
    return planData.workouts.map((w) => ({
      id: w.id,
      name: w.name,
      exercises: w.exercises.map((ex) => ({
        ...ex,
        sets: Array.from({ length: ex.setsCount || 3 }, () => ({ kg: '', reps: '', done: false }))
      }))
    }));
  }
  return structuredClone(DEFAULT_WORKOUTS);
}

function getWorkouts() {
  const saved = loadJSON(STORAGE_KEYS.workouts, null);
  if (saved && Array.isArray(saved) && saved.length > 0) return saved;
  const initial = buildWorkoutsFromPlan();
  saveJSON(STORAGE_KEYS.workouts, initial);
  return initial;
}

function estimate1RM(kg, reps) {
  if (!kg || !reps || kg <= 0 || reps <= 0) return 0;
  return kg * (1 + reps / 30);
}

function getExerciseStatsFromHistory(exName, history) {
  const norm = exName.trim().toLowerCase();
  let lastSessionSets = null;
  let lastDate = null;
  let best1RM = 0;
  let bestKg = 0;

  for (const session of history) {
    const found = (session.exercises || []).find((ex) => ex.name.trim().toLowerCase() === norm);
    if (!found || !found.sets) continue;
    const validSets = found.sets.filter((s) => parseFloat(s.kg) > 0 && parseInt(s.reps, 10) > 0);
    if (!validSets.length) continue;

    if (!lastSessionSets) {
      lastSessionSets = found.sets;
      lastDate = session.date;
    }

    for (const s of validSets) {
      const k = parseFloat(s.kg);
      const r = parseInt(s.reps, 10);
      const orm = estimate1RM(k, r);
      if (orm > best1RM) best1RM = orm;
      if (k > bestKg) bestKg = k;
    }
  }

  return { lastSessionSets, lastDate, best1RM, bestKg };
}

function evaluateSetProgression(kgRaw, repsRaw, setIndex, stats) {
  const kg = parseFloat(String(kgRaw).replace(',', '.'));
  const reps = parseInt(repsRaw, 10);
  if (!Number.isFinite(kg) || kg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return { progressed: false, progLabel: '', isPR: false };
  }

  let progressed = false;
  let progLabel = '';

  if (stats.lastSessionSets && stats.lastSessionSets.length > 0) {
    const ref = stats.lastSessionSets[setIndex] || stats.lastSessionSets[stats.lastSessionSets.length - 1];
    const refKg = parseFloat(String(ref?.kg || '').replace(',', '.'));
    const refReps = parseInt(ref?.reps || '', 10);

    if (Number.isFinite(refKg) && refKg > 0) {
      if (kg > refKg) {
        const diff = kg - refKg;
        progressed = true;
        progLabel = `↑ +${formatKg(diff)} kg`;
      } else if (kg === refKg && Number.isFinite(refReps) && reps > refReps) {
        progressed = true;
        progLabel = `↑ +${reps - refReps} powt.`;
      }
    }
  }

  const cur1RM = estimate1RM(kg, reps);
  const isPR = stats.best1RM > 0 && (cur1RM > stats.best1RM + 0.05 || kg > stats.bestKg);

  return { progressed, progLabel, isPR };
}

function renderWeekStrip(history) {
  const now = new Date();
  const dayOfWeek = (now.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayOfWeek);

  const letters = ['P', 'W', 'Ś', 'C', 'P', 'S', 'N'];
  const weekKeys = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    weekKeys.push({ key: dateKeyFromDate(d), num: d.getDate(), letter: letters[i] });
  }

  const workedSet = new Set(history.map((h) => h.date));
  const weekKeySet = new Set(weekKeys.map((w) => w.key));
  const thisWeekSessions = history.filter((h) => weekKeySet.has(h.date));
  const tKey = todayKey();

  const daysHtml = weekKeys
    .map((w) => {
      const isToday = w.key === tKey;
      const isWorked = workedSet.has(w.key);
      const cls = isWorked ? 'worked' : isToday ? 'today' : '';
      return `
        <div class="week-day-col">
          <span class="week-day-letter">${w.letter}</span>
          <span class="week-day-circle ${cls}">${w.num}</span>
        </div>
      `;
    })
    .join('');

  const weekSummary = thisWeekSessions.length
    ? `${thisWeekSessions.length} ${thisWeekSessions.length === 1 ? 'trening' : 'treningi'} w tym tygodniu`
    : 'Brak zapisanych treningów w tym tygodniu';

  document.getElementById('week-strip-card').innerHTML = `
    <div class="week-head">
      <strong>Ten tydzień</strong>
      <span class="muted-meta">${escapeHTML(weekSummary)}</span>
    </div>
    <div class="week-days">${daysHtml}</div>
  `;
}

function renderWorkoutTab() {
  const workouts = getWorkouts();
  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  if (!activeWorkoutId || !workouts.some((w) => w.id === activeWorkoutId)) {
    activeWorkoutId = workouts[0].id;
  }

  renderWeekStrip(history);

  const pillsEl = document.getElementById('workout-day-pills');
  pillsEl.innerHTML = [
    ...workouts.map(
      (w) => `<button type="button" class="pill-btn ${w.id === activeWorkoutId ? 'active' : ''}" role="tab" aria-selected="${w.id === activeWorkoutId}" data-wday="${escapeHTML(w.id)}">${escapeHTML(w.name)}</button>`
    ),
    `<button type="button" class="pill-btn add-pill" data-wday="__add__">+ Dzień</button>`
  ].join('');

  const cur = workouts.find((w) => w.id === activeWorkoutId) || workouts[0];
  document.getElementById('workout-active-name').textContent = cur.name;

  // Compute live tonnage, sets & PRs
  let liveVolume = 0;
  let liveSets = 0;
  let livePRs = 0;

  const exListEl = document.getElementById('workout-exercises');
  if (cur.exercises.length === 0) {
    exListEl.innerHTML = `<div class="exercise-card"><p class="muted-meta" style="text-align:center;">Dodaj pierwsze ćwiczenie poniżej</p></div>`;
  } else {
    exListEl.innerHTML = cur.exercises
      .map((ex) => {
        const stats = getExerciseStatsFromHistory(ex.name, history);
        const lastLine = stats.lastSessionSets
          ? stats.lastSessionSets
              .filter((s) => s.kg || s.reps)
              .map((s) => `${s.kg || '?'}×${s.reps || '?'}`)
              .join(', ')
          : '';

        let exHasPR = false;
        const setsHtml = ex.sets
          .map((s, idx) => {
            const k = parseFloat(String(s.kg).replace(',', '.'));
            const r = parseInt(s.reps, 10);
            if (Number.isFinite(k) && k > 0 && Number.isFinite(r) && r > 0) {
              liveVolume += k * r;
              liveSets += 1;
            }
            const ev = evaluateSetProgression(s.kg, s.reps, idx, stats);
            if (ev.isPR) exHasPR = true;

            const badges = [];
            if (ev.progressed) badges.push(`<span class="badge prog">${escapeHTML(ev.progLabel)}</span>`);
            if (ev.isPR) badges.push(`<span class="badge pr">1RM</span>`);

            return `
              <div class="set-row ${s.done ? 'done' : ''} ${ev.progressed ? 'progressed' : ''}">
                <span class="set-num">S${idx + 1}</span>
                <input class="set-input" type="number" inputmode="decimal" step="0.5" min="0" placeholder="kg" value="${escapeHTML(s.kg)}" data-ex="${escapeHTML(ex.id)}" data-set="${idx}" data-field="kg" aria-label="Ciężar kg seria ${idx + 1}" />
                <input class="set-input" type="number" inputmode="numeric" min="0" placeholder="powt." value="${escapeHTML(s.reps)}" data-ex="${escapeHTML(ex.id)}" data-set="${idx}" data-field="reps" aria-label="Powtórzenia seria ${idx + 1}" />
                <button type="button" class="set-done-btn" data-toggle-set="${escapeHTML(ex.id)}:${idx}" aria-label="Oznacz serię ${idx + 1} jako wykonaną">✓</button>
                ${badges.length ? `<div class="set-badges">${badges.join('')}</div>` : ''}
              </div>
            `;
          })
          .join('');

        if (exHasPR) livePRs += 1;

        const metaBits = [];
        if (ex.warmup && ex.warmup !== '0') metaBits.push(`Rozgrz: ${ex.warmup}`);
        if (ex.targetReps) metaBits.push(`Cel: ${ex.targetReps} powt.`);
        if (ex.rir) metaBits.push(`RIR ${ex.rir}`);
        if (ex.tempo && ex.tempo !== 'X') metaBits.push(`Tempo ${ex.tempo}`);
        if (ex.rest) metaBits.push(`Przerwa ${ex.rest}`);
        if (ex.progression) metaBits.push(`Progres: ${ex.progression}`);

        return `
          <article class="exercise-card">
            <div class="exercise-head">
              <div style="min-inline-size:0;flex:1">
                <h3>${escapeHTML(ex.name)}</h3>
                <div class="ex-badges">
                  ${ex.toFailure ? `<span class="badge postworkout">Ostatnia seria do upadku</span>` : ''}
                  ${ex.video ? `<a class="badge video-link" href="${escapeHTML(ex.video)}" target="_blank" rel="noopener noreferrer">▶ Film</a>` : ''}
                </div>
              </div>
              <button type="button" class="delete-custom-btn" data-del-ex="${escapeHTML(ex.id)}" aria-label="Usuń ćwiczenie ${escapeHTML(ex.name)}">✕</button>
            </div>
            ${metaBits.length ? `<div class="ex-params">${escapeHTML(metaBits.join(' · '))}</div>` : ''}
            ${ex.note ? `<div class="ex-note">${escapeHTML(ex.note)}</div>` : ''}
            ${lastLine ? `<div class="last-result">Ostatnio (${escapeHTML(stats.lastDate)}): ${escapeHTML(lastLine)}</div>` : ''}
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

  const liveStatsEl = document.getElementById('workout-live-stats');
  liveStatsEl.innerHTML = `${formatNum(liveVolume)} kg · ${liveSets} serii${livePRs > 0 ? ` · <span class="stat-gold">${livePRs} ${livePRs === 1 ? 'PR' : 'PRs'}</span>` : ''}`;

  // Feed-style History (exact screenshot inspiration!)
  const histEl = document.getElementById('workout-history-list');
  if (history.length === 0) {
    histEl.innerHTML = `<div class="feed-card"><p class="muted-meta" style="text-align:center;">Zapisz swój pierwszy trening powyżej, a pojawi się tutaj z tonażem i odznakami PR.</p></div>`;
  } else {
    histEl.innerHTML = history
      .slice(0, 12)
      .map((h) => {
        const rowsHtml = (h.exercises || [])
          .map((ex) => {
            const valid = (ex.sets || []).filter((s) => parseFloat(s.kg) > 0 && parseInt(s.reps, 10) > 0);
            if (!valid.length) return '';
            // Show best set of that exercise (like 80 × 8 + 1RM badge)
            let best = valid[0];
            valid.forEach((s) => {
              if (estimate1RM(parseFloat(s.kg), parseInt(s.reps, 10)) > estimate1RM(parseFloat(best.kg), parseInt(best.reps, 10))) {
                best = s;
              }
            });
            return `
              <div class="feed-row">
                <span class="feed-row-name">${escapeHTML(ex.name)}</span>
                <span class="feed-row-val">
                  <span>${formatKg(best.kg)} × ${escapeHTML(best.reps)}</span>
                  ${ex.hadPR ? `<span class="badge pr">1RM</span>` : ''}
                </span>
              </div>
            `;
          })
          .filter(Boolean)
          .join('');

        return `
          <article class="feed-card">
            <div class="feed-header">
              <div class="avatar-circle" aria-hidden="true">MT</div>
              <div>
                <div style="font-weight:700;font-size:0.92rem;">Martyna Tomiak</div>
                <div class="muted-meta">${escapeHTML(h.date)}</div>
              </div>
            </div>
            <div class="feed-title">${escapeHTML(h.name)}</div>
            <div class="feed-stats">
              <strong>${formatNum(h.volume || 0)}</strong> kg · <strong>${h.totalSets || 0}</strong> serii${h.prCount ? ` · <span class="stat-gold">${h.prCount} ${h.prCount === 1 ? 'PR' : 'PRs'}</span>` : ''}
            </div>
            <div class="feed-rows">${rowsHtml}</div>
          </article>
        `;
      })
      .join('');
  }
}

document.getElementById('workout-day-pills').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-wday]');
  if (!btn) return;
  if (btn.dataset.wday === '__add__') {
    const name = prompt('Nazwa nowego dnia treningowego (np. Glutes & Core):');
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

// Live update progression badges without losing focus!
document.getElementById('workout-exercises').addEventListener('input', (e) => {
  const inp = e.target.closest('input[data-ex]');
  if (!inp) return;
  const workouts = getWorkouts();
  const cur = workouts.find((w) => w.id === activeWorkoutId);
  const ex = cur && cur.exercises.find((x) => x.id === inp.dataset.ex);
  if (!ex) return;
  const setIdx = Number(inp.dataset.set);
  ex.sets[setIdx][inp.dataset.field] = inp.value;
  saveJSON(STORAGE_KEYS.workouts, workouts);

  // Update badges in-place for this set row so typing stays smooth
  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  const stats = getExerciseStatsFromHistory(ex.name, history);
  const s = ex.sets[setIdx];
  const ev = evaluateSetProgression(s.kg, s.reps, setIdx, stats);

  const row = inp.closest('.set-row');
  row.classList.toggle('progressed', ev.progressed);
  let badgeWrap = row.querySelector('.set-badges');
  const badges = [];
  if (ev.progressed) badges.push(`<span class="badge prog">${escapeHTML(ev.progLabel)}</span>`);
  if (ev.isPR) badges.push(`<span class="badge pr">1RM</span>`);
  if (badges.length) {
    if (!badgeWrap) {
      badgeWrap = document.createElement('div');
      badgeWrap.className = 'set-badges';
      row.appendChild(badgeWrap);
    }
    badgeWrap.innerHTML = badges.join('');
  } else if (badgeWrap) {
    badgeWrap.remove();
  }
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

  const hasData = cur.exercises.some((ex) => ex.sets.some((s) => parseFloat(s.kg) > 0 && parseInt(s.reps, 10) > 0));
  const statusEl = document.getElementById('workout-save-status');
  if (!hasData) {
    statusEl.textContent = 'Wpisz ciężar i powtórzenia w przynajmniej jednej serii.';
    return;
  }

  const history = loadJSON(STORAGE_KEYS.workoutHistory, []);
  let volume = 0;
  let totalSets = 0;
  let prCount = 0;

  const savedExercises = cur.exercises.map((ex) => {
    const stats = getExerciseStatsFromHistory(ex.name, history);
    let hadPR = false;
    ex.sets.forEach((s, idx) => {
      const k = parseFloat(String(s.kg).replace(',', '.'));
      const r = parseInt(s.reps, 10);
      if (Number.isFinite(k) && k > 0 && Number.isFinite(r) && r > 0) {
        volume += k * r;
        totalSets += 1;
        if (evaluateSetProgression(s.kg, s.reps, idx, stats).isPR) hadPR = true;
      }
    });
    if (hadPR) prCount += 1;
    return { name: ex.name, sets: structuredClone(ex.sets), hadPR };
  });

  history.unshift({
    id: `hist-${Date.now()}`,
    date: todayKey(),
    name: cur.name,
    volume: Math.round(volume),
    totalSets,
    prCount,
    exercises: savedExercises
  });
  saveJSON(STORAGE_KEYS.workoutHistory, history.slice(0, 60));

  cur.exercises.forEach((ex) => ex.sets.forEach((s) => { s.done = false; }));
  saveJSON(STORAGE_KEYS.workouts, workouts);

  renderWorkoutTab();
  statusEl.textContent = `Zapisano! ${formatNum(volume)} kg · ${totalSets} serii${prCount ? ` · ${prCount} PR` : ''}`;
  setTimeout(() => { statusEl.textContent = ''; }, 4000);
});

/* ---------- TAB 4: TRACKER (STEPS + EXACT TREADMILL CALIBRATION + WATER + CARDIO + HISTORY + BACKUP) ---------- */
let selectedTrackerDate = todayKey();
let showAllStepsHistory = false;

const PL_WEEKDAYS_SHORT = ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'];

function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function shiftDateKey(key, deltaDays) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + deltaDays);
  return dateKeyFromDate(d);
}

function formatShortDatePl(key) {
  const d = parseDateKey(key);
  const wd = PL_WEEKDAYS_SHORT[d.getDay()];
  return `${wd}, ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatTrackerDateLabel(key) {
  const tKey = todayKey();
  if (key === tKey) return `Dziś · ${formatShortDatePl(key)}`;
  if (key === shiftDateKey(tKey, -1)) return `Wczoraj · ${formatShortDatePl(key)}`;
  return formatShortDatePl(key);
}

function calcTreadmillSteps(minutes, speedKmh) {
  // Exact personal calibration: 100 steps at 2.0 km/h = 1:28 (88 s) -> L_ref = 0.48889 m
  // Biomechanical gait scaling with speed: L(v) = L_ref * (v / 2.0)^0.42
  const refStepM = (2000 / 3600) * 88 / 100; // 0.488888... m
  const stepM = refStepM * Math.pow(Math.max(0.5, speedKmh) / 2.0, 0.42);
  const distanceM = speedKmh * 1000 * (minutes / 60);
  return Math.round(distanceM / stepM);
}

function isCardioSpeed(speedKmh) {
  return Number.isFinite(speedKmh) && speedKmh >= CARDIO_MIN_SPEED_KMH;
}

function getCurrentWeekStartKey() {
  const now = new Date();
  const dayOfWeek = (now.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const monday = new Date(now);
  monday.setDate(now.getDate() - dayOfWeek);
  return dateKeyFromDate(monday);
}

function reconcileCardioForSlowSegments(force = false) {
  if (!force && localStorage.getItem(STORAGE_KEYS.cardioSpeedFix) === '1') return;

  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const weekStartKey = getCurrentWeekStartKey();
  let removedCardioMin = 0;
  let thisWeekCardioFromTm = 0;
  let changed = false;

  Object.keys(tmStore).forEach((dateKey) => {
    const list = tmStore[dateKey];
    if (!Array.isArray(list)) return;
    list.forEach((seg) => {
      const speed = parseFloat(String(seg.speed).replace(',', '.'));
      const mins = Number(seg.minutes || 0);
      if (seg.syncedCardio && !isCardioSpeed(speed)) {
        seg.syncedCardio = false;
        removedCardioMin += mins;
        changed = true;
      } else if (seg.syncedCardio && isCardioSpeed(speed) && dateKey >= weekStartKey) {
        thisWeekCardioFromTm += mins;
      }
    });
  });

  if (changed) {
    saveJSON(STORAGE_KEYS.treadmill, tmStore);
    const curCardio = Number(loadJSON(STORAGE_KEYS.cardio, 0)) || 0;
    const nextCardio = Math.max(thisWeekCardioFromTm, curCardio - removedCardioMin);
    saveJSON(STORAGE_KEYS.cardio, nextCardio);
  }

  localStorage.setItem(STORAGE_KEYS.cardioSpeedFix, '1');
}

function syncCardioCheckboxForSpeed(speedVal) {
  const speed = parseFloat(String(speedVal).replace(',', '.'));
  const cb = document.getElementById('tm-sync-cardio');
  if (cb) cb.checked = isCardioSpeed(speed);
  document.querySelectorAll('.speed-presets button[data-speed]').forEach((btn) => {
    const presetSpeed = parseFloat(btn.dataset.speed);
    btn.classList.toggle('is-active', Number.isFinite(speed) && Math.abs(presetSpeed - speed) < 0.01);
  });
}

function getDayStepsSummary(key, watchStore, tmStore, waterStore) {
  const watch = Number(watchStore[key] || 0);
  const segments = tmStore[key] || [];
  const tm = segments.reduce((acc, s) => acc + Number(s.steps || 0), 0);
  const tmMin = segments.reduce((acc, s) => acc + Number(s.minutes || 0), 0);
  const waterMl = Number(waterStore[key] || 0);
  return { key, watch, tm, tmMin, total: watch + tm, waterMl };
}

function renderStepsHistory(watchStore, tmStore, waterStore) {
  const tKey = todayKey();

  // Last 7 days stats (inclusive of today)
  const last7 = [];
  for (let i = 0; i < 7; i += 1) {
    last7.push(getDayStepsSummary(shiftDateKey(tKey, -i), watchStore, tmStore, waterStore));
  }
  const sum7 = last7.reduce((acc, d) => acc + d.total, 0);
  const filled7 = last7.filter((d) => d.total > 0);
  const avg7 = filled7.length > 0 ? Math.round(sum7 / filled7.length) : 0;

  const summaryEl = document.getElementById('steps-summary-strip');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="target-item">
        <span>Średnia (ostatnie 7 dni${filled7.length ? ` · ${filled7.length} dn.` : ''})</span>
        <strong>${formatNum(avg7)} kr.</strong>
      </div>
      <div class="target-item">
        <span>Suma (ostatnie 7 dni)</span>
        <strong>${formatNum(sum7)} kr.</strong>
      </div>
    `;
  }

  // Build list of dates: last 14 days + any older dates with data
  const recentSet = new Set();
  const recentKeys = [];
  for (let i = 0; i < 14; i += 1) {
    const k = shiftDateKey(tKey, -i);
    recentSet.add(k);
    recentKeys.push(k);
  }

  const olderKeys = Array.from(
    new Set([...Object.keys(watchStore), ...Object.keys(tmStore), ...Object.keys(waterStore)])
  )
    .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && !recentSet.has(k) && k <= tKey)
    .filter((k) => {
      const s = getDayStepsSummary(k, watchStore, tmStore, waterStore);
      return s.total > 0 || s.waterMl > 0;
    })
    .sort()
    .reverse();

  const toggleBtn = document.getElementById('toggle-all-steps-btn');
  if (toggleBtn) {
    toggleBtn.hidden = olderKeys.length === 0;
    toggleBtn.textContent = showAllStepsHistory
      ? 'Ukryj starsze dni'
      : `Pokaż starsze dni (+${olderKeys.length})`;
  }

  const keysToRender = showAllStepsHistory ? [...recentKeys, ...olderKeys] : recentKeys;
  const listEl = document.getElementById('steps-history-list');
  if (!listEl) return;

  listEl.innerHTML = keysToRender
    .map((k) => {
      const s = getDayStepsSummary(k, watchStore, tmStore, waterStore);
      const isSelected = k === selectedTrackerDate;
      const isEmpty = s.total === 0 && s.waterMl === 0;
      const parts = [];
      if (s.watch > 0) parts.push(`zeg. ${formatNum(s.watch)}`);
      if (s.tm > 0) parts.push(`bież. ${formatNum(s.tm)}`);
      if (s.waterMl > 0) parts.push(`woda ${(s.waterMl / 1000).toFixed(1).replace('.', ',')} L`);
      const meta = parts.length ? parts.join(' · ') : 'Brak wpisu — kliknij, aby uzupełnić';
      const label = k === tKey ? `Dziś · ${formatShortDatePl(k)}` : formatShortDatePl(k);

      return `
        <button type="button" class="steps-history-row${isSelected ? ' is-selected' : ''}${isEmpty ? ' is-empty' : ''}" data-select-date="${escapeHTML(k)}">
          <div class="steps-history-left">
            <span class="steps-history-date">${escapeHTML(label)}</span>
            <span class="steps-history-meta">${escapeHTML(meta)}</span>
          </div>
          <span class="steps-history-total">${s.total > 0 ? `${formatNum(s.total)} kr.` : '—'}</span>
        </button>
      `;
    })
    .join('');
}

function renderTrackerTab() {
  const targets = (planData && planData.targets) || { phase: 'MINICUT', kcal: 1650, b: 110, t: 80, w: 120, waterMl: 2500, cardioMinGoal: 150, cardioLabel: '2–2,5 h (120–150 min)' };
  const tKey = todayKey();
  if (selectedTrackerDate > tKey) selectedTrackerDate = tKey;
  const activeKey = selectedTrackerDate;
  const isToday = activeKey === tKey;

  const dateLabelEl = document.getElementById('tracker-date-label');
  if (dateLabelEl) dateLabelEl.textContent = formatTrackerDateLabel(activeKey);
  const nextBtn = document.getElementById('tracker-next-day');
  if (nextBtn) nextBtn.disabled = isToday;
  const todayBtn = document.getElementById('tracker-today-btn');
  if (todayBtn) todayBtn.hidden = isToday;

  const stepsTitleEl = document.getElementById('steps-card-title');
  if (stepsTitleEl) stepsTitleEl.textContent = isToday ? 'Kroki dziś' : `Kroki · ${formatShortDatePl(activeKey)}`;
  const waterTitleEl = document.getElementById('water-card-title');
  if (waterTitleEl) waterTitleEl.textContent = isToday ? 'Woda dziś' : `Woda · ${formatShortDatePl(activeKey)}`;

  const watchStore = loadJSON(STORAGE_KEYS.watchSteps, {});
  const watchSteps = Number(watchStore[activeKey] || 0);
  const watchInput = document.getElementById('watch-steps-input');
  if (document.activeElement !== watchInput) {
    watchInput.value = watchSteps > 0 ? String(watchSteps) : '';
  }

  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const segments = tmStore[activeKey] || [];
  const tmSteps = segments.reduce((acc, s) => acc + s.steps, 0);

  document.getElementById('treadmill-steps-value').textContent = formatNum(tmSteps);
  document.getElementById('steps-total-value').textContent = formatNum(watchSteps + tmSteps);

  const segEl = document.getElementById('treadmill-segments');
  segEl.innerHTML = segments
    .map((s) => {
      const km = ((s.speed * s.minutes) / 60).toFixed(1).replace('.', ',');
      const cardioTag = s.syncedCardio ? ' <span class="tm-cardio-tag">cardio</span>' : '';
      return `
        <div class="tm-seg-row">
          <span>${s.minutes} min · ${String(s.speed).replace('.', ',')} km/h (${km} km) → <strong>${formatNum(s.steps)} kr.</strong>${cardioTag}</span>
          <button type="button" class="delete-custom-btn" data-del-tm="${escapeHTML(s.id)}" aria-label="Usuń odcinek">✕</button>
        </div>
      `;
    })
    .join('');

  const waterStore = loadJSON(STORAGE_KEYS.water, {});
  const waterMl = waterStore[activeKey] || 0;
  const waterGoal = targets.waterMl || 2500;
  document.getElementById('water-goal-label').textContent = `${(waterGoal / 1000).toFixed(1).replace('.', ',')} L`;
  document.getElementById('water-value').textContent = `${(waterMl / 1000).toFixed(2).replace('.', ',')} L`;
  document.getElementById('water-bar').style.width = `${Math.min(100, Math.round((waterMl / waterGoal) * 100))}%`;

  renderStepsHistory(watchStore, tmStore, waterStore);

  const cardioMin = loadJSON(STORAGE_KEYS.cardio, 0);
  const cardioGoal = targets.cardioMinGoal || 150;
  const hrs = Math.floor(cardioMin / 60);
  const mins = cardioMin % 60;
  document.getElementById('cardio-goal-label').textContent = targets.cardioLabel || '2–2,5 h (120–150 min)';
  document.getElementById('cardio-value').textContent = hrs > 0 ? (mins > 0 ? `${hrs} h ${mins} min` : `${hrs} h`) : `${cardioMin} min`;
  document.getElementById('cardio-bar').style.width = `${Math.min(100, Math.round((cardioMin / cardioGoal) * 100))}%`;

  document.getElementById('plan-targets-info').innerHTML = `
    <div class="target-item"><span>Kalorie (${escapeHTML(targets.phase || 'Plan')})</span><strong>${targets.kcal} kcal</strong></div>
    <div class="target-item"><span>Białko</span><strong>${targets.b} g</strong></div>
    <div class="target-item"><span>Tłuszcze</span><strong>${targets.t} g</strong></div>
    <div class="target-item"><span>Węglowodany</span><strong>${targets.w} g</strong></div>
  `;
  document.getElementById('plan-updated-at').textContent = `Wersja planu: ${(planData && planData.version) || 'lokalna'}`;
}

function handleWatchStepsSave(e) {
  const val = Math.max(0, parseInt(e.target.value, 10) || 0);
  const watchStore = loadJSON(STORAGE_KEYS.watchSteps, {});
  watchStore[selectedTrackerDate] = val;
  saveJSON(STORAGE_KEYS.watchSteps, watchStore);
  renderTrackerTab();
}

document.getElementById('watch-steps-input').addEventListener('input', handleWatchStepsSave);
document.getElementById('watch-steps-input').addEventListener('change', handleWatchStepsSave);

document.getElementById('tracker-prev-day').addEventListener('click', () => {
  selectedTrackerDate = shiftDateKey(selectedTrackerDate, -1);
  renderTrackerTab();
});

document.getElementById('tracker-next-day').addEventListener('click', () => {
  const next = shiftDateKey(selectedTrackerDate, 1);
  if (next <= todayKey()) {
    selectedTrackerDate = next;
    renderTrackerTab();
  }
});

document.getElementById('tracker-today-btn').addEventListener('click', () => {
  selectedTrackerDate = todayKey();
  renderTrackerTab();
});

document.getElementById('toggle-all-steps-btn').addEventListener('click', () => {
  showAllStepsHistory = !showAllStepsHistory;
  renderTrackerTab();
});

async function copyTextToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

document.getElementById('copy-steps-report-btn').addEventListener('click', async () => {
  const tKey = todayKey();
  const watchStore = loadJSON(STORAGE_KEYS.watchSteps, {});
  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const waterStore = loadJSON(STORAGE_KEYS.water, {});
  const cardioMin = loadJSON(STORAGE_KEYS.cardio, 0);

  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    days.push(getDayStepsSummary(shiftDateKey(tKey, -i), watchStore, tmStore, waterStore));
  }
  const filled = days.filter((d) => d.total > 0);
  const sum = days.reduce((acc, d) => acc + d.total, 0);
  const avg = filled.length > 0 ? Math.round(sum / filled.length) : 0;

  const lines = [
    `Raport kroków (${formatShortDatePl(days[0].key)} – ${formatShortDatePl(days[6].key)}):`,
    ...days.map((d) => {
      const detail = d.total > 0
        ? `${formatNum(d.total)} kr. (zegarek ${formatNum(d.watch)} + bieżnia ${formatNum(d.tm)})`
        : 'brak wpisu';
      const waterPart = d.waterMl > 0 ? ` | woda ${(d.waterMl / 1000).toFixed(1).replace('.', ',')} L` : '';
      return `• ${formatShortDatePl(d.key)}: ${detail}${waterPart}`;
    }),
    `Średnia kroków (${filled.length} wpisanych dni): ${formatNum(avg)} kr./dzień`,
    `Cardio w tygodniu: ${cardioMin} min`
  ];

  const ok = await copyTextToClipboard(lines.join('\n'));
  const statusEl = document.getElementById('steps-report-status');
  if (statusEl) {
    statusEl.textContent = ok
      ? 'Skopiowano raport 7 dni do schowka!'
      : 'Nie udało się skopiować — spróbuj ponownie.';
    setTimeout(() => {
      if (statusEl.textContent) statusEl.textContent = '';
    }, 3500);
  }
});

document.getElementById('tm-speed').addEventListener('input', (e) => {
  syncCardioCheckboxForSpeed(e.target.value);
});
document.getElementById('tm-speed').addEventListener('change', (e) => {
  syncCardioCheckboxForSpeed(e.target.value);
});
syncCardioCheckboxForSpeed(document.getElementById('tm-speed').value);

document.getElementById('tm-add-btn').addEventListener('click', () => {
  const minutes = Math.max(1, parseInt(document.getElementById('tm-minutes').value, 10) || 0);
  const speed = Math.max(0.5, parseFloat(String(document.getElementById('tm-speed').value).replace(',', '.')) || 0);
  if (!minutes || !speed) return;

  const steps = calcTreadmillSteps(minutes, speed);
  const syncCardio = document.getElementById('tm-sync-cardio').checked;
  const activeKey = selectedTrackerDate;

  const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
  const list = tmStore[activeKey] || [];
  list.push({ id: `tm-${Date.now()}`, minutes, speed, steps, syncedCardio: syncCardio });
  tmStore[activeKey] = list;
  saveJSON(STORAGE_KEYS.treadmill, tmStore);

  if (syncCardio) {
    const curCardio = loadJSON(STORAGE_KEYS.cardio, 0);
    saveJSON(STORAGE_KEYS.cardio, curCardio + minutes);
  }

  renderTrackerTab();
});

document.getElementById('tab-tracker').addEventListener('click', (e) => {
  const dateRow = e.target.closest('button[data-select-date]');
  if (dateRow) {
    selectedTrackerDate = dateRow.dataset.selectDate;
    renderTrackerTab();
    const card = document.getElementById('steps-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const presetBtn = e.target.closest('button[data-speed]');
  if (presetBtn) {
    document.getElementById('tm-speed').value = presetBtn.dataset.speed;
    syncCardioCheckboxForSpeed(presetBtn.dataset.speed);
    return;
  }

  const delTmBtn = e.target.closest('button[data-del-tm]');
  if (delTmBtn) {
    const activeKey = selectedTrackerDate;
    const tmStore = loadJSON(STORAGE_KEYS.treadmill, {});
    const list = tmStore[activeKey] || [];
    const target = list.find((s) => s.id === delTmBtn.dataset.delTm);
    tmStore[activeKey] = list.filter((s) => s.id !== delTmBtn.dataset.delTm);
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
    const activeKey = selectedTrackerDate;
    waterStore[activeKey] = Math.max(0, (waterStore[activeKey] || 0) + delta);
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

/* ---------- BACKUP EXPORT / IMPORT ---------- */
const BACKUP_KEYS = [
  STORAGE_KEYS.eaten,
  STORAGE_KEYS.shopChecked,
  STORAGE_KEYS.shopCustom,
  STORAGE_KEYS.hideChecked,
  STORAGE_KEYS.water,
  STORAGE_KEYS.cardio,
  STORAGE_KEYS.watchSteps,
  STORAGE_KEYS.treadmill,
  STORAGE_KEYS.workouts,
  STORAGE_KEYS.workoutHistory
];

document.getElementById('backup-export-btn').addEventListener('click', () => {
  const payload = {
    app: 'plan-jedzenia',
    exportedAt: new Date().toISOString(),
    data: {}
  };
  BACKUP_KEYS.forEach((key) => {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      try {
        payload.data[key] = JSON.parse(raw);
      } catch {
        payload.data[key] = raw;
      }
    }
  });

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `plan-jedzenia-kopia-${todayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const statusEl = document.getElementById('backup-status');
  if (statusEl) {
    statusEl.textContent = `Pobrano kopię zapasową (${todayKey()}).`;
  }
});

document.getElementById('backup-import-btn').addEventListener('click', () => {
  document.getElementById('backup-import-file').click();
});

document.getElementById('backup-import-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const statusEl = document.getElementById('backup-status');
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      const dataObj = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
      if (!dataObj || typeof dataObj !== 'object') throw new Error('invalid');

      let restoredCount = 0;
      BACKUP_KEYS.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(dataObj, key)) {
          const val = dataObj[key];
          localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
          restoredCount += 1;
        }
      });

      if (restoredCount === 0) throw new Error('empty');
      reconcileCardioForSlowSegments(true);
      renderMealsTab();
      renderShoppingTab();
      renderWorkoutTab();
      renderTrackerTab();
      if (statusEl) {
        statusEl.textContent = `Przywrócono dane z kopii (${restoredCount} sekcji).`;
      }
    } catch {
      if (statusEl) {
        statusEl.textContent = 'Nieprawidłowy plik kopii zapasowej.';
      }
    }
    e.target.value = '';
  };
  reader.readAsText(file);
});

document.getElementById('reset-cardio-btn').addEventListener('click', () => {
  if (!confirm('Wyzerować licznik cardio na nowy tydzień?')) return;
  saveJSON(STORAGE_KEYS.cardio, 0);
  renderTrackerTab();
});

document.getElementById('lock-btn').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEYS.unlocked);
  enteredPin = '';
  reconcileCardioForSlowSegments();
initPinGate();
});

/* ---------- NAVIGATION & REFRESH ---------- */
document.querySelector('.bottom-nav').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-tab]');
  if (!btn) return;
  const tab = btn.dataset.tab;
  activeTab = tab;

  document.querySelectorAll('.bottom-nav .nav-btn').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    if (active) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });

  document.querySelectorAll('.tab-panel').forEach((sec) => {
    sec.hidden = sec.id !== `tab-${tab}`;
  });
  updateHeaderForTab(tab);
  window.scrollTo({ top: 0, behavior: 'instant' });
});

document.getElementById('refresh-btn').addEventListener('click', async () => {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) await reg.update();
    }
  } catch {
    // ignore SW update error
  }
  if (navigator.onLine) {
    window.location.reload();
  } else {
    loadPlan(true);
  }
});

/* ---------- SERVICE WORKER ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

reconcileCardioForSlowSegments();
initPinGate();
