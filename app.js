const PIN_HASH = 'b971f3f5'; // FNV-1a of "pj-pin-v1::<PIN>"
const STORAGE_KEYS = {
  unlocked: 'pj_unlocked_v1',
  eaten: 'pj_eaten_v1',
  shopChecked: 'pj_shop_checked_v1',
  shopCustom: 'pj_shop_custom_v1',
  hideChecked: 'pj_hide_checked_v1',
  water: 'pj_water_v1',
  cardio: 'pj_cardio_v1',
  planVersion: 'pj_plan_version_v1'
};

let planData = null;
let activeDayId = null;
let activeTripId = 'all';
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

    // If a brand new plan version was published, clear old checked meal/shop states
    const prevVer = localStorage.getItem(STORAGE_KEYS.planVersion);
    if (prevVer && prevVer !== planData.version) {
      localStorage.removeItem(STORAGE_KEYS.eaten);
      localStorage.removeItem(STORAGE_KEYS.shopChecked);
    }
    localStorage.setItem(STORAGE_KEYS.planVersion, planData.version);

    document.getElementById('plan-title').textContent = planData.title || 'Plan Jedzenia';
    document.getElementById('plan-subtitle').textContent = planData.subtitle || '';

    // Pick today's matching weekday if present, otherwise first day
    const dayNames = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
    const todayName = dayNames[new Date().getDay()];
    const matched = planData.days.find((d) => d.name.toLowerCase() === todayName.toLowerCase());
    if (!activeDayId || !planData.days.some((d) => d.id === activeDayId)) {
      activeDayId = matched ? matched.id : planData.days[0].id;
    }

    if (planData.shoppingTrips && planData.shoppingTrips.length > 0 && activeTripId === 'all') {
      activeTripId = planData.shoppingTrips[0].id;
    }

    renderMealsTab();
    renderShoppingTab();
    renderTrackerTab();
  } catch (err) {
    document.getElementById('plan-subtitle').textContent = 'Błąd ładowania planu — sprawdź połączenie';
    console.error(err);
  }
}

/* ---------- TAB 1: MEALS ---------- */
function renderMealsTab() {
  if (!planData) return;
  const pillsEl = document.getElementById('day-pills');
  pillsEl.innerHTML = planData.days
    .map(
      (d) => `<button type="button" class="pill-btn ${d.id === activeDayId ? 'active' : ''}" role="tab" aria-selected="${d.id === activeDayId}" data-day="${escapeHTML(d.id)}">${escapeHTML(d.name)}</button>`
    )
    .join('');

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

  document.getElementById('day-summary').innerHTML = `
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

  const listEl = document.getElementById('meals-list');
  listEl.innerHTML = day.meals
    .map((m) => {
      const isEaten = Boolean(eatenMap[m.id]);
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

      return `
        <article class="meal-card ${isEaten ? 'eaten' : ''}">
          <div class="meal-header">
            <label class="meal-check-label" aria-label="Oznacz jako zjedzone: ${escapeHTML(m.title)}">
              <input type="checkbox" data-meal-id="${escapeHTML(m.id)}" ${isEaten ? 'checked' : ''} />
            </label>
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
    })
    .join('');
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

  // Group by category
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
      // Unchecked first, checked at bottom of each group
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

/* ---------- TAB 3: TRACKER ---------- */
function renderTrackerTab() {
  if (!planData) return;
  const targets = planData.targets;

  // Water (per day)
  const waterStore = loadJSON(STORAGE_KEYS.water, {});
  const tKey = todayKey();
  const waterMl = waterStore[tKey] || 0;
  const waterGoal = targets.waterMl || 2500;
  document.getElementById('water-goal-label').textContent = `${(waterGoal / 1000).toFixed(1).replace('.', ',')} L`;
  document.getElementById('water-value').textContent = `${(waterMl / 1000).toFixed(2).replace('.', ',')} L`;
  document.getElementById('water-bar').style.width = `${Math.min(100, Math.round((waterMl / waterGoal) * 100))}%`;

  // Cardio (weekly)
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

document.getElementById('tab-tracker').addEventListener('click', (e) => {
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
