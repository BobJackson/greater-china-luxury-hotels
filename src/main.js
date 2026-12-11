import './styles/main.css';
import PROVINCES from './data/provinces.json';
import RAW_HOTELS from './data/hotels.json';
import HOTEL_IMAGES from './data/hotel-images.json';
import {
  GROUPS,
  TIER_META,
  REGION_LABELS,
  STAY_TYPES,
  THEMES,
  FOCUS_PRESETS,
  BRAND_SCOPE,
  getBrandScope,
} from './data/metadata.js';
import { projectChina } from './lib/projection.js';
import { initThemeToggle } from './lib/theme.js';

const ASSET_BASE = import.meta.env.BASE_URL || './';
function resolveAssetUrl(relPath) {
  if (!relPath) return '';
  if (/^https?:\/\//i.test(relPath)) return relPath;
  return `${ASSET_BASE}${relPath.replace(/^\/+/, '')}`;
}

// =============================================================================
// 1. HYDRATE HOTELS WITH PROJECTED MAP COORDINATES & PHOTO GALLERIES
// =============================================================================
function computeUpcomingChronoKey(openYear, expectedOpen) {
  const s = String(expectedOpen || '');
  const monthMatch = s.match(/(\d{4})年(\d{1,2})月/);
  if (monthMatch) {
    return Number(monthMatch[1]) * 100 + Number(monthMatch[2]);
  }
  const y = openYear || 2027;
  if (s.includes('年初') || s.includes('Q1')) return y * 100 + 1.5;
  if (s.includes('春季')) return y * 100 + 3.5;
  if (s.includes('Q2')) return y * 100 + 5;
  if (s.includes('上半年')) return y * 100 + 5.5;
  if (s.includes('年中')) return y * 100 + 6.5;
  if (s.includes('Q3')) return y * 100 + 8;
  if (s.includes('下半年')) return y * 100 + 9.5;
  if (s.includes('Q4')) return y * 100 + 11;
  if (s.includes('年底')) return y * 100 + 12.2;
  return y * 100 + 12.8;
}

const HOTELS = RAW_HOTELS.map((h, idx) => {
  const id = h.id ?? idx + 1;
  const [px, py] = projectChina(h.lon, h.lat);
  const status = h.status === 'upcoming' ? 'upcoming' : 'open';
  const isUpcoming = status === 'upcoming';
  const expectedOpen = h.expectedOpen || '';
  const freshYear = Math.max(h.openYear, h.renoYear || 0);
  const upcomingChrono = isUpcoming ? computeUpcomingChronoKey(h.openYear, expectedOpen) : 999999;
  const media = HOTEL_IMAGES[String(id)];
  const gallery = (media?.gallery || []).map((item, i) => ({
    url: resolveAssetUrl(item.src),
    src: item.src,
    caption: item.caption || '',
    w: item.w || 0,
    h: item.h || 0,
    index: i,
  }));
  const cover = media?.cover ? resolveAssetUrl(media.cover) : (gallery[0]?.url || '');
  const stayType = STAY_TYPES[h.stayType] ? h.stayType : 'urban';
  const themes = Array.isArray(h.themes) ? h.themes.filter((t) => Boolean(THEMES[t])) : [];
  return {
    ...h,
    id,
    status,
    isUpcoming,
    expectedOpen,
    upcomingChrono,
    stayType,
    themes,
    px,
    py,
    freshYear,
    cover,
    gallery,
  };
});

// =============================================================================
// 2. APPLICATION STATE
// =============================================================================
const state = {
  view: 'map',           // 'map' | 'grid' | 'table'
  search: '',
  status: 'all',         // 'all' | 'open' | 'upcoming'
  stayType: 'all',       // 'all' | 'resort_all' | 'resort' | 'urban_resort' | 'urban'
  themes: new Set(),     // empty = all; non-empty = AND intersection
  region: 'all',         // 'all' | 'mainland' | 'hk' | 'macau' | 'taiwan'
  tier: 'all',           // 'all' | 'ultra' | 'luxury' | 'premium'
  groups: new Set(),     // empty = all 7 camps
  brands: new Set(),     // empty = all brands
  freshness: 'all',      // 'all' | 'fresh' | 'new2426' | 'new2123' | 'reno'
  minArea: 0,            // 0 = unlimited, or 30..100
  province: null,        // clicked province on map
  city: null,            // clicked city bubble on map
  sort: 'newest',        // 'newest' | 'upcoming' | 'area_desc' | 'tier' | 'city'
  tableSort: { key: 'freshYear', dir: 'desc' },
  brandsExpanded: false,
  mapMode: 'cluster',    // 'cluster' | 'pins'
  activeFocus: 'all',
  vb: { ...FOCUS_PRESETS.all.vb },
  selectedHotelId: null,
  detailHotelId: null,
  galleryIndex: 0,
  lightboxOpen: false,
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
  if (h.isUpcoming) return false;
  return h.openYear >= 2023 || (h.renoYear !== null && h.renoYear >= 2022);
}

function matchesFreshness(h, mode) {
  if (mode === 'all') return true;
  if (h.isUpcoming) return false;
  if (mode === 'fresh') return isHotelFresh(h);
  if (mode === 'new2426') return h.openYear >= 2024;
  if (mode === 'new2123') return h.openYear >= 2021 && h.openYear <= 2023;
  if (mode === 'reno') return h.renoYear !== null && h.renoYear >= 2020;
  return true;
}

function getStatusBadge(h) {
  if (h.isUpcoming) {
    return { text: h.expectedOpen ? `预计 ${h.expectedOpen}` : '即将开业', kind: 'upcoming' };
  }
  if (h.openYear >= 2024) return { text: `${h.openYear} 新开`, kind: 'new' };
  if (h.renoYear && h.renoYear >= 2022) return { text: `${h.renoYear} 翻新焕新`, kind: 'reno' };
  if (h.openYear >= 2021) return { text: `${h.openYear} 次新`, kind: 'subnew' };
  if (h.renoYear && h.renoYear >= 2020) return { text: `${h.renoYear} 翻新`, kind: 'reno' };
  return null;
}

function getStatusColor(kind) {
  if (kind === 'upcoming') return 'var(--upcoming)';
  if (kind === 'new') return 'var(--success)';
  if (kind === 'reno') return 'var(--link)';
  return 'var(--muted-foreground)';
}

const THEME_ICONS = {
  hotspring: '<path d="M8 10c0-1.5 1-2 1-3.5S8 4.5 8 3M12 10c0-1.5 1-2 1-3.5S12 4.5 12 3M16 10c0-1.5 1-2 1-3.5S16 4.5 16 3"/><path d="M4 14h16a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/>',
  ski: '<path d="M12 2v20M4.93 7.5l14.14 9M19.07 7.5L4.93 16.5"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  beach: '<path d="M2 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="M12 14V5"/><path d="M12 5a7 7 0 0 1 6.5 4.5H5.5A7 7 0 0 1 12 5z"/>',
  mountain: '<path d="M3 19l6.5-11 4.5 7 3-4.5L21 19H3z"/>',
  lake: '<path d="M2 13c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="M2 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="M7 9a5 5 0 0 1 10 0"/>',
  family: '<circle cx="9" cy="7" r="2.5"/><path d="M4 19v-1a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v1"/><circle cx="17" cy="9.5" r="2"/><path d="M16 14.5a3.5 3.5 0 0 1 4 3.5v1"/>',
  heritage: '<path d="M3 10h18M5 10v8M10 10v8M14 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5z"/>',
};

function renderThemeIconSvg(themeId, cls = 'w-3.5 h-3.5 shrink-0', color = '') {
  const paths = THEME_ICONS[themeId] || '';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="${color || 'currentColor'}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function matchesStayType(h, mode) {
  if (mode === 'all') return true;
  if (mode === 'resort_all') return h.stayType === 'resort' || h.stayType === 'urban_resort';
  return h.stayType === mode;
}

function filterHotels({
  ignoreStatus = false,
  ignoreStayType = false,
  ignoreThemes = false,
  ignoreGroups = false,
  ignoreBrands = false,
  ignoreGeo = false,
} = {}) {
  const tokens = state.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return HOTELS.filter((h) => {
    if (!ignoreStatus) {
      if (state.status === 'open' && h.isUpcoming) return false;
      if (state.status === 'upcoming' && !h.isUpcoming) return false;
    }
    if (!ignoreStayType && !matchesStayType(h, state.stayType)) return false;
    if (!ignoreThemes && state.themes.size > 0) {
      for (const t of state.themes) {
        if (!h.themes.includes(t)) return false;
      }
    }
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
      const statusWords = h.isUpcoming ? `即将开业 筹开 预告 ${h.expectedOpen}` : '在营';
      const stayMeta = STAY_TYPES[h.stayType];
      const stayWords = `${stayMeta.label} ${stayMeta.short} ${h.stayType !== 'urban' ? '度假酒店 度假村' : '商务 城市酒店'}`;
      const themeWords = h.themes.map((t) => `${THEMES[t].label} ${THEMES[t].keywords}`).join(' ');
      const hay = `${h.name} ${h.en} ${h.brand} ${GROUPS[h.group].name} ${h.province} ${h.city} ${h.district} ${h.highlights} ${statusWords} ${stayWords} ${themeWords}`.toLowerCase();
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
      if (key === 'freshYear') {
        const av = a.isUpcoming ? a.openYear + 0.5 : a.freshYear;
        const bv = b.isUpcoming ? b.openYear + 0.5 : b.freshYear;
        return ((av - bv) || (b.upcomingChrono - a.upcomingChrono)) * m;
      }
      if (typeof a[key] === 'number') return (a[key] - b[key]) * m;
      return String(a[key]).localeCompare(String(b[key]), 'zh-CN') * m;
    });
    return arr;
  }
  if (state.sort === 'upcoming') {
    arr.sort(
      (a, b) =>
        (Number(b.isUpcoming) - Number(a.isUpcoming)) ||
        (a.isUpcoming && b.isUpcoming
          ? (a.upcomingChrono - b.upcomingChrono) || (TIER_META[a.tier].rank - TIER_META[b.tier].rank) || (b.baseArea - a.baseArea)
          : (b.freshYear - a.freshYear) || (b.openYear - a.openYear) || (b.baseArea - a.baseArea))
    );
  } else if (state.sort === 'newest') {
    if (state.status === 'upcoming') {
      arr.sort((a, b) => (a.upcomingChrono - b.upcomingChrono) || (TIER_META[a.tier].rank - TIER_META[b.tier].rank) || (b.baseArea - a.baseArea));
    } else {
      arr.sort((a, b) => (b.freshYear - a.freshYear) || (Number(b.isUpcoming) - Number(a.isUpcoming)) || (b.openYear - a.openYear) || (b.baseArea - a.baseArea));
    }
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
  if (state.status !== 'all') n++;
  if (state.stayType !== 'all') n++;
  if (state.themes.size > 0) n++;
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

  // Opening Status Tabs + live counts
  const baseForStatus = filterHotels({ ignoreStatus: true });
  const statusCounts = {
    all: baseForStatus.length,
    open: baseForStatus.filter((h) => !h.isUpcoming).length,
    upcoming: baseForStatus.filter((h) => h.isUpcoming).length,
  };
  document.querySelectorAll('.status-btn').forEach((b) => {
    const key = b.dataset.status;
    const active = key === state.status;
    styleToggleBtn(b, active);
    if (!active && key === 'upcoming') {
      b.style.borderColor = 'var(--upcoming)';
      b.style.backgroundColor = 'var(--upcoming-soft)';
    }
    const countEl = b.querySelector('[data-status-count]');
    if (countEl) countEl.textContent = statusCounts[key] ?? 0;
  });

  // StayType Tabs + live counts
  const baseForStay = filterHotels({ ignoreStayType: true });
  const stayCounts = {
    all: baseForStay.length,
    resort_all: baseForStay.filter((h) => h.stayType === 'resort' || h.stayType === 'urban_resort').length,
    resort: baseForStay.filter((h) => h.stayType === 'resort').length,
    urban_resort: baseForStay.filter((h) => h.stayType === 'urban_resort').length,
    urban: baseForStay.filter((h) => h.stayType === 'urban').length,
  };
  document.querySelectorAll('.stay-btn').forEach((b) => {
    const key = b.dataset.stay;
    const active = key === state.stayType;
    styleToggleBtn(b, active);
    const countEl = b.querySelector('[data-stay-count]');
    if (countEl) countEl.textContent = stayCounts[key] ?? 0;
  });

  // Specialty Theme Chips (AND intersection multi-select with live faceted counts)
  const baseForThemes = filterHotels({ ignoreThemes: true });
  const tContainer = document.getElementById('themeChips');
  tContainer.innerHTML = Object.values(THEMES).map((t) => {
    const active = state.themes.has(t.id);
    const count = state.themes.size === 0
      ? baseForThemes.filter((h) => h.themes.includes(t.id)).length
      : (active ? filtered.length : filtered.filter((h) => h.themes.includes(t.id)).length);
    const dimmed = !active && count === 0;
    const tip = active
      ? `已选「${t.label}」（当前同时满足 ${count} 家），点击取消`
      : (count === 0
          ? `当前筛选条件下暂无同时满足「${t.label}」的酒店`
          : `${t.label}（${t.desc}）：${state.themes.size > 0 ? `叠加后命中 ${count} 家` : `命中 ${count} 家`}`);
    return `
      <button type="button" data-theme="${t.id}" title="${esc(tip)}"
        class="theme-chip chip-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border whitespace-nowrap"
        style="background:${active ? 'var(--primary)' : 'var(--content)'};color:${active ? 'var(--primary-foreground)' : 'var(--foreground)'};border-color:${active ? 'var(--primary)' : 'var(--border)'};${dimmed ? 'opacity:0.46;' : ''}">
        ${renderThemeIconSvg(t.id, 'w-3.5 h-3.5 shrink-0', active ? 'currentColor' : t.color)}
        <span>${esc(t.label)}</span>
        <span class="font-mono opacity-80">${count}</span>
        ${active ? '<span class="opacity-80 ml-0.5 leading-none">×</span>' : ''}
      </button>`;
  }).join('');

  document.getElementById('clearThemesBtn').classList.toggle('hidden', state.themes.size === 0);
  const themeHintEl = document.getElementById('themeHint');
  if (state.themes.size === 0) {
    themeHintEl.textContent = '可多选，同时满足';
  } else if (state.themes.size === 1) {
    themeHintEl.textContent = '已选 1 项 · 可再选求交集';
  } else {
    themeHintEl.textContent = `已选 ${state.themes.size} 项（同时满足）`;
  }

  document.querySelectorAll('.region-btn').forEach((b) => styleToggleBtn(b, b.dataset.region === state.region));
  document.querySelectorAll('.tier-btn').forEach((b) => styleToggleBtn(b, b.dataset.tier === state.tier));
  document.querySelectorAll('.fresh-btn').forEach((b) => styleToggleBtn(b, b.dataset.fresh === state.freshness));
  document.querySelectorAll('.area-btn').forEach((b) => styleToggleBtn(b, Number(b.dataset.area) === state.minArea));

  document.getElementById('areaSlider').value = state.minArea;
  document.getElementById('areaReadout').textContent = state.minArea > 0 ? `≥${state.minArea}㎡` : '不限';

  styleToggleBtn(document.getElementById('mobileQuickResort'), state.stayType === 'resort_all' || state.stayType === 'resort');
  styleToggleBtn(document.getElementById('mobileQuickHotspring'), state.themes.has('hotspring'));
  styleToggleBtn(document.getElementById('mobileQuickSki'), state.themes.has('ski'));
  const mbUpcomingBtn = document.getElementById('mobileQuickUpcoming');
  styleToggleBtn(mbUpcomingBtn, state.status === 'upcoming');
  if (state.status !== 'upcoming') {
    mbUpcomingBtn.style.borderColor = 'var(--upcoming)';
    mbUpcomingBtn.style.color = 'var(--upcoming)';
  }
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
    noticeParts.push(`<div><span class="px-1 rounded border text-xs mr-1" style="border-color:var(--success);color:var(--success);">上海顶奢/奢华全量</span><strong class="text-[var(--foreground)] font-medium">上海地区说明</strong>：在营五大集团全部「顶奢 + 奢华·超五星」(39 家) + 独立国际顶奢(养云安缦、浦东文华东方、建业里嘉佩乐、上海半岛、上海居舍共 5 家) + 本土顶奢(上海中心J酒店、上海璞丽、朱家角安麓共 3 家) 合计 47 家核心超五星/顶奢已全面收录；另同步追踪上海 2027 年筹开旗舰（四季、金桥瑞吉、浦西艾迪逊、外滩丽世、天安千树凯悦臻选、浦东机场洲际等）。</div>`);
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
  const upcomingCnt = filtered.filter((h) => h.isUpcoming).length;
  const upcoming2026Cnt = filtered.filter((h) => h.isUpcoming && h.openYear === 2026).length;
  const upcoming2027Cnt = filtered.filter((h) => h.isUpcoming && h.openYear === 2027).length;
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

  const kpiFreshLabel = document.getElementById('kpiFreshLabel');
  const kpiFreshEl = document.getElementById('kpiFresh');
  const kpiFreshShareEl = document.getElementById('kpiFreshShare');
  const kpiUpcomingPill = document.getElementById('kpiUpcomingPill');

  if (state.status === 'upcoming') {
    kpiFreshLabel.textContent = '即将开业';
    kpiFreshEl.textContent = upcomingCnt;
    kpiFreshShareEl.classList.add('hidden');
    kpiUpcomingPill.classList.remove('hidden');
    kpiUpcomingPill.textContent = `26底 ${upcoming2026Cnt} · 27年 ${upcoming2027Cnt}`;
  } else {
    kpiFreshLabel.textContent = upcomingCnt > 0 ? '新开焕新 / 筹开' : '新开 / 近年焕新';
    kpiFreshEl.textContent = freshCnt;
    kpiFreshShareEl.classList.remove('hidden');
    const openCnt = filtered.length - upcomingCnt;
    kpiFreshShareEl.textContent = openCnt > 0 ? `${Math.round((freshCnt * 100) / openCnt)}%` : '0%';
    if (upcomingCnt > 0) {
      kpiUpcomingPill.classList.remove('hidden');
      kpiUpcomingPill.textContent = `筹开 ${upcomingCnt}`;
    } else {
      kpiUpcomingPill.classList.add('hidden');
    }
  }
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
      const upcomingCnt = c.items.filter((x) => x.isUpcoming).length;
      const hasUpcoming = upcomingCnt > 0;
      const allUpcoming = upcomingCnt === cnt;
      const hasUltra = c.items.some((x) => x.tier === 'ultra');
      const domGroup = Object.entries(c.groups).sort((a, b) => b[1] - a[1])[0][0];
      const fill = GROUPS[domGroup].color;
      const isSelectedCity = state.city === c.city;

      const groupEntries = Object.entries(c.groups);
      let ringSvg = '';
      if (allUpcoming) {
        if (hasUltra) {
          ringSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(baseR + 1.3 * k).toFixed(2)}" fill="none" stroke="var(--warning)" stroke-width="${(1.2 * k).toFixed(2)}" stroke-opacity="0.88"/>`;
        }
        ringSvg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(baseR + (hasUltra ? 2.9 : 1.9) * k).toFixed(2)}" fill="none" stroke="var(--upcoming)" stroke-width="${(1.5 * k).toFixed(2)}" stroke-dasharray="${(2.8 * k).toFixed(2)} ${(1.8 * k).toFixed(2)}" stroke-opacity="0.95"/>`;
      } else if (groupEntries.length > 1) {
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
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${baseR.toFixed(2)}" fill="${fill}" fill-opacity="${allUpcoming ? '0.86' : '0.92'}" stroke="var(--card)" stroke-width="${(1.3 * k).toFixed(2)}" />
          ${cnt > 1 ? `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${(baseR * 0.96).toFixed(2)}" font-weight="700" fill="var(--card)" pointer-events="none">${cnt}</text>` : ''}
          ${hasFresh ? `<circle cx="${(cx + baseR * 0.72).toFixed(1)}" cy="${(cy - baseR * 0.72).toFixed(1)}" r="${(2.6 * k).toFixed(2)}" fill="var(--success)" stroke="var(--card)" stroke-width="${(0.9 * k).toFixed(2)}" />` : ''}
          ${hasUpcoming ? `<circle cx="${(cx + baseR * 0.72).toFixed(1)}" cy="${(allUpcoming && !hasFresh ? cy - baseR * 0.72 : cy + baseR * 0.72).toFixed(1)}" r="${(2.5 * k).toFixed(2)}" fill="var(--upcoming)" stroke="var(--card)" stroke-width="${(0.9 * k).toFixed(2)}" />` : ''}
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
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        let x = h.px;
        let y = h.py;
        if (list.length > 1 && i > 0) {
          const angle = i * 2.39996;
          const dist = (5.4 + Math.sqrt(i) * 4.8) * k;
          x += Math.cos(angle) * dist;
          y += Math.sin(angle) * dist;
        }
        const gColor = GROUPS[h.group].color;
        const isUltra = h.tier === 'ultra';
        const fresh = isHotelFresh(h);
        const upcoming = h.isUpcoming;
        const selected = state.selectedHotelId === h.id;
        html += `
          <g class="marker-group hotel-pin" data-id="${h.id}">
            ${selected ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pinR * 2.1).toFixed(2)}" fill="var(--primary)" fill-opacity="0.24" stroke="var(--primary)" stroke-width="${(1.3 * k).toFixed(2)}"/>` : ''}
            ${isUltra ? `<circle class="marker-ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pinR + (upcoming ? 1.2 : 1.7) * k).toFixed(2)}" fill="none" stroke="var(--warning)" stroke-width="${(1.3 * k).toFixed(2)}" stroke-opacity="0.9"/>` : ''}
            ${upcoming ? `<circle class="marker-ring" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(pinR + (isUltra ? 2.7 : 2.1) * k).toFixed(2)}" fill="none" stroke="var(--upcoming)" stroke-width="${(1.45 * k).toFixed(2)}" stroke-dasharray="${(2.4 * k).toFixed(2)} ${(1.6 * k).toFixed(2)}" stroke-opacity="0.96"/>` : ''}
            <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pinR.toFixed(2)}" fill="${gColor}" fill-opacity="${upcoming ? '0.88' : '1'}" stroke="var(--card)" stroke-width="${(1.2 * k).toFixed(2)}" />
            ${fresh ? `<circle cx="${(x + pinR * 0.72).toFixed(1)}" cy="${(y - pinR * 0.72).toFixed(1)}" r="${(2.1 * k).toFixed(2)}" fill="var(--success)" stroke="var(--card)" stroke-width="${(0.7 * k).toFixed(2)}" />` : ''}
            ${upcoming ? `<circle cx="${(x + pinR * 0.72).toFixed(1)}" cy="${(y - pinR * 0.72).toFixed(1)}" r="${(2.2 * k).toFixed(2)}" fill="var(--upcoming)" stroke="var(--card)" stroke-width="${(0.75 * k).toFixed(2)}" />` : ''}
          </g>`;
      }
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
  if (h.stayType !== 'urban') {
    out += `<span class="px-1.5 py-0.5 rounded-md text-xs border border-[var(--border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]">${esc(STAY_TYPES[h.stayType].label)}</span>`;
  }
  if (st) {
    const stColor = getStatusColor(st.kind);
    const bgStyle = st.kind === 'upcoming' ? 'var(--upcoming-soft)' : 'var(--content)';
    out += `<span class="px-1.5 py-0.5 rounded-md text-xs font-medium border" style="color:${stColor};border-color:${stColor};background:${bgStyle};">${esc(st.text)}</span>`;
  }
  return out;
}

function renderThemePillsHtml(h, { compact = false, clickable = false, max = 99 } = {}) {
  if (!h.themes || !h.themes.length) return '';
  const shown = h.themes.slice(0, max);
  const rest = h.themes.length - shown.length;
  const pills = shown.map((tid) => {
    const t = THEMES[tid];
    if (!t) return '';
    if (clickable) {
      return `
        <button type="button" data-filter-theme="${t.id}" title="${esc(`点击筛选「${t.label}」酒店（${t.desc}）`)}"
          class="detail-theme-filter cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-[var(--content)] border border-[var(--border)] hover:border-[var(--primary)] text-[var(--foreground)] transition">
          ${renderThemeIconSvg(t.id, 'w-3.5 h-3.5 shrink-0', t.color)}
          <span>${esc(t.label)}</span>
        </button>`;
    }
    if (compact) {
      return `
        <span class="inline-flex items-center gap-1 px-1.5 py-px rounded text-[11px] bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--muted-foreground)]">
          <span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:${t.color};"></span>
          <span>${esc(t.short)}</span>
        </span>`;
    }
    return `
      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] bg-[var(--content)] border border-[var(--card-border)] text-[var(--foreground)]">
        ${renderThemeIconSvg(t.id, 'w-3 h-3 shrink-0', t.color)}
        <span>${esc(t.label)}</span>
      </span>`;
  }).join('');
  const more = rest > 0 ? `<span class="text-[11px] text-[var(--muted-foreground)] font-mono">+${rest}</span>` : '';
  return pills + more;
}

function renderFallbackThumb(h, compact = false) {
  const g = GROUPS[h.group];
  const label = esc(h.brand.slice(0, 6));
  return `
    <div class="w-full h-full flex flex-col items-center justify-center text-center px-2 select-none"
      style="background:linear-gradient(135deg, var(--content) 0%, var(--sidebar) 100%);">
      <span class="w-2.5 h-2.5 rounded-full mb-1" style="background:${g.color};"></span>
      ${compact ? '' : `<span class="text-xs font-medium text-[var(--muted-foreground)] truncate max-w-full">${label}</span>`}
    </div>`;
}

function renderSideList(sorted) {
  document.getElementById('sideListCount').textContent = `(${sorted.length})`;
  const geoCtx = state.city
    ? `${state.province} · ${state.city}`
    : (state.province ? `${state.province}` : (state.region !== 'all' ? REGION_LABELS[state.region] : '大中华区全景'));
  const ctxParts = [geoCtx];
  if (state.stayType === 'resort_all') ctxParts.push('度假酒店');
  else if (state.stayType !== 'all') ctxParts.push(STAY_TYPES[state.stayType].label);
  if (state.themes.size > 0) {
    ctxParts.push(Array.from(state.themes).map((t) => THEMES[t].short).join('+'));
  }
  if (state.status === 'upcoming') ctxParts.push('即将开业');
  else if (state.status === 'open') ctxParts.push('仅在营');
  document.getElementById('sideListContext').textContent = ctxParts.join(' · ');

  const el = document.getElementById('sideHotelList');
  if (!sorted.length) {
    el.innerHTML = `<div class="p-8 text-center text-xs text-[var(--muted-foreground)]">当前筛选无结果</div>`;
    return;
  }
  el.innerHTML = sorted.map((h) => {
    const g = GROUPS[h.group];
    const st = getStatusBadge(h);
    const isSel = state.selectedHotelId === h.id;
    const photoCount = h.gallery.length;
    const thumbHtml = h.cover
      ? `<div class="hotel-photo-frame w-[74px] h-[52px] rounded-lg border border-[var(--card-border)] shrink-0 mt-0.5">
          <img src="${esc(h.cover)}" alt="${esc(h.name)}" loading="lazy" decoding="async" class="hotel-photo-img hotel-card-cover-img"
            onerror="this.style.display='none'" />
          ${h.isUpcoming ? `<span class="absolute left-1 top-1 px-1 py-px rounded bg-sky-950/85 text-sky-200 text-[9px] font-medium leading-tight">筹开</span>` : ''}
          ${photoCount > 1 ? `<span class="absolute right-1 bottom-1 px-1 py-px rounded bg-black/65 text-white text-[10px] font-mono leading-tight">${photoCount}图</span>` : ''}
        </div>`
      : `<div class="hotel-photo-frame w-[74px] h-[52px] rounded-lg border border-[var(--card-border)] shrink-0 mt-0.5">${renderFallbackThumb(h, true)}</div>`;

    const metaRowHtml = h.isUpcoming
      ? `<span class="text-xs font-medium" style="color:var(--upcoming);">预计 ${esc(h.expectedOpen)} 开业</span>`
      : `<span class="text-xs text-[var(--muted-foreground)]">${h.openYear}开${h.renoYear ? `/${String(h.renoYear).slice(2)}新` : ''}</span>
         ${st ? `<span class="text-xs font-medium" style="color:${getStatusColor(st.kind)};">${esc(st.text)}</span>` : ''}`;

    return `
      <button type="button" data-hotel-id="${h.id}"
        class="hotel-item-trigger cursor-pointer w-full text-left px-3 py-2.5 hover:bg-[var(--content)] transition flex items-start gap-2.5 ${isSel ? 'bg-[var(--content)]' : ''}">
        ${thumbHtml}
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-1.5 mb-0.5">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="w-2 h-2 rounded-full shrink-0" style="background:${g.color};"></span>
              <span class="text-xs font-medium text-[var(--foreground)] truncate">${esc(h.name)}</span>
            </div>
            <span class="text-[11px] px-1.5 py-px rounded border border-[var(--border)] text-[var(--muted-foreground)] shrink-0">${h.tier === 'ultra' ? '顶奢' : (h.tier === 'luxury' ? '奢华' : '五星')}</span>
          </div>
          <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--muted-foreground)] truncate">
            <span class="truncate">${esc(h.city)} · ${esc(h.brand)}</span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-1.5">
            <span class="text-xs font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--sidebar)] border border-[var(--card-border)] text-[var(--foreground)]">${h.baseArea}㎡起</span>
            ${metaRowHtml}
          </div>
          ${h.themes.length ? `<div class="mt-1 flex flex-wrap items-center gap-1">${renderThemePillsHtml(h, { compact: true, max: 3 })}</div>` : ''}
        </div>
      </button>`;
  }).join('');
}

function renderGrid(sorted) {
  const grid = document.getElementById('hotelGrid');
  grid.innerHTML = sorted.map((h) => {
    const g = GROUPS[h.group];
    const st = getStatusBadge(h);
    const photoCount = h.gallery.length;
    const photoLabel = h.isUpcoming ? `${photoCount} 张效果图` : `${photoCount} 张实景`;
    const coverHtml = h.cover
      ? `<div class="hotel-photo-frame aspect-[16/10] w-full border-b border-[var(--card-border)]">
          <img src="${esc(h.cover)}" alt="${esc(h.name)}" loading="lazy" decoding="async" class="hotel-photo-img hotel-card-cover-img"
            onerror="this.style.display='none'" />
          <div class="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/60 via-black/15 to-transparent"></div>
          <div class="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
            ${h.tier === 'ultra' ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-black/65 text-amber-300 backdrop-blur-xs">顶奢 ★</span>` : ''}
            ${h.isUpcoming
              ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-950/85 text-sky-200 backdrop-blur-xs">即将开业 · ${esc(h.expectedOpen)}</span>`
              : (st && st.kind === 'new' ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-950/75 text-emerald-300 backdrop-blur-xs">${esc(st.text)}</span>` : '')}
          </div>
          ${photoCount > 0 ? `
            <span class="absolute right-2.5 bottom-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/65 text-white text-[11px] font-mono backdrop-blur-xs">
              <svg class="w-3 h-3 opacity-85" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10.5" r="1.5"/><path d="M21 16l-5-5-4 4-2-2-5 5"/></svg>
              <span>${photoLabel}</span>
            </span>` : ''}
        </div>`
      : `<div class="hotel-photo-frame aspect-[16/10] w-full border-b border-[var(--card-border)]">${renderFallbackThumb(h)}</div>`;

    return `
      <article data-hotel-id="${h.id}"
        class="hotel-item-trigger cursor-pointer bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)] rounded-xl overflow-hidden flex flex-col justify-between transition">
        <div>
          ${coverHtml}
          <div class="p-3.5 space-y-2">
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
            ${h.themes.length ? `<div class="flex flex-wrap items-center gap-1 pt-0.5">${renderThemePillsHtml(h)}</div>` : ''}
          </div>
        </div>

        <div class="mx-3.5 mb-3.5 pt-2.5 border-t border-[var(--card-border)] grid grid-cols-3 gap-2 text-xs">
          <div>
            <div class="text-[var(--muted-foreground)]">基础房面积</div>
            <div class="font-mono tabular-nums font-semibold text-[var(--foreground)] mt-0.5">${h.baseArea} ㎡起</div>
          </div>
          <div>
            <div class="text-[var(--muted-foreground)]">房型上限</div>
            <div class="font-mono tabular-nums text-[var(--foreground)] mt-0.5">至 ${h.maxArea} ㎡</div>
          </div>
          <div class="text-right">
            <div class="text-[var(--muted-foreground)]">${h.isUpcoming ? '预计开业' : '开业 / 翻新'}</div>
            ${h.isUpcoming
              ? `<div class="font-medium tabular-nums mt-0.5 truncate" style="color:var(--upcoming);">${esc(h.expectedOpen)}</div>`
              : `<div class="font-mono tabular-nums text-[var(--foreground)] mt-0.5">${h.openYear}${h.renoYear ? `/${String(h.renoYear).slice(2)}新` : ''}</div>`}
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
          <div class="flex items-center gap-1.5">
            <span>${esc(h.name)}</span>
            ${h.isUpcoming ? `<span class="px-1.5 py-px rounded text-[10px] font-medium border" style="color:var(--upcoming);border-color:var(--upcoming);background:var(--upcoming-soft);">筹开</span>` : ''}
          </div>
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
          ${h.isUpcoming
            ? `<span class="font-sans font-medium" style="color:var(--upcoming);">预计 ${esc(h.expectedOpen)}</span>`
            : `<span>${h.openYear}开</span>
               ${h.renoYear ? `<span class="ml-1" style="color:var(--link);">${h.renoYear}翻新</span>` : ''}
               ${st && st.kind === 'new' ? `<span class="ml-1 font-sans font-medium" style="color:var(--success);">新开</span>` : ''}`}
        </td>
        <td class="py-2.5 px-3 text-[var(--muted-foreground)] max-w-[300px]" title="${esc(h.highlights)}">
          ${h.themes.length ? `<div class="flex flex-wrap items-center gap-1 mb-1">${renderThemePillsHtml(h, { compact: true, max: 3 })}</div>` : ''}
          <div class="truncate">${esc(h.highlights)}</div>
        </td>
      </tr>`;
  }).join('');
}

function getActiveDetailHotel() {
  if (!state.detailHotelId) return null;
  return HOTELS.find((x) => x.id === state.detailHotelId) || null;
}

function preloadGalleryNeighbors(gallery, idx) {
  if (!gallery || gallery.length <= 1) return;
  const prev = gallery[(idx - 1 + gallery.length) % gallery.length];
  const next = gallery[(idx + 1) % gallery.length];
  [prev, next].forEach((item) => {
    if (item?.url) {
      const img = new Image();
      img.src = item.url;
    }
  });
}

function getPhotoCaptionSuffix(h) {
  return h.isUpcoming ? '效果图 / 筹开参考' : '实景参考';
}

function renderDetailGalleryHtml(h) {
  if (!h.gallery.length) return '';
  const cur = h.gallery[0];
  const multi = h.gallery.length > 1;
  const suffix = getPhotoCaptionSuffix(h);
  return `
    <div id="detailGallery" class="space-y-2">
      <div id="detailGalleryStage"
        class="hotel-photo-frame group relative aspect-[16/10] w-full rounded-xl border border-[var(--border)] bg-zinc-950/90 cursor-zoom-in select-none">
        <img id="detailGalleryImg" src="${esc(cur.url)}" alt="${esc(h.name)}" decoding="async"
          class="hotel-photo-img transition-opacity duration-200" />
        <div class="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>

        ${h.isUpcoming ? `
          <span class="absolute left-2.5 top-2.5 z-10 px-2 py-0.5 rounded-md bg-sky-950/85 text-sky-200 text-xs font-medium backdrop-blur-xs">
            即将开业 · 预计 ${esc(h.expectedOpen)}
          </span>` : ''}

        ${multi ? `
          <button id="galleryPrevBtn" type="button" aria-label="上一张图片"
            class="cursor-pointer absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition sm:opacity-85 sm:group-hover:opacity-100">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
          </button>
          <button id="galleryNextBtn" type="button" aria-label="下一张图片"
            class="cursor-pointer absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center transition sm:opacity-85 sm:group-hover:opacity-100">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>
          </button>` : ''}

        <div class="absolute right-2.5 top-2.5 z-10 flex items-center gap-1.5">
          <span id="galleryCounter" class="px-2 py-0.5 rounded-md bg-black/65 text-white text-xs font-mono tabular-nums backdrop-blur-xs">1 / ${h.gallery.length}</span>
          <button id="galleryFullscreenBtn" type="button" title="全屏看图"
            class="cursor-pointer inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/65 hover:bg-black/85 text-white text-xs backdrop-blur-xs transition">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
            <span class="hidden sm:inline">全屏</span>
          </button>
        </div>

        <div class="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2 text-xs text-white/95">
          <span id="galleryCaption" class="truncate font-medium">${esc(cur.caption ? `${cur.caption} · ${suffix}` : `${h.name} · ${suffix}`)}</span>
          ${multi ? `<span class="hidden sm:inline text-[11px] text-white/70 shrink-0">← → 切换 · 点击全屏</span>` : `<span class="hidden sm:inline text-[11px] text-white/70 shrink-0">点击全屏查看</span>`}
        </div>
      </div>

      ${multi ? `
        <div id="detailGalleryThumbs" class="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          ${h.gallery.map((item, i) => `
            <button type="button" data-gallery-idx="${i}" data-active="${i === 0 ? 'true' : 'false'}"
              aria-label="查看第 ${i + 1} 张图片"
              class="gallery-thumb cursor-pointer relative w-[84px] sm:w-[96px] aspect-[16/10] rounded-lg overflow-hidden border-2 shrink-0 bg-[var(--content)]">
              <img src="${esc(item.url)}" alt="${esc(h.name)} ${i + 1}" loading="lazy" decoding="async" class="hotel-photo-img" />
              ${item.caption ? `<span class="pointer-events-none absolute inset-x-0 bottom-0 px-1 py-px bg-black/60 text-white text-[10px] truncate text-center">${esc(item.caption)}</span>` : ''}
            </button>`).join('')}
        </div>` : ''}
    </div>`;
}

function setGalleryIndex(newIdx) {
  const h = getActiveDetailHotel();
  if (!h || !h.gallery.length) return;
  const total = h.gallery.length;
  const idx = ((newIdx % total) + total) % total;
  state.galleryIndex = idx;
  const item = h.gallery[idx];
  const suffix = getPhotoCaptionSuffix(h);

  const mainImg = document.getElementById('detailGalleryImg');
  if (mainImg) {
    mainImg.src = item.url;
    mainImg.alt = `${h.name} ${item.caption || ''}`.trim();
  }
  const counter = document.getElementById('galleryCounter');
  if (counter) counter.textContent = `${idx + 1} / ${total}`;
  const caption = document.getElementById('galleryCaption');
  if (caption) {
    caption.textContent = item.caption ? `${item.caption} · ${suffix}` : `${h.name} · ${suffix}`;
  }
  document.querySelectorAll('#detailGalleryThumbs .gallery-thumb').forEach((btn) => {
    const active = Number(btn.dataset.galleryIdx) === idx;
    btn.dataset.active = active ? 'true' : 'false';
    if (active) btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  });

  if (state.lightboxOpen) {
    syncLightboxView();
  }
  preloadGalleryNeighbors(h.gallery, idx);
}

function syncLightboxView() {
  const h = getActiveDetailHotel();
  if (!h || !h.gallery.length) return;
  const total = h.gallery.length;
  const idx = Math.max(0, Math.min(total - 1, state.galleryIndex));
  const item = h.gallery[idx];
  document.getElementById('lightboxTitle').textContent = h.name;
  const upcomingSuffix = h.isUpcoming ? ` · 预计 ${h.expectedOpen} 开业（效果图参考）` : '';
  document.getElementById('lightboxMeta').textContent = `${idx + 1} / ${total}${item.caption ? ` · ${item.caption}` : ''}${upcomingSuffix}`;
  const img = document.getElementById('lightboxImg');
  img.src = item.url;
  img.alt = `${h.name} ${item.caption || ''}`.trim();

  const showArrows = total > 1;
  document.getElementById('lightboxPrevBtn').classList.toggle('hidden', !showArrows);
  document.getElementById('lightboxNextBtn').classList.toggle('hidden', !showArrows);

  const thumbs = document.getElementById('lightboxThumbs');
  thumbs.innerHTML = showArrows
    ? h.gallery.map((gItem, i) => `
        <button type="button" data-lb-idx="${i}" data-active="${i === idx ? 'true' : 'false'}"
          class="lightbox-thumb cursor-pointer w-[76px] aspect-[16/10] rounded-md overflow-hidden border-2 shrink-0 bg-zinc-900">
          <img src="${esc(gItem.url)}" alt="${esc(h.name)} ${i + 1}" class="hotel-photo-img" />
        </button>`).join('')
    : '';
}

function openLightbox(idx) {
  const h = getActiveDetailHotel();
  if (!h || !h.gallery.length) return;
  if (typeof idx === 'number') state.galleryIndex = idx;
  state.lightboxOpen = true;
  syncLightboxView();
  document.getElementById('photoLightbox').classList.remove('hidden');
}

function closeLightbox() {
  state.lightboxOpen = false;
  document.getElementById('photoLightbox').classList.add('hidden');
}

function openHotelDetail(id) {
  const h = HOTELS.find((x) => x.id === id);
  if (!h) return;
  state.selectedHotelId = id;
  state.detailHotelId = id;
  state.galleryIndex = 0;
  const g = GROUPS[h.group];
  document.getElementById('detailBadges').innerHTML = renderBadgeHtml(h);
  document.getElementById('detailTitle').textContent = h.name;
  document.getElementById('detailEn').textContent = h.en;

  const areaPct = Math.min(100, Math.round((h.baseArea / 110) * 100));
  const sameCity = HOTELS.filter((x) => x.city === h.city && x.id !== h.id)
    .sort((a, b) => TIER_META[a.tier].rank - TIER_META[b.tier].rank)
    .slice(0, 6);

  const upcomingNoticeHtml = h.isUpcoming
    ? `<div class="rounded-lg px-3 py-2 border text-xs leading-relaxed flex items-start gap-2"
        style="background:var(--upcoming-soft);border-color:var(--upcoming);color:var(--foreground);">
        <span class="w-2 h-2 rounded-full mt-1.5 shrink-0" style="background:var(--upcoming);"></span>
        <div>
          <span class="font-medium" style="color:var(--upcoming);">即将开业预告（预计 ${esc(h.expectedOpen)}）</span>：当前展示为公开效果图或筹建阶段参考影像，最终开业时间、客房体量及基础房面积请以酒店官方启幕公告为准。
        </div>
      </div>`
    : '';

  document.getElementById('detailBody').innerHTML = `
    ${renderDetailGalleryHtml(h)}
    ${upcomingNoticeHtml}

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
        <div class="text-[var(--muted-foreground)]">${h.isUpcoming ? '预计开业' : '开业 / 翻新'}</div>
        ${h.isUpcoming
          ? `<div class="text-sm font-semibold tabular-nums mt-1" style="color:var(--upcoming);">${esc(h.expectedOpen)}</div>`
          : `<div class="text-sm font-semibold font-mono tabular-nums text-[var(--foreground)] mt-1">${h.openYear} 年${h.renoYear ? ` / ${h.renoYear} 焕新` : ''}</div>`}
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
      <div class="font-medium text-[var(--foreground)]">位置、定位与集团归属</div>
      <div class="text-[var(--muted-foreground)] leading-relaxed">
        所属阵营：<span class="text-[var(--foreground)] font-medium">${esc(g.name)}（${esc(g.en)}）</span> · 定位：<span class="text-[var(--foreground)] font-medium">${esc(STAY_TYPES[h.stayType].label)}</span> · 区域：<span class="text-[var(--foreground)]">${REGION_LABELS[h.region]} / ${esc(h.province)} / ${esc(h.city)}（${esc(h.district)}）</span>
      </div>
    </div>

    ${h.themes.length ? `
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="font-medium text-[var(--foreground)]">度假与特色标签</span>
          <span class="text-[11px] text-[var(--muted-foreground)]">点击标签快速筛选同类酒店</span>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${renderThemePillsHtml(h, { clickable: true })}
        </div>
      </div>` : ''}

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
              ${x.isUpcoming ? `<span class="text-[10px] px-1 rounded font-medium" style="color:var(--upcoming);background:var(--upcoming-soft);">筹开</span>` : ''}
              <span class="font-mono text-[var(--muted-foreground)]">${x.baseArea}㎡</span>
            </button>`).join('')}
        </div>
      </div>` : ''}
  `;

  document.getElementById('detailBody').scrollTop = 0;
  document.getElementById('detailLocateBtn').dataset.id = String(h.id);
  document.getElementById('detailModal').classList.remove('hidden');
  preloadGalleryNeighbors(h.gallery, 0);
  if (state.view === 'map') renderMapMarkers(currentFiltered);
}

function closeHotelDetail() {
  closeLightbox();
  state.detailHotelId = null;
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
  state.status = 'all';
  state.stayType = 'all';
  state.themes.clear();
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

  document.getElementById('mobileQuickResort').addEventListener('click', () => {
    state.stayType = (state.stayType === 'resort_all' || state.stayType === 'resort') ? 'all' : 'resort_all';
    renderAll();
  });
  document.getElementById('mobileQuickHotspring').addEventListener('click', () => {
    if (state.themes.has('hotspring')) state.themes.delete('hotspring');
    else state.themes.add('hotspring');
    renderAll();
  });
  document.getElementById('mobileQuickSki').addEventListener('click', () => {
    if (state.themes.has('ski')) state.themes.delete('ski');
    else state.themes.add('ski');
    renderAll();
  });
  document.getElementById('mobileQuickUpcoming').addEventListener('click', () => {
    state.status = state.status === 'upcoming' ? 'all' : 'upcoming';
    if (state.status === 'upcoming') state.freshness = 'all';
    renderAll();
  });
  document.getElementById('mobileQuick50').addEventListener('click', () => {
    state.minArea = state.minArea >= 50 ? 0 : 50;
    renderAll();
  });
  document.getElementById('mobileQuickFresh').addEventListener('click', () => {
    state.freshness = state.freshness === 'fresh' ? 'all' : 'fresh';
    if (state.freshness === 'fresh' && state.status === 'upcoming') state.status = 'all';
    renderAll();
  });

  document.querySelectorAll('.status-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.status = btn.dataset.status;
      if (state.status === 'upcoming') {
        state.freshness = 'all';
      }
      renderAll();
    });
  });

  document.querySelectorAll('.stay-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.stayType = btn.dataset.stay;
      renderAll();
    });
  });

  document.getElementById('themeChips').addEventListener('click', (e) => {
    const btn = e.target.closest('.theme-chip');
    if (!btn) return;
    const tid = btn.dataset.theme;
    if (state.themes.has(tid)) state.themes.delete(tid);
    else state.themes.add(tid);
    renderAll();
  });

  document.getElementById('clearThemesBtn').addEventListener('click', () => {
    state.themes.clear();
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
      if (state.freshness !== 'all' && state.status === 'upcoming') {
        state.status = 'all';
      }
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
    if (e.target.id === 'detailModal') {
      closeHotelDetail();
      return;
    }
    if (e.target.closest('#galleryPrevBtn')) {
      setGalleryIndex(state.galleryIndex - 1);
      return;
    }
    if (e.target.closest('#galleryNextBtn')) {
      setGalleryIndex(state.galleryIndex + 1);
      return;
    }
    if (e.target.closest('#galleryFullscreenBtn')) {
      openLightbox(state.galleryIndex);
      return;
    }
    const thumb = e.target.closest('.gallery-thumb');
    if (thumb) {
      setGalleryIndex(Number(thumb.dataset.galleryIdx));
      return;
    }
    if (e.target.closest('#detailGalleryStage')) {
      openLightbox(state.galleryIndex);
      return;
    }
    const jump = e.target.closest('.jump-hotel-btn');
    if (jump) {
      openHotelDetail(Number(jump.dataset.jumpHotel));
      return;
    }
    const themeFilterBtn = e.target.closest('.detail-theme-filter');
    if (themeFilterBtn) {
      const tid = themeFilterBtn.dataset.filterTheme;
      closeHotelDetail();
      state.themes.clear();
      state.themes.add(tid);
      renderAll();
    }
  });

  // Lightbox controls
  document.getElementById('lightboxCloseBtn').addEventListener('click', closeLightbox);
  document.getElementById('lightboxPrevBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    setGalleryIndex(state.galleryIndex - 1);
  });
  document.getElementById('lightboxNextBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    setGalleryIndex(state.galleryIndex + 1);
  });
  document.getElementById('photoLightbox').addEventListener('click', (e) => {
    const thumb = e.target.closest('.lightbox-thumb');
    if (thumb) {
      setGalleryIndex(Number(thumb.dataset.lbIdx));
      return;
    }
    if (e.target.id === 'photoLightbox' || e.target.id === 'lightboxStage') {
      closeLightbox();
    }
  });

  // Touch swipe support for modal gallery and fullscreen lightbox
  const bindSwipe = (containerEl, matchSelector) => {
    let touchX = null;
    let touchY = null;
    containerEl.addEventListener('touchstart', (e) => {
      if (matchSelector && !e.target.closest(matchSelector)) return;
      if (e.touches.length !== 1) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    containerEl.addEventListener('touchend', (e) => {
      if (touchX === null || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - touchX;
      const dy = e.changedTouches[0].clientY - touchY;
      touchX = null;
      touchY = null;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        setGalleryIndex(state.galleryIndex + (dx < 0 ? 1 : -1));
      }
    }, { passive: true });
  };
  bindSwipe(document.getElementById('detailModal'), '#detailGalleryStage');
  bindSwipe(document.getElementById('photoLightbox'), '#lightboxStage');

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.lightboxOpen) closeLightbox();
      else if (state.detailHotelId !== null) closeHotelDetail();
      return;
    }
    if (state.detailHotelId === null) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setGalleryIndex(state.galleryIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setGalleryIndex(state.galleryIndex + 1);
    }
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
  let lastTooltipKey = '';

  function hideTooltip() {
    lastTooltipKey = '';
    tooltip.classList.add('hidden');
  }

  function clientToSvg(cx, cy) {
    const rect = svg.getBoundingClientRect();
    return {
      x: state.vb.x + ((cx - rect.left) / rect.width) * state.vb.w,
      y: state.vb.y + ((cy - rect.top) / rect.height) * state.vb.h,
    };
  }

  function positionTooltip(lx, ly, rect) {
    tooltip.classList.remove('hidden');
    const tw = tooltip.offsetWidth || 240;
    const th = tooltip.offsetHeight || 90;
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
        hideTooltip();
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
        const key = `pin:${h.id}`;
        if (lastTooltipKey !== key) {
          lastTooltipKey = key;
          const g = GROUPS[h.group];
          const st = getStatusBadge(h);
          const photoCnt = h.gallery.length;
          const coverBlock = h.cover
            ? `<div class="hotel-photo-frame w-[264px] h-[136px] border-b border-[var(--card-border)]">
                <img src="${esc(h.cover)}" alt="${esc(h.name)}" class="hotel-photo-img" onerror="this.parentElement.style.display='none'" />
                <div class="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent"></div>
                ${h.isUpcoming ? `<span class="absolute left-2 top-1.5 px-1.5 py-0.5 rounded bg-sky-950/85 text-sky-200 text-[10px] font-medium">即将开业</span>` : ''}
                ${photoCnt > 1 ? `<span class="absolute right-2 bottom-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-mono">${photoCnt} 张${h.isUpcoming ? '效果图' : '实景'}</span>` : ''}
              </div>`
            : '';
          const pinMetaRow = h.isUpcoming
            ? `<span>${h.baseArea}㎡起</span>
               <span>·</span>
               <span class="font-sans font-medium" style="color:var(--upcoming);">预计 ${esc(h.expectedOpen)} 开业</span>`
            : `<span>${h.baseArea}㎡起</span>
               <span>·</span>
               <span>${h.openYear}开${h.renoYear ? `/${h.renoYear}翻新` : ''}</span>
               ${st ? `<span style="color:${getStatusColor(st.kind)};">${esc(st.text)}</span>` : ''}`;
          tooltip.innerHTML = `
            ${coverBlock}
            <div class="px-3 py-2.5">
              <div class="flex items-center gap-1.5 font-semibold text-[var(--foreground)]">
                <span class="w-2 h-2 rounded-full shrink-0" style="background:${g.color};"></span>
                <span class="truncate">${esc(h.name)}</span>
              </div>
              <div class="text-[var(--muted-foreground)] mt-0.5">${esc(g.short)} · ${esc(h.brand)} · ${TIER_META[h.tier].label}${h.stayType !== 'urban' ? ` · ${esc(STAY_TYPES[h.stayType].short)}` : ''}</div>
              ${h.themes.length ? `<div class="mt-1 flex flex-wrap items-center gap-1">${renderThemePillsHtml(h, { compact: true, max: 3 })}</div>` : ''}
              <div class="mt-1 flex items-center gap-2 font-mono text-[var(--foreground)]">
                ${pinMetaRow}
              </div>
              <div class="text-[var(--link)] mt-1">点击查看完整档案与${h.isUpcoming ? '效果图集' : '多图相册'}</div>
            </div>`;
        }
        positionTooltip(lx, ly, rect);
        return;
      }
    } else if (cityMarker) {
      const cityName = cityMarker.dataset.city;
      const items = currentFiltered.filter((h) => h.city === cityName);
      const upcomingCnt = items.filter((x) => x.isUpcoming).length;
      const key = `city:${cityName}:${items.length}:${upcomingCnt}:${state.status}`;
      if (lastTooltipKey !== key) {
        lastTooltipKey = key;
        const freshCnt = items.filter(isHotelFresh).length;
        const maxArea = Math.max(...items.map((x) => x.baseArea));
        const topSample = items.slice(0, 3).map((x) => x.name).join('、');
        const covers = items.filter((x) => x.cover).slice(0, 3);
        let stripHtml = '';
        if (covers.length === 1) {
          stripHtml = `
            <div class="hotel-photo-frame w-[264px] h-[112px] border-b border-[var(--card-border)]">
              <img src="${esc(covers[0].cover)}" alt="${esc(covers[0].name)}" class="hotel-photo-img" />
            </div>`;
        } else if (covers.length === 2) {
          stripHtml = `
            <div class="grid grid-cols-2 gap-0.5 w-[264px] h-[88px] bg-[var(--card-border)] border-b border-[var(--card-border)]">
              ${covers.map((c) => `<div class="hotel-photo-frame w-full h-full"><img src="${esc(c.cover)}" alt="${esc(c.name)}" class="hotel-photo-img" /></div>`).join('')}
            </div>`;
        } else if (covers.length >= 3) {
          stripHtml = `
            <div class="grid grid-cols-3 gap-0.5 w-[264px] h-[76px] bg-[var(--card-border)] border-b border-[var(--card-border)]">
              ${covers.map((c) => `<div class="hotel-photo-frame w-full h-full"><img src="${esc(c.cover)}" alt="${esc(c.name)}" class="hotel-photo-img" /></div>`).join('')}
            </div>`;
        }
        const cityMetaParts = [`基础房最高 ${maxArea}㎡起`];
        if (freshCnt) cityMetaParts.push(`含 ${freshCnt} 家新开/焕新`);
        if (upcomingCnt) {
          const upLabel = upcomingCnt === items.length ? '全部为即将开业' : `含 ${upcomingCnt} 家即将开业`;
          cityMetaParts.push(`<span style="color:var(--upcoming);font-weight:500;">${upLabel}</span>`);
        }
        tooltip.innerHTML = `
          ${stripHtml}
          <div class="px-3 py-2.5">
            <div class="font-semibold text-[var(--foreground)]">${esc(cityName)} · ${items.length} 家匹配酒店</div>
            <div class="text-[var(--muted-foreground)] mt-0.5">${cityMetaParts.join(' · ')}</div>
            <div class="text-[var(--muted-foreground)] mt-1 leading-snug">${esc(topSample)}${items.length > 3 ? ' 等' : ''}</div>
            <div class="mt-1 font-medium text-[var(--link)]">点击聚焦该城市并展开清单</div>
          </div>`;
      }
      positionTooltip(lx, ly, rect);
      return;
    } else if (prov) {
      const pName = prov.dataset.prov;
      const cnt = filterHotels({ ignoreGeo: true }).filter((h) => h.province === pName).length;
      const key = `prov:${pName}:${cnt}`;
      if (lastTooltipKey !== key) {
        lastTooltipKey = key;
        tooltip.innerHTML = `
          <div class="px-3 py-2">
            <div class="font-semibold text-[var(--foreground)]">${esc(pName)}</div>
            <div class="text-[var(--muted-foreground)] mt-0.5">${cnt > 0 ? `当前条件下命中 ${cnt} 家酒店 · 点击筛选` : '当前条件下暂无命中酒店'}</div>
          </div>`;
      }
      positionTooltip(lx, ly, rect);
      return;
    }
    hideTooltip();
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
    hideTooltip();
  });
}

// =============================================================================
// 9. BOOTSTRAP
// =============================================================================
initThemeToggle();
initMapBase();
bindEvents();
renderAll();
