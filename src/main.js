import './styles/main.css';
import PROVINCES from './data/provinces.json';
import RAW_HOTELS from './data/hotels.json';
import {
  GROUPS,
  TIER_META,
  REGION_LABELS,
  FOCUS_PRESETS,
  BRAND_SCOPE,
  getBrandScope,
} from './data/metadata.js';
import { projectChina } from './lib/projection.js';
import { initThemeToggle } from './lib/theme.js';

// =============================================================================
// 1. HYDRATE HOTELS WITH PROJECTED MAP COORDINATES
// =============================================================================
const HOTELS = RAW_HOTELS.map((h, idx) => {
  const [px, py] = projectChina(h.lon, h.lat);
  const freshYear = Math.max(h.openYear, h.renoYear || 0);
  return {
    ...h,
    id: h.id ?? idx + 1,
    px,
    py,
    freshYear,
  };
});

// =============================================================================
// 2. APPLICATION STATE
// =============================================================================
const state = {
  view: 'map',           // 'map' | 'grid' | 'table'
  search: '',
  region: 'all',         // 'all' | 'mainland' | 'hk' | 'macau' | 'taiwan'
  tier: 'all',           // 'all' | 'ultra' | 'luxury' | 'premium'
  groups: new Set(),     // empty = all 7 camps
  brands: new Set(),     // empty = all brands
  freshness: 'all',      // 'all' | 'fresh' | 'new2426' | 'new2123' | 'reno'
  minArea: 0,            // 0 = unlimited, or 30..100
  province: null,        // clicked province on map
  city: null,            // clicked city bubble on map
  sort: 'newest',        // 'newest' | 'area_desc' | 'tier' | 'city'
  tableSort: { key: 'freshYear', dir: 'desc' },
  brandsExpanded: false,
  mapMode: 'cluster',    // 'cluster' | 'pins'
  activeFocus: 'all',
  vb: { ...FOCUS_PRESETS.all.vb },
  selectedHotelId: null,
};

// =============================================================================
// 3. UTILITIES & FILTER ENGINE
// =============================================================================
const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function isHotelFresh(h) {
  return h.openYear >= 2023 || (h.renoYear !== null && h.renoYear >= 2022);
}

function matchesFreshness(h, mode) {
  if (mode === 'all') return true;
  if (mode === 'fresh') return isHotelFresh(h);
  if (mode === 'new2426') return h.openYear >= 2024;
  if (mode === 'new2123') return h.openYear >= 2021 && h.openYear <= 2023;
  if (mode === 'reno') return h.renoYear !== null && h.renoYear >= 2020;
  return true;
}

function getStatusBadge(h) {
  if (h.openYear >= 2024) return { text: `${h.openYear} 新开`, kind: 'new' };
  if (h.renoYear && h.renoYear >= 2022) return { text: `${h.renoYear} 翻新焕新`, kind: 'reno' };
  if (h.openYear >= 2021) return { text: `${h.openYear} 次新`, kind: 'subnew' };
  if (h.renoYear && h.renoYear >= 2020) return { text: `${h.renoYear} 翻新`, kind: 'reno' };
  return null;
}

function filterHotels({ ignoreGroups = false, ignoreBrands = false, ignoreGeo = false } = {}) {
  const tokens = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return HOTELS.filter((h) => {
    if (!ignoreGroups && state.groups.size > 0 && !state.groups.has(h.group)) return false;
    if (!ignoreBrands && state.brands.size > 0 && !state.brands.has(h.brand)) return false;
    if (state.region !== 'all' && h.region !== state.region) return false;
    if (state.tier === 'ultra' && h.tier !== 'ultra') return false;
    if (state.tier !== 'all' && state.tier !== 'ultra' && TIER_META[h.tier].groupKey !== state.tier) return false;
    if (!matchesFreshness(h, state.freshness)) return false;
    if (state.minArea > 0 && h.baseArea < state.minArea) return false;
    if (!ignoreGeo && state.province && h.province !== state.province) return false;
    if (!ignoreGeo && state.city && h.city !== state.city) return false;
    if (tokens.length) {
      const hay = `${h.name} ${h.en} ${h.brand} ${GROUPS[h.group].name} ${h.province} ${h.city} ${h.district} ${h.highlights}`.toLowerCase();
      if (!tokens.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
}

function sortHotels(list) {
  const arr = list.slice();
  if (state.view === 'table') {
    const { key, dir } = state.tableSort;
    const m = dir === 'asc' ? 1 : -1;
    arr.sort((a, b) => {
      if (key === 'tier') return (TIER_META[a.tier].rank - TIER_META[b.tier].rank) * m;
      if (typeof a[key] === 'number') return (a[key] - b[key]) * m;
      return String(a[key]).localeCompare(String(b[key]), 'zh-CN') * m;
    });
    return arr;
  }
  if (state.sort === 'newest') {
    arr.sort((a, b) => (b.freshYear - a.freshYear) || (b.openYear - a.openYear) || (b.baseArea - a.baseArea));
  } else if (state.sort === 'area_desc') {
    arr.sort((a, b) => (b.baseArea - a.baseArea) || (b.maxArea - a.maxArea) || (b.freshYear - a.freshYear));
  } else if (state.sort === 'tier') {
    arr.sort((a, b) => (TIER_META[a.tier].rank - TIER_META[b.tier].rank) || (b.freshYear - a.freshYear) || (b.baseArea - a.baseArea));
  } else if (state.sort === 'city') {
    arr.sort((a, b) => a.province.localeCompare(b.province, 'zh-CN') || a.city.localeCompare(b.city, 'zh-CN') || (TIER_META[a.tier].rank - TIER_META[b.tier].rank));
  }
  return arr;
}

function countActiveFilters() {
  let n = 0;
  if (state.search.trim()) n++;
  if (state.region !== 'all') n++;
  if (state.tier !== 'all') n++;
  if (state.groups.size > 0) n++;
  if (state.brands.size > 0) n++;
  if (state.freshness !== 'all') n++;
  if (state.minArea > 0) n++;
  if (state.province) n++;
  if (state.city) n++;
  return n;
}

// =============================================================================
// 4. RENDERING FILTER CONTROLS & KPIs
// =============================================================================
function styleToggleBtn(btn, active) {
  if (active) {
    btn.style.backgroundColor = 'var(--primary)';
    btn.style.color = 'var(--primary-foreground)';
    btn.style.borderColor = 'var(--primary)';
  } else {
    btn.style.backgroundColor = 'var(--content)';
    btn.style.color = 'var(--foreground)';
    btn.style.borderColor = 'var(--border)';
  }
}

function renderFilters(filtered) {
  document.querySelectorAll('.view-tab').forEach((btn) => {
    const active = btn.dataset.view === state.view;
    btn.style.backgroundColor = active ? 'var(--primary)' : 'transparent';
    btn.style.color = active ? 'var(--primary-foreground)' : 'var(--muted-foreground)';
  });

  document.querySelectorAll('.region-btn').forEach((b) => styleToggleBtn(b, b.dataset.region === state.region));
  document.querySelectorAll('.tier-btn').forEach((b) => styleToggleBtn(b, b.dataset.tier === state.tier));
  document.querySelectorAll('.fresh-btn').forEach((b) => styleToggleBtn(b, b.dataset.fresh === state.freshness));
  document.querySelectorAll('.area-btn').forEach((b) => styleToggleBtn(b, Number(b.dataset.area) === state.minArea));

  document.getElementById('areaSlider').value = state.minArea;
  document.getElementById('areaReadout').textContent = state.minArea > 0 ? `≥${state.minArea}㎡` : '不限';

  styleToggleBtn(document.getElementById('mobileQuick50'), state.minArea >= 50);
  styleToggleBtn(document.getElementById('mobileQuickFresh'), state.freshness === 'fresh');
  const activeCnt = countActiveFilters();
  const mbBadge = document.getElementById('mobileFilterBadge');
  if (activeCnt > 0) {
    mbBadge.textContent = activeCnt;
    mbBadge.classList.remove('hidden');
  } else {
    mbBadge.classList.add('hidden');
  }

  const resetBtn = document.getElementById('resetBtn');
  resetBtn.style.borderColor = activeCnt > 0 ? 'var(--primary)' : 'var(--border)';
  resetBtn.style.color = activeCnt > 0 ? 'var(--foreground)' : 'var(--muted-foreground)';

  // Group Chips
  const baseForGroups = filterHotels({ ignoreGroups: true, ignoreBrands: true });
  const groupCounts = {};
  Object.keys(GROUPS).forEach((k) => { groupCounts[k] = 0; });
  baseForGroups.forEach((h) => { groupCounts[h.group]++; });

  const gContainer = document.getElementById('groupChips');
  const allGroupActive = state.groups.size === 0;
  let gHtml = `<button type="button" data-group="all" class="group-chip chip-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border" style="background:${allGroupActive ? 'var(--primary)' : 'var(--content)'};color:${allGroupActive ? 'var(--primary-foreground)' : 'var(--foreground)'};border-color:${allGroupActive ? 'var(--primary)' : 'var(--border)'};">全部 7 大阵营 <span class="font-mono opacity-80">${baseForGroups.length}</span></button>`;

  Object.values(GROUPS).forEach((g) => {
    if (g.id === 'indep_intl') {
      gHtml += `<span class="hidden sm:inline-block w-px h-4 bg-[var(--border)] mx-0.5" aria-hidden="true"></span>`;
    }
    const active = state.groups.has(g.id);
    gHtml += `
      <button type="button" data-group="${g.id}" class="group-chip chip-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border"
        style="background:${active ? 'var(--primary)' : 'var(--content)'};color:${active ? 'var(--primary-foreground)' : 'var(--foreground)'};border-color:${active ? 'var(--primary)' : 'var(--border)'};">
        <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${g.color};${active ? 'box-shadow:0 0 0 1.5px var(--primary-foreground);' : ''}"></span>
        <span>${esc(g.name)}</span>
        <span class="font-mono opacity-80">${groupCounts[g.id]}</span>
      </button>`;
  });
  gContainer.innerHTML = gHtml;

  // Brand Chips
  const baseForBrands = filterHotels({ ignoreBrands: true });
  const brandMap = new Map();
  baseForBrands.forEach((h) => {
    if (!brandMap.has(h.brand)) {
      brandMap.set(h.brand, { brand: h.brand, group: h.group, tier: h.tier, count: 0 });
    }
    brandMap.get(h.brand).count++;
  });
  state.brands.forEach((bName) => {
    if (!brandMap.has(bName)) {
      const sample = HOTELS.find((x) => x.brand === bName);
      if (sample) brandMap.set(bName, { brand: bName, group: sample.group, tier: sample.tier, count: 0 });
    }
  });

  const brandList = Array.from(brandMap.values()).sort(
    (a, b) =>
      (TIER_META[a.tier].rank - TIER_META[b.tier].rank) ||
      (b.count - a.count) ||
      a.brand.localeCompare(b.brand, 'zh-CN')
  );

  const maxVisible = state.brandsExpanded ? brandList.length : 18;
  const shownBrands = brandList.slice(0, maxVisible);
  const toggleExpandBtn = document.getElementById('toggleBrandsExpand');
  if (brandList.length > 18) {
    toggleExpandBtn.classList.remove('hidden');
    toggleExpandBtn.textContent = state.brandsExpanded ? '收起品牌' : `展开全部 (${brandList.length})`;
  } else {
    toggleExpandBtn.classList.add('hidden');
  }

  document.getElementById('clearBrandsBtn').classList.toggle('hidden', state.brands.size === 0);
  document.getElementById('brandSelectionHint').textContent = state.brands.size > 0
    ? `已选 ${state.brands.size} 个品牌`
    : `共 ${brandList.length} 个核心品牌（点击多选）`;

  const bContainer = document.getElementById('brandChips');
  bContainer.innerHTML = shownBrands.map((b) => {
    const active = state.brands.has(b.brand);
    const isTop = b.tier === 'ultra';
    const scope = getBrandScope(b.brand);
    const isFull = scope.type === 'full';
    const scopeLabel = isFull ? '全量' : '精选';
    const scopeStyle = active
      ? 'border-color:var(--primary-foreground);color:var(--primary-foreground);opacity:0.9;'
      : (isFull
          ? 'border-color:var(--success);color:var(--success);'
          : 'border-color:var(--border);color:var(--muted-foreground);');
    const tip = `${b.brand}（${scopeLabel} · 大中华区在营${scope.marketTotal}）：${scope.note}`;
    return `
      <button type="button" data-brand="${esc(b.brand)}" title="${esc(tip)}" class="brand-chip chip-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border"
        style="background:${active ? 'var(--primary)' : 'var(--content)'};color:${active ? 'var(--primary-foreground)' : 'var(--foreground)'};border-color:${active ? 'var(--primary)' : 'var(--border)'};">
        <span class="w-2 h-2 rounded-full shrink-0" style="background:${GROUPS[b.group].color};"></span>
        <span>${esc(b.brand)}</span>
        ${isTop ? `<span class="text-xs opacity-80" title="顶奢品牌">★</span>` : ''}
        <span class="font-mono opacity-75">${b.count}</span>
        <span class="px-1 rounded border text-xs leading-tight" style="${scopeStyle}">${scopeLabel}</span>
      </button>`;
  }).join('');

  // Contextual Brand / City Coverage Notice Banner
  const scopeBanner = document.getElementById('brandScopeBanner');
  const noticeParts = [];
  const inspectedBrands = new Set(state.brands);
  const qLower = state.search.trim().toLowerCase();
  if (qLower) {
    Object.keys(BRAND_SCOPE).forEach((bName) => {
      if (qLower.includes(bName.toLowerCase())) inspectedBrands.add(bName);
    });
  }
  inspectedBrands.forEach((bName) => {
    const sc = getBrandScope(bName);
    const badge = sc.type === 'full'
      ? `<span class="px-1 rounded border text-xs mr-1" style="border-color:var(--success);color:var(--success);">全量</span>`
      : `<span class="px-1 rounded border border-[var(--border)] text-xs mr-1 text-[var(--muted-foreground)]">精选</span>`;
    noticeParts.push(`<div>${badge}<strong class="text-[var(--foreground)] font-medium">${esc(bName)}</strong>（大中华区在营${esc(sc.marketTotal)}）：${esc(sc.note)}</div>`);
  });
  if (state.city === '上海' || state.province === '上海' || qLower.includes('上海')) {
    noticeParts.push(`<div><span class="px-1 rounded border text-xs mr-1" style="border-color:var(--success);color:var(--success);">上海顶奢/奢华全量</span><strong class="text-[var(--foreground)] font-medium">上海地区说明</strong>：五大集团全部「顶奢 + 奢华·超五星」(39 家) + 独立国际顶奢(养云安缦、浦东文华东方、建业里嘉佩乐、上海半岛、上海居舍共 5 家) + 本土顶奢(上海中心J酒店、上海璞丽、朱家角安麓共 3 家) 合计 47 家核心超五星/顶奢已全面收录；标准国际五星为代表旗舰精选。</div>`);
  }
  if (noticeParts.length > 0) {
    scopeBanner.innerHTML = noticeParts.join('');
    scopeBanner.classList.remove('hidden');
  } else {
    scopeBanner.classList.add('hidden');
    scopeBanner.innerHTML = '';
  }

  // Active Geographic Filter Bar
  const geoBar = document.getElementById('activeGeoBar');
  const geoTags = document.getElementById('activeGeoTags');
  if (state.province || state.city) {
    geoBar.classList.remove('hidden');
    let tags = '';
    if (state.province) {
      tags += `<button type="button" id="clearProvTag" class="cursor-pointer inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs">省份：${esc(state.province)} <span>×</span></button>`;
    }
    if (state.city) {
      tags += `<button type="button" id="clearCityTag" class="cursor-pointer inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] text-xs">城市：${esc(state.city)} <span>×</span></button>`;
    }
    geoTags.innerHTML = tags;
  } else {
    geoBar.classList.add('hidden');
  }

  // KPI Metrics
  const cities = new Set(filtered.map((h) => h.city));
  const ultraCnt = filtered.filter((h) => h.tier === 'ultra').length;
  const luxCnt = filtered.filter((h) => TIER_META[h.tier].groupKey === 'luxury').length;
  const freshCnt = filtered.filter(isHotelFresh).length;
  const over50Cnt = filtered.filter((h) => h.baseArea >= 50).length;
  const avgArea = filtered.length ? Math.round(filtered.reduce((s, h) => s + h.baseArea, 0) / filtered.length) : 0;
  const hmtCnt = filtered.filter((h) => h.region !== 'mainland').length;

  document.getElementById('kpiTotal').textContent = filtered.length;
  document.getElementById('kpiTotalSub').textContent = `/ ${HOTELS.length} 家`;
  const kpiLuxEl = document.getElementById('kpiLuxuryTag');
  kpiLuxEl.textContent = state.tier === 'ultra' ? `顶奢 ★ ${ultraCnt}` : `超五星 ${luxCnt}`;
  kpiLuxEl.title = `含顶奢 ${ultraCnt} 家、奢华·超五星 ${luxCnt - ultraCnt} 家（合计超五星及以上 ${luxCnt} 家）`;
  document.getElementById('kpiCities').textContent = cities.size;
  document.getElementById('kpiRegionSub').textContent = `港澳台 ${hmtCnt} 家`;
  document.getElementById('kpiAvgArea').textContent = avgArea;
  document.getElementById('kpiOver50').textContent = `≥50㎡: ${over50Cnt} 家`;
  document.getElementById('kpiFresh').textContent = freshCnt;
  document.getElementById('kpiFreshShare').textContent = filtered.length ? `${Math.round((freshCnt * 100) / filtered.length)}%` : '0%';
}

// =============================================================================
// 5. INTERACTIVE SVG MAP ENGINE (Zoom, Pan, Choropleth, City Cluster & Pins)
// =============================================================================
let vbAnimId = null;
let currentFiltered = [];

function setSvgViewBox(vb) {
  state.vb = vb;
  document.getElementById('chinaSvg').setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
}

function animateViewBox(target) {
  if (vbAnimId) cancelAnimationFrame(vbAnimId);
  const start = { ...state.vb };
  const t0 = performance.now();
  const dur = 280;
  function step(now) {
    const p = Math.min(1, (now - t0) / dur);
    const ease = 1 - Math.pow(1 - p, 3);
    setSvgViewBox({
      x: start.x + (target.x - start.x) * ease,
      y: start.y + (target.y - start.y) * ease,
      w: start.w + (target.w - start.w) * ease,
      h: start.h + (target.h - start.h) * ease,
    });
    renderMapMarkers(currentFiltered);
    if (p < 1) vbAnimId = requestAnimationFrame(step);
  }
  vbAnimId = requestAnimationFrame(step);
}

function initMapBase() {
  const pLayer = document.getElementById('provincesLayer');
  pLayer.innerHTML = PROVINCES.map((p) => `
    <path class="province-path" data-prov="${esc(p.n)}" d="${p.d}"
      fill="var(--card)" stroke="var(--border)" stroke-width="0.9" vector-effect="non-scaling-stroke" />
    <path class="province-tint" data-prov-tint="${esc(p.n)}" d="${p.d}"
      fill="var(--primary)" fill-opacity="0" pointer-events="none" />
  `).join('');

  const labelLayer = document.getElementById('labelsLayer');
  const skipSmallLabels = new Set(['天津', '澳门']);
  labelLayer.innerHTML = PROVINCES.filter((p) => !skipSmallLabels.has(p.n)).map((p) => `
    <text data-prov-label="${esc(p.n)}" x="${p.cx}" y="${p.cy}" text-anchor="middle" dominant-baseline="central"
      font-size="12" fill="var(--muted-foreground)" fill-opacity="0.65">${esc(p.n)}</text>
  `).join('');

  document.getElementById('mapLegendGroups').innerHTML = Object.values(GROUPS).map((g) => `
    <span class="inline-flex items-center gap-1.5">
      <span class="inline-block w-2.5 h-2.5 rounded-full" style="background:${g.color};"></span>
      <span>${esc(g.short)}</span>
    </span>
  `).join('');
}

function updateMapFocusButtons() {
  document.querySelectorAll('.focus-btn').forEach((b) => styleToggleBtn(b, b.dataset.focus === state.activeFocus));
  document.querySelectorAll('.map-mode-btn').forEach((b) => {
    const active = b.dataset.mode === state.mapMode;
    b.style.backgroundColor = active ? 'var(--primary)' : 'transparent';
    b.style.color = active ? 'var(--primary-foreground)' : 'var(--muted-foreground)';
  });
}

function renderMapChoropleth() {
  const mapPool = filterHotels({ ignoreGeo: true });
  const provCounts = {};
  mapPool.forEach((h) => { provCounts[h.province] = (provCounts[h.province] || 0) + 1; });
  const maxCnt = Math.max(1, ...Object.values(provCounts));

  document.querySelectorAll('.province-tint').forEach((el) => {
    const pName = el.dataset.provTint;
    const cnt = provCounts[pName] || 0;
    const isSelected = state.province === pName;
    const opacity = isSelected ? 0.34 : (cnt > 0 ? 0.05 + 0.19 * Math.sqrt(cnt / maxCnt) : 0);
    el.setAttribute('fill-opacity', opacity.toFixed(3));
  });
  document.querySelectorAll('.province-path').forEach((el) => {
    const isSelected = state.province === el.dataset.prov;
    el.setAttribute('stroke', isSelected ? 'var(--primary)' : 'var(--border)');
    el.setAttribute('stroke-width', isSelected ? '1.8' : '0.9');
  });
}

function renderMapMarkers(filtered) {
  const mLayer = document.getElementById('markersLayer');
  const scaleFactor = state.vb.w / 910;
  const k = Math.max(0.16, Math.pow(scaleFactor, 0.72));

  const lblSize = Math.max(12.5 * scaleFactor, 2.4);
  document.querySelectorAll('#labelsLayer text').forEach((t) => {
    t.setAttribute('font-size', lblSize.toFixed(2));
    t.setAttribute('fill-opacity', scaleFactor < 0.35 ? '0.45' : '0.62');
  });

  if (!filtered.length) {
    mLayer.innerHTML = '';
    return;
  }

  if (state.mapMode === 'cluster') {
    const cityMap = new Map();
    filtered.forEach((h) => {
      if (!cityMap.has(h.city)) {
        cityMap.set(h.city, { city: h.city, province: h.province, items: [], sumX: 0, sumY: 0, groups: {} });
      }
      const c = cityMap.get(h.city);
      c.items.push(h);
      c.sumX += h.px;
      c.sumY += h.py;
      c.groups[h.group] = (c.groups[h.group] || 0) + 1;
    });

    const clusters = Array.from(cityMap.values()).sort((a, b) => a.items.length - b.items.length);
    let html = '';

    clusters.forEach((c) => {
      const cx = c.sumX / c.items.length;
      const cy = c.sumY / c.items.length;
      const cnt = c.items.length;
      const baseR = (cnt === 1 ? 6.8 : Math.min(18.5, 8.6 + Math.sqrt(cnt) * 2.4)) * k;
      const hasFresh = c.items.some(isHotelFresh);
      const hasUltra = c.items.some((x) => x.tier === 'ultra');
      const domGroup = Object.entries(c.groups).sort((a, b) => b[1] - a[1])[0][0];
      const fill = GROUPS[domGroup].color;
      const isSelectedCity = state.city === c.city;

      const groupEntries = Object.entries(c.groups);
      let ringSvg = '';
      if (groupEntries.length > 1) {
        const circ = 2 * Math.PI * (baseR + 1.4 * k);
        let offset = 0;
        groupEntries.forEach(([gid, gcnt]) => {
          const len = (gcnt / cnt) * circ;
          ringSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(baseR + 1.4 * k).toFixed(2)}" fill="none" stroke="${GROUPS[gid].color}" stroke-width="${(1.8 * k).toFixed(2)}" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" />`;
          offset += len;
        });
      } else if (hasUltra) {
        ringSvg = `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(baseR + 1.5 * k).toFixed(2)}" fill="none" stroke="var(--warning)" stroke-width="${(1.4 * k).toFixed(2)}" stroke-opacity="0.9"/>`;
      }

      html += `
        <g class="marker-group city-marker" data-city="${esc(c.city)}">
          ${isSelectedCity ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(baseR + 4.5 * k).toFixed(2)}" fill="var(--primary)" fill-opacity="0.22" stroke="var(--primary)" stroke-width="${(1.4 * k).toFixed(2)}"/>` : ''}
          ${ringSvg}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${baseR.toFixed(2)}" fill="${fill}" fill-opacity="0.92" stroke="var(--card)" stroke-width="${(1.3 * k).toFixed(2)}" />
          ${cnt > 1 ? `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${(baseR * 0.96).toFixed(2)}" font-weight="700" fill="var(--card)" pointer-events="none">${cnt}</text>` : ''}
          ${hasFresh ? `<circle cx="${(cx + baseR * 0.72).toFixed(1)}" cy="${(cy - baseR * 0.72).toFixed(1)}" r="${(2.6 * k).toFixed(2)}" fill="var(--success)" stroke="var(--card)" stroke-width="${(0.9 * k).toFixed(2)}" />` : ''}
        </g>`;
    });
    mLayer.innerHTML = html;
  } else {
    const cityBuckets = new Map();
    filtered.forEach((h) => {
      const key = `${Math.round(h.px / 3)}_${Math.round(h.py / 3)}`;
      if (!cityBuckets.has(key)) cityBuckets.set(key, []);
      cityBuckets.get(key).push(h);
    });

    const pinR = 5.4 * k;
    let html = '';
    cityBuckets.forEach((list) => {
      list.sort((a, b) => TIER_META[a.tier].rank - TIER_META[b.tier].rank);
      list.forEach((h, i) => {
        let x = h.px;
        let y = h.py;
        if (list.length > 1 && i > 0) {
          const angle = i * 2.39996;
          const dist = (3.6 + Math.sqrt(i) * 4.4) * k;
          x += Math.cos(angle) * dist;
          y += Math.sin(angle) * dist;
        }
        const gColor = GROUPS[h.group].color;
        const isUltra = h.tier === 'ultra';
        const fresh = isHotelFresh(h);
        const selected = state.selectedHotelId === h.id;
        html += `
          <g class="marker-group hotel-pin" data-id="${h.id}">
            ${selected ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pinR * 2.1).toFixed(2)}" fill="var(--primary)" fill-opacity="0.24" stroke="var(--primary)" stroke-width="${(1.3 * k).toFixed(2)}"/>` : ''}
            ${isUltra ? `<circle class="marker-ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pinR + 1.7 * k).toFixed(2)}" fill="none" stroke="var(--warning)" stroke-width="${(1.4 * k).toFixed(2)}" stroke-opacity="0.9"/>` : ''}
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pinR.toFixed(2)}" fill="${gColor}" stroke="var(--card)" stroke-width="${(1.2 * k).toFixed(2)}" />
            ${fresh ? `<circle cx="${(x + pinR * 0.72).toFixed(1)}" cy="${(y - pinR * 0.72).toFixed(1)}" r="${(2.1 * k).toFixed(2)}" fill="var(--success)" stroke="var(--card)" stroke-width="${(0.7 * k).toFixed(2)}" />` : ''}
          </g>`;
      });
    });
    mLayer.innerHTML = html;
  }
}

// =============================================================================
// 6. SIDE LIST, CARD GRID, TABLE & DETAIL MODAL RENDERERS
// =============================================================================
function renderBadgeHtml(h) {
  const g = GROUPS[h.group];
  const st = getStatusBadge(h);
  const tierCls = h.tier === 'ultra'
    ? 'border-[var(--warning)] text-[var(--warning)] bg-[var(--content)]'
    : (h.tier === 'luxury' ? 'border-[var(--border)] text-[var(--foreground)] bg-[var(--content)]' : 'border-[var(--border)] text-[var(--muted-foreground)] bg-[var(--content)]');
  let out = `
    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[var(--content)] border border-[var(--border)] text-[var(--foreground)]">
      <span class="w-2 h-2 rounded-full" style="background:${g.color};"></span>
      ${esc(h.brand)}
    </span>
    <span class="px-1.5 py-0.5 rounded-md text-xs border ${tierCls}">${TIER_META[h.tier].label}</span>`;
  if (st) {
    const stColor = st.kind === 'new' ? 'var(--success)' : (st.kind === 'reno' ? 'var(--link)' : 'var(--muted-foreground)');
    out += `<span class="px-1.5 py-0.5 rounded-md text-xs font-medium border bg-[var(--content)]" style="color:${stColor};border-color:${stColor};">${esc(st.text)}</span>`;
  }
  return out;
}

function renderSideList(sorted) {
  document.getElementById('sideListCount').textContent = `(${sorted.length})`;
  const ctx = state.city
    ? `${state.province} · ${state.city}`
    : (state.province ? `${state.province}` : (state.region !== 'all' ? REGION_LABELS[state.region] : '大中华区全景'));
  document.getElementById('sideListContext').textContent = ctx;

  const el = document.getElementById('sideHotelList');
  if (!sorted.length) {
    el.innerHTML = `<div class="p-8 text-center text-xs text-[var(--muted-foreground)]">当前筛选无结果</div>`;
    return;
  }
  el.innerHTML = sorted.map((h) => {
    const g = GROUPS[h.group];
    const st = getStatusBadge(h);
    const isSel = state.selectedHotelId === h.id;
    return `
      <button type="button" data-hotel-id="${h.id}"
        class="hotel-item-trigger cursor-pointer w-full text-left px-3.5 py-2.5 hover:bg-[var(--content)] transition flex items-start justify-between gap-2.5 ${isSel ? 'bg-[var(--content)]' : ''}">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 mb-0.5">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${g.color};"></span>
            <span class="text-xs font-medium text-[var(--foreground)] truncate">${esc(h.name)}</span>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--muted-foreground)]">
            <span>${esc(h.city)} · ${esc(h.district)}</span>
            <span>·</span>
            <span>${esc(h.brand)}</span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">${h.baseArea}㎡起</span>
            <span class="text-xs text-[var(--muted-foreground)]">${h.openYear}开${h.renoYear ? ` / ${h.renoYear}翻新` : ''}</span>
            ${st ? `<span class="text-xs font-medium" style="color:${st.kind === 'new' ? 'var(--success)' : 'var(--link)'};">${esc(st.text)}</span>` : ''}
          </div>
        </div>
        <span class="text-xs px-1.5 py-0.5 rounded border border-[var(--border)] text-[var(--muted-foreground)] shrink-0 mt-0.5">${h.tier === 'ultra' ? '顶奢' : (h.tier === 'luxury' ? '奢华' : '五星')}</span>
      </button>`;
  }).join('');
}

function renderGrid(sorted) {
  const grid = document.getElementById('hotelGrid');
  grid.innerHTML = sorted.map((h) => {
    const g = GROUPS[h.group];
    return `
      <article data-hotel-id="${h.id}"
        class="hotel-item-trigger cursor-pointer bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] rounded-xl p-3.5 flex flex-col justify-between gap-3 transition">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center gap-1.5">
            ${renderBadgeHtml(h)}
          </div>
          <div>
            <h3 class="text-sm font-semibold text-[var(--foreground)] leading-snug">${esc(h.name)}</h3>
            <div class="text-xs text-[var(--muted-foreground)] mt-0.5 flex items-center justify-between gap-2">
              <span class="truncate">${esc(h.province === h.city ? h.city : `${h.province} · ${h.city}`)} · ${esc(h.district)}</span>
              <span class="shrink-0">${esc(g.short)}</span>
            </div>
          </div>
          <p class="text-xs text-[var(--muted-foreground)] leading-relaxed line-clamp-2">${esc(h.highlights)}</p>
        </div>

        <div class="pt-2.5 border-t border-[var(--card-border)] grid grid-cols-3 gap-2 text-xs">
          <div>
            <div class="text-[var(--muted-foreground)]">基础房面积</div>
            <div class="font-mono tabular-nums font-semibold text-[var(--foreground)] mt-0.5">${h.baseArea} ㎡起</div>
          </div>
          <div>
            <div class="text-[var(--muted-foreground)]">房型上限</div>
            <div class="font-mono tabular-nums text-[var(--foreground)] mt-0.5">至 ${h.maxArea} ㎡</div>
          </div>
          <div class="text-right">
            <div class="text-[var(--muted-foreground)]">开业 / 翻新</div>
            <div class="font-mono tabular-nums text-[var(--foreground)] mt-0.5">${h.openYear}${h.renoYear ? `/${String(h.renoYear).slice(2)}新` : ''}</div>
          </div>
        </div>
      </article>`;
  }).join('');
}

function renderTable(sorted) {
  document.querySelectorAll('th[data-tsort]').forEach((th) => {
    const baseLabel = th.dataset.baseLabel || th.textContent.replace(/[▲▼\s]+$/g, '');
    th.dataset.baseLabel = baseLabel;
    if (th.dataset.tsort === state.tableSort.key) {
      th.textContent = `${baseLabel} ${state.tableSort.dir === 'asc' ? '▲' : '▼'}`;
      th.style.color = 'var(--foreground)';
    } else {
      th.textContent = baseLabel;
      th.style.color = '';
    }
  });
  const tbody = document.getElementById('hotelTableBody');
  tbody.innerHTML = sorted.map((h) => {
    const g = GROUPS[h.group];
    const st = getStatusBadge(h);
    return `
      <tr data-hotel-id="${h.id}" class="hotel-item-trigger cursor-pointer hover:bg-[var(--content)] transition">
        <td class="py-2.5 px-3 font-medium text-[var(--foreground)] whitespace-nowrap">
          <div>${esc(h.name)}</div>
          <div class="text-xs font-normal text-[var(--muted-foreground)]">${esc(h.district)}</div>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full" style="background:${g.color};"></span>
            <span>${esc(g.short)}</span>
          </span>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap text-[var(--foreground)]">${esc(h.brand)}</td>
        <td class="py-2.5 px-3 whitespace-nowrap">
          <span class="px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--content)]"
            style="${h.tier === 'ultra' ? 'color:var(--warning);border-color:var(--warning);' : ''}">
            ${TIER_META[h.tier].label}
          </span>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap text-[var(--foreground)]">${esc(h.province === h.city ? h.city : `${h.province} · ${h.city}`)}</td>
        <td class="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums font-semibold text-[var(--foreground)]">
          ${h.baseArea} ㎡ <span class="font-normal text-[var(--muted-foreground)]">/ ${h.maxArea}</span>
        </td>
        <td class="py-2.5 px-3 whitespace-nowrap text-right font-mono tabular-nums text-[var(--muted-foreground)]">${h.rooms}</td>
        <td class="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
          <span>${h.openYear}开</span>
          ${h.renoYear ? `<span class="ml-1" style="color:var(--link);">${h.renoYear}翻新</span>` : ''}
          ${st && st.kind === 'new' ? `<span class="ml-1 font-sans font-medium" style="color:var(--success);">新开</span>` : ''}
        </td>
        <td class="py-2.5 px-3 text-[var(--muted-foreground)] max-w-[280px] truncate" title="${esc(h.highlights)}">${esc(h.highlights)}</td>
      </tr>`;
  }).join('');
}

function openHotelDetail(id) {
  const h = HOTELS.find((x) => x.id === id);
  if (!h) return;
  state.selectedHotelId = id;
  const g = GROUPS[h.group];
  document.getElementById('detailBadges').innerHTML = renderBadgeHtml(h);
  document.getElementById('detailTitle').textContent = h.name;
  document.getElementById('detailEn').textContent = h.en;

  const areaPct = Math.min(100, Math.round((h.baseArea / 110) * 100));
  const sameCity = HOTELS.filter((x) => x.city === h.city && x.id !== h.id)
    .sort((a, b) => TIER_META[a.tier].rank - TIER_META[b.tier].rank)
    .slice(0, 6);

  document.getElementById('detailBody').innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5">
        <div class="text-[var(--muted-foreground)]">基础房面积</div>
        <div class="text-base font-semibold font-mono tabular-nums text-[var(--foreground)] mt-0.5">${h.baseArea} ㎡起</div>
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5">
        <div class="text-[var(--muted-foreground)]">套房 / 别墅上限</div>
        <div class="text-base font-semibold font-mono tabular-nums text-[var(--foreground)] mt-0.5">${h.maxArea} ㎡</div>
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5">
        <div class="text-[var(--muted-foreground)]">开业 / 翻新</div>
        <div class="text-sm font-semibold font-mono tabular-nums text-[var(--foreground)] mt-1">${h.openYear} 年${h.renoYear ? ` / ${h.renoYear} 焕新` : ''}</div>
      </div>
      <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-2.5">
        <div class="text-[var(--muted-foreground)]">客房总数</div>
        <div class="text-base font-semibold font-mono tabular-nums text-[var(--foreground)] mt-0.5">${h.rooms} 间</div>
      </div>
    </div>

    <div class="rounded-lg bg-[var(--content)] border border-[var(--card-border)] p-3 space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="text-[var(--muted-foreground)]">基础房空间尺度标尺（对比 50㎡ 宽奢线）</span>
        <span class="font-mono font-medium ${h.baseArea >= 50 ? 'text-[var(--success)]' : 'text-[var(--foreground)]'}">${h.baseArea >= 50 ? '达到 ≥50㎡ 宽奢标准' : `基础房 ${h.baseArea}㎡`}</span>
      </div>
      <div class="relative h-2.5 rounded-full bg-[var(--border)] overflow-hidden">
        <div class="h-full rounded-full" style="width:${areaPct}%;background:${g.color};"></div>
        <div class="absolute top-0 bottom-0 w-0.5 bg-[var(--foreground)]" style="left:${Math.round((50 / 110) * 100)}%;" title="50㎡ 基准线"></div>
      </div>
      <div class="flex justify-between text-xs text-[var(--muted-foreground)] font-mono">
        <span>30㎡</span><span>50㎡ 宽奢线</span><span>80㎡</span><span>110㎡+</span>
      </div>
    </div>

    <div class="space-y-1.5">
      <div class="font-medium text-[var(--foreground)]">位置与集团归属</div>
      <div class="text-[var(--muted-foreground)] leading-relaxed">
        所属阵营：<span class="text-[var(--foreground)] font-medium">${esc(g.name)}（${esc(g.en)}）</span> · 区域：<span class="text-[var(--foreground)]">${REGION_LABELS[h.region]} / ${esc(h.province)} / ${esc(h.city)}（${esc(h.district)}）</span>
      </div>
    </div>

    <div class="space-y-1.5">
      <div class="font-medium text-[var(--foreground)]">标志性亮点</div>
      <p class="text-[var(--foreground)] leading-relaxed bg-[var(--content)] border border-[var(--card-border)] rounded-lg p-3">${esc(h.highlights)}</p>
    </div>

    ${sameCity.length ? `
      <div class="space-y-2">
        <div class="font-medium text-[var(--foreground)]">同城其他收录高星代表（${esc(h.city)}）</div>
        <div class="flex flex-wrap gap-1.5">
          ${sameCity.map((x) => `
            <button type="button" data-jump-hotel="${x.id}"
              class="jump-hotel-btn cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--content)] border border-[var(--border)] hover:border-[var(--primary)] text-xs text-[var(--foreground)] transition">
              <span class="w-2 h-2 rounded-full" style="background:${GROUPS[x.group].color};"></span>
              <span>${esc(x.name)}</span>
              <span class="font-mono text-[var(--muted-foreground)]">${x.baseArea}㎡</span>
            </button>`).join('')}
        </div>
      </div>` : ''}
  `;

  document.getElementById('detailLocateBtn').dataset.id = String(h.id);
  document.getElementById('detailModal').classList.remove('hidden');
  if (state.view === 'map') renderMapMarkers(currentFiltered);
}

function closeHotelDetail() {
  document.getElementById('detailModal').classList.add('hidden');
}

// =============================================================================
// 7. MASTER RENDER PIPELINE
// =============================================================================
function renderAll() {
  const filtered = filterHotels();
  const sorted = sortHotels(filtered);
  currentFiltered = sorted;

  renderFilters(sorted);
  updateMapFocusButtons();

  const isEmpty = sorted.length === 0;
  document.getElementById('emptyState').classList.toggle('hidden', !isEmpty);
  document.getElementById('viewMap').classList.toggle('hidden', state.view !== 'map');
  document.getElementById('viewGrid').classList.toggle('hidden', state.view !== 'grid' || isEmpty);
  document.getElementById('viewTable').classList.toggle('hidden', state.view !== 'table' || isEmpty);

  if (state.view === 'map') {
    document.getElementById('emptyState').classList.add('hidden');
    renderMapChoropleth();
    renderMapMarkers(sorted);
    renderSideList(sorted);
  } else if (state.view === 'grid') {
    renderGrid(sorted);
  } else {
    renderTable(sorted);
  }
}

// =============================================================================
// 8. EVENT LISTENERS & MAP INTERACTIONS
// =============================================================================
function resetAllFilters() {
  state.search = '';
  state.region = 'all';
  state.tier = 'all';
  state.groups.clear();
  state.brands.clear();
  state.freshness = 'all';
  state.minArea = 0;
  state.province = null;
  state.city = null;
  state.selectedHotelId = null;
  document.getElementById('searchInput').value = '';
  document.getElementById('mobileSearchInput').value = '';
  state.activeFocus = 'all';
  animateViewBox(FOCUS_PRESETS.all.vb);
  renderAll();
}

function bindEvents() {
  document.querySelectorAll('.view-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      renderAll();
    });
  });

  document.getElementById('mobileFilterToggle').addEventListener('click', () => {
    const panel = document.getElementById('filterPanel');
    const quick = document.getElementById('mobileQuickBar');
    const open = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !open);
    quick.classList.toggle('hidden', open);
  });

  const handleSearch = (val) => {
    state.search = val;
    document.getElementById('searchInput').value = val;
    document.getElementById('mobileSearchInput').value = val;
    renderAll();
  };
  document.getElementById('searchInput').addEventListener('input', (e) => handleSearch(e.target.value));
  document.getElementById('mobileSearchInput').addEventListener('input', (e) => handleSearch(e.target.value));

  document.getElementById('mobileQuick50').addEventListener('click', () => {
    state.minArea = state.minArea >= 50 ? 0 : 50;
    renderAll();
  });
  document.getElementById('mobileQuickFresh').addEventListener('click', () => {
    state.freshness = state.freshness === 'fresh' ? 'all' : 'fresh';
    renderAll();
  });

  document.querySelectorAll('.region-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.region = btn.dataset.region;
      state.province = null;
      state.city = null;
      if (state.region === 'hk' || state.region === 'macau') {
        state.activeFocus = 'gba';
        animateViewBox(FOCUS_PRESETS.gba.vb);
      } else if (state.region === 'taiwan') {
        state.activeFocus = 'taiwan';
        animateViewBox(FOCUS_PRESETS.taiwan.vb);
      } else if (state.region === 'all' || state.region === 'mainland') {
        state.activeFocus = 'all';
        animateViewBox(FOCUS_PRESETS.all.vb);
      }
      renderAll();
    });
  });

  document.querySelectorAll('.tier-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tier = btn.dataset.tier;
      renderAll();
    });
  });

  document.querySelectorAll('.fresh-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.freshness = btn.dataset.fresh;
      renderAll();
    });
  });

  document.querySelectorAll('.area-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.minArea = Number(btn.dataset.area);
      renderAll();
    });
  });
  document.getElementById('areaSlider').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.minArea = val < 30 && val > 0 ? 30 : val;
    renderAll();
  });

  document.getElementById('sortSelect').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderAll();
  });
  document.getElementById('resetBtn').addEventListener('click', resetAllFilters);
  document.getElementById('emptyResetBtn').addEventListener('click', resetAllFilters);

  document.getElementById('groupChips').addEventListener('click', (e) => {
    const btn = e.target.closest('.group-chip');
    if (!btn) return;
    const g = btn.dataset.group;
    if (g === 'all') {
      state.groups.clear();
    } else if (state.groups.has(g)) {
      state.groups.delete(g);
    } else {
      state.groups.add(g);
    }
    if (state.groups.size > 0 && state.brands.size > 0) {
      Array.from(state.brands).forEach((bName) => {
        const sample = HOTELS.find((x) => x.brand === bName);
        if (sample && !state.groups.has(sample.group)) state.brands.delete(bName);
      });
    }
    renderAll();
  });

  document.getElementById('brandChips').addEventListener('click', (e) => {
    const btn = e.target.closest('.brand-chip');
    if (!btn) return;
    const b = btn.dataset.brand;
    if (state.brands.has(b)) state.brands.delete(b);
    else state.brands.add(b);
    renderAll();
  });
  document.getElementById('clearBrandsBtn').addEventListener('click', () => {
    state.brands.clear();
    renderAll();
  });
  document.getElementById('toggleBrandsExpand').addEventListener('click', () => {
    state.brandsExpanded = !state.brandsExpanded;
    renderFilters(currentFiltered);
  });

  document.getElementById('activeGeoTags').addEventListener('click', (e) => {
    if (e.target.closest('#clearProvTag')) {
      state.province = null;
      state.city = null;
      renderAll();
    }
    if (e.target.closest('#clearCityTag')) {
      state.city = null;
      renderAll();
    }
  });

  document.querySelectorAll('th[data-tsort]').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.tsort;
      if (state.tableSort.key === key) {
        state.tableSort.dir = state.tableSort.dir === 'asc' ? 'desc' : 'asc';
      } else {
        state.tableSort = {
          key,
          dir: (key === 'baseArea' || key === 'rooms' || key === 'freshYear') ? 'desc' : 'asc',
        };
      }
      renderAll();
    });
  });

  document.getElementById('app').addEventListener('click', (e) => {
    const trigger = e.target.closest('.hotel-item-trigger');
    if (trigger) {
      openHotelDetail(Number(trigger.dataset.hotelId));
    }
  });

  document.getElementById('closeModalBtn').addEventListener('click', closeHotelDetail);
  document.getElementById('closeModalBtn2').addEventListener('click', closeHotelDetail);
  document.getElementById('detailModal').addEventListener('click', (e) => {
    if (e.target.id === 'detailModal') closeHotelDetail();
    const jump = e.target.closest('.jump-hotel-btn');
    if (jump) openHotelDetail(Number(jump.dataset.jumpHotel));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeHotelDetail();
  });
  document.getElementById('detailLocateBtn').addEventListener('click', (e) => {
    const id = Number(e.currentTarget.dataset.id);
    const h = HOTELS.find((x) => x.id === id);
    if (!h) return;
    closeHotelDetail();
    state.view = 'map';
    state.mapMode = 'pins';
    state.activeFocus = '';
    state.selectedHotelId = id;
    renderAll();
    const w = 135;
    const hh = 108;
    animateViewBox({ x: h.px - w / 2, y: h.py - hh / 2, w, h: hh });
  });

  document.getElementById('mapFocusBtns').addEventListener('click', (e) => {
    const btn = e.target.closest('.focus-btn');
    if (!btn) return;
    const key = btn.dataset.focus;
    state.activeFocus = key;
    if (key !== 'all') {
      state.mapMode = 'pins';
    }
    animateViewBox(FOCUS_PRESETS[key].vb);
    updateMapFocusButtons();
  });

  document.querySelectorAll('.map-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapMode = btn.dataset.mode;
      updateMapFocusButtons();
      renderMapMarkers(currentFiltered);
    });
  });

  const zoomBy = (factor) => {
    state.activeFocus = '';
    const nw = Math.max(55, Math.min(910, state.vb.w * factor));
    const nh = nw * (730 / 910);
    const cx = state.vb.x + state.vb.w / 2;
    const cy = state.vb.y + state.vb.h / 2;
    animateViewBox({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh });
    updateMapFocusButtons();
  };
  document.getElementById('zoomInBtn').addEventListener('click', () => zoomBy(0.65));
  document.getElementById('zoomOutBtn').addEventListener('click', () => zoomBy(1.5));
  document.getElementById('zoomResetBtn').addEventListener('click', () => {
    state.activeFocus = 'all';
    state.province = null;
    state.city = null;
    animateViewBox(FOCUS_PRESETS.all.vb);
    renderAll();
  });

  const svg = document.getElementById('chinaSvg');
  const wrap = document.getElementById('mapWrap');
  const tooltip = document.getElementById('mapTooltip');
  let dragging = false;
  let moved = false;
  let startPt = null;
  let startVb = null;

  function clientToSvg(cx, cy) {
    const rect = svg.getBoundingClientRect();
    return {
      x: state.vb.x + ((cx - rect.left) / rect.width) * state.vb.w,
      y: state.vb.y + ((cy - rect.top) / rect.height) * state.vb.h,
    };
  }

  function positionTooltip(lx, ly, rect) {
    tooltip.classList.remove('hidden');
    const tw = tooltip.offsetWidth || 220;
    const th = tooltip.offsetHeight || 72;
    const left = lx + 14 + tw > rect.width ? Math.max(8, lx - tw - 14) : lx + 14;
    const top = ly + 14 + th > rect.height ? Math.max(8, ly - th - 14) : ly + 14;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.18 : 0.84;
      const nw = Math.max(50, Math.min(910, state.vb.w * factor));
      const nh = nw * (730 / 910);
      const rect = svg.getBoundingClientRect();
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      const pt = clientToSvg(e.clientX, e.clientY);
      state.activeFocus = '';
      setSvgViewBox({ x: pt.x - rx * nw, y: pt.y - ry * nh, w: nw, h: nh });
      updateMapFocusButtons();
      renderMapMarkers(currentFiltered);
    },
    { passive: false }
  );

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    startPt = { x: e.clientX, y: e.clientY };
    startVb = { ...state.vb };
    svg.setPointerCapture(e.pointerId);
  });

  svg.addEventListener('pointermove', (e) => {
    if (dragging) {
      const dx = e.clientX - startPt.x;
      const dy = e.clientY - startPt.y;
      if (Math.hypot(dx, dy) > 4) moved = true;
      if (moved) {
        const rect = svg.getBoundingClientRect();
        setSvgViewBox({
          x: startVb.x - (dx / rect.width) * startVb.w,
          y: startVb.y - (dy / rect.height) * startVb.h,
          w: startVb.w,
          h: startVb.h,
        });
        tooltip.classList.add('hidden');
        return;
      }
    }

    const target = e.target;
    const pin = target.closest('.hotel-pin');
    const cityMarker = target.closest('.city-marker');
    const prov = target.closest('.province-path');
    const rect = wrap.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (pin) {
      const h = HOTELS.find((x) => x.id === Number(pin.dataset.id));
      if (h) {
        const g = GROUPS[h.group];
        const st = getStatusBadge(h);
        tooltip.innerHTML = `
          <div class="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${g.color};"></span>
            <span>${esc(h.name)}</span>
          </div>
          <div class="text-[var(--muted-foreground)] mt-0.5">${esc(g.short)} · ${esc(h.brand)} · ${TIER_META[h.tier].label}</div>
          <div class="mt-1 flex items-center gap-2 font-mono text-[var(--foreground)]">
            <span>${h.baseArea}㎡起</span>
            <span>·</span>
            <span>${h.openYear}开${h.renoYear ? `/${h.renoYear}翻新` : ''}</span>
            ${st ? `<span style="color:${st.kind === 'new' ? 'var(--success)' : 'var(--link)'};">${esc(st.text)}</span>` : ''}
          </div>
          <div class="text-[var(--muted-foreground)] mt-1">点击查看完整档案</div>`;
        positionTooltip(lx, ly, rect);
        return;
      }
    } else if (cityMarker) {
      const cityName = cityMarker.dataset.city;
      const items = currentFiltered.filter((h) => h.city === cityName);
      const freshCnt = items.filter(isHotelFresh).length;
      const maxArea = Math.max(...items.map((x) => x.baseArea));
      const topSample = items.slice(0, 3).map((x) => x.name).join('、');
      tooltip.innerHTML = `
        <div class="font-semibold text-[var(--foreground)]">${esc(cityName)} · ${items.length} 家匹配酒店</div>
        <div class="text-[var(--muted-foreground)] mt-0.5">基础房最高 ${maxArea}㎡起${freshCnt ? ` · 含 ${freshCnt} 家新开/焕新` : ''}</div>
        <div class="text-[var(--muted-foreground)] mt-1 leading-snug">${esc(topSample)}${items.length > 3 ? ' 等' : ''}</div>
        <div class="mt-1 font-medium text-[var(--link)]">点击聚焦该城市并展开清单</div>`;
      positionTooltip(lx, ly, rect);
      return;
    } else if (prov) {
      const pName = prov.dataset.prov;
      const cnt = filterHotels({ ignoreGeo: true }).filter((h) => h.province === pName).length;
      tooltip.innerHTML = `
        <div class="font-semibold text-[var(--foreground)]">${esc(pName)}</div>
        <div class="text-[var(--muted-foreground)] mt-0.5">${cnt > 0 ? `当前条件下命中 ${cnt} 家酒店 · 点击筛选` : '当前条件下暂无命中酒店'}</div>`;
      positionTooltip(lx, ly, rect);
      return;
    }
    tooltip.classList.add('hidden');
  });

  svg.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    svg.releasePointerCapture(e.pointerId);
    if (moved) return;

    const target = e.target;
    const pin = target.closest('.hotel-pin');
    const cityMarker = target.closest('.city-marker');
    const prov = target.closest('.province-path');

    if (pin) {
      openHotelDetail(Number(pin.dataset.id));
    } else if (cityMarker) {
      const cityName = cityMarker.dataset.city;
      if (state.city === cityName) {
        state.city = null;
      } else {
        state.city = cityName;
        const sample = currentFiltered.find((x) => x.city === cityName);
        if (sample) {
          state.province = sample.province;
          if (state.vb.w > 220) {
            const w = 185;
            const hh = 148;
            state.activeFocus = '';
            state.mapMode = 'pins';
            animateViewBox({ x: sample.px - w / 2, y: sample.py - hh / 2, w, h: hh });
          }
        }
      }
      renderAll();
    } else if (prov) {
      const pName = prov.dataset.prov;
      if (state.province === pName && !state.city) {
        state.province = null;
      } else {
        state.province = pName;
        state.city = null;
      }
      renderAll();
    }
  });

  svg.addEventListener('pointerleave', () => {
    tooltip.classList.add('hidden');
  });
}

// =============================================================================
// 9. BOOTSTRAP
// =============================================================================
initThemeToggle();
initMapBase();
bindEvents();
renderAll();
