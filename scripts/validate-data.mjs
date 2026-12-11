import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, TIER_META, REGION_LABELS, STAY_TYPES, THEMES, BRAND_SCOPE } from '../src/data/metadata.js';
import { projectChina } from '../src/lib/projection.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const hotels = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/hotels.json'), 'utf8'));
const provinces = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/data/provinces.json'), 'utf8'));
const hotelImagesPath = path.join(rootDir, 'src/data/hotel-images.json');
const hotelImages = fs.existsSync(hotelImagesPath)
  ? JSON.parse(fs.readFileSync(hotelImagesPath, 'utf8'))
  : {};

const validGroups = new Set(Object.keys(GROUPS));
const validTiers = new Set(Object.keys(TIER_META));
const validRegions = new Set(Object.keys(REGION_LABELS));
const validStayTypes = new Set(Object.keys(STAY_TYPES));
const validThemes = new Set(Object.keys(THEMES));
const validProvinces = new Set(provinces.map((p) => p.n));

const validStatuses = new Set(['open', 'upcoming']);

const errors = [];
const seenIds = new Set();
const seenCn = new Set();
const seenEn = new Set();
const byGroup = {};
const byBrand = {};
const openByBrand = {};
const byProvince = {};
const byStayType = {};
const byTheme = {};
const cities = new Set();
let openCount = 0;
let upcomingCount = 0;
let coveredHotels = 0;
let totalPhotos = 0;

hotels.forEach((h, idx) => {
  const tag = `Row ${idx} (${h?.name || 'unknown'})`;
  if (!Number.isInteger(h.id) || h.id <= 0) errors.push(`${tag}: invalid id`);
  if (seenIds.has(h.id)) errors.push(`${tag}: duplicate id ${h.id}`);
  seenIds.add(h.id);

  if (!h.name || typeof h.name !== 'string') errors.push(`${tag}: invalid name`);
  if (seenCn.has(h.name)) errors.push(`${tag}: duplicate Chinese name`);
  seenCn.add(h.name);

  if (!h.en || typeof h.en !== 'string') errors.push(`${tag}: invalid English name`);
  if (seenEn.has(h.en)) errors.push(`${tag}: duplicate English name`);
  seenEn.add(h.en);

  if (!validGroups.has(h.group)) errors.push(`${tag}: invalid group "${h.group}"`);
  if (!validTiers.has(h.tier)) errors.push(`${tag}: invalid tier "${h.tier}"`);
  if (!validRegions.has(h.region)) errors.push(`${tag}: invalid region "${h.region}"`);
  if (!validProvinces.has(h.province)) errors.push(`${tag}: province "${h.province}" not in provinces.json`);
  if (!h.city || typeof h.city !== 'string') errors.push(`${tag}: invalid city`);
  if (!h.district || typeof h.district !== 'string') errors.push(`${tag}: invalid district`);

  const status = h.status || 'open';
  if (!validStatuses.has(status)) errors.push(`${tag}: invalid status "${h.status}"`);
  if (status === 'upcoming') {
    upcomingCount += 1;
    if (!h.expectedOpen || typeof h.expectedOpen !== 'string' || h.expectedOpen.trim().length < 2) {
      errors.push(`${tag}: upcoming hotel missing expectedOpen`);
    }
    if (h.openYear < 2026 || h.openYear > 2027) {
      errors.push(`${tag}: upcoming hotel openYear (${h.openYear}) outside 2026–2027`);
    }
  } else {
    openCount += 1;
  }

  if (typeof h.lon !== 'number' || h.lon < 73 || h.lon > 136) errors.push(`${tag}: lon out of range (${h.lon})`);
  if (typeof h.lat !== 'number' || h.lat < 18 || h.lat > 54) errors.push(`${tag}: lat out of range (${h.lat})`);
  const [px, py] = projectChina(h.lon, h.lat);
  if (Number.isNaN(px) || Number.isNaN(py) || px < 0 || px > 1000 || py < 0 || py > 800) {
    errors.push(`${tag}: projected coords out of SVG bounds (${px}, ${py})`);
  }

  if (typeof h.openYear !== 'number' || h.openYear < 1900 || h.openYear > 2030) {
    errors.push(`${tag}: invalid openYear (${h.openYear})`);
  }
  if (h.renoYear !== null && (typeof h.renoYear !== 'number' || h.renoYear < h.openYear || h.renoYear > 2030)) {
    errors.push(`${tag}: invalid renoYear (${h.renoYear}) vs openYear (${h.openYear})`);
  }
  if (typeof h.baseArea !== 'number' || h.baseArea < 20 || h.baseArea > 400) {
    errors.push(`${tag}: invalid baseArea (${h.baseArea})`);
  }
  if (typeof h.maxArea !== 'number' || h.maxArea < h.baseArea) {
    errors.push(`${tag}: maxArea (${h.maxArea}) < baseArea (${h.baseArea})`);
  }
  if (typeof h.rooms !== 'number' || h.rooms < 5 || h.rooms > 5000) {
    errors.push(`${tag}: invalid rooms (${h.rooms})`);
  }
  if (typeof h.highlights !== 'string' || h.highlights.trim().length < 5) {
    errors.push(`${tag}: highlights too short`);
  }

  if (!validStayTypes.has(h.stayType)) {
    errors.push(`${tag}: invalid stayType "${h.stayType}"`);
  } else {
    byStayType[h.stayType] = (byStayType[h.stayType] || 0) + 1;
  }

  if (!Array.isArray(h.themes)) {
    errors.push(`${tag}: themes must be an array`);
  } else {
    const seenThemes = new Set();
    h.themes.forEach((t) => {
      if (!validThemes.has(t)) errors.push(`${tag}: invalid theme "${t}"`);
      if (seenThemes.has(t)) errors.push(`${tag}: duplicate theme "${t}"`);
      seenThemes.add(t);
      byTheme[t] = (byTheme[t] || 0) + 1;
    });
  }

  // Validate hotel photo manifest & local asset existence
  const media = hotelImages[String(h.id)];
  if (!media || !media.cover || !Array.isArray(media.gallery) || media.gallery.length === 0) {
    errors.push(`${tag}: missing cover/gallery entry in src/data/hotel-images.json`);
  } else {
    coveredHotels += 1;
    totalPhotos += media.gallery.length;
    const coverFile = path.join(rootDir, 'public', media.cover);
    if (!fs.existsSync(coverFile) || fs.statSync(coverFile).size < 1024) {
      errors.push(`${tag}: cover asset missing or invalid (${media.cover})`);
    }
    media.gallery.forEach((gItem, gi) => {
      if (!gItem || typeof gItem.src !== 'string') {
        errors.push(`${tag}: gallery[${gi}] missing src`);
        return;
      }
      const f = path.join(rootDir, 'public', gItem.src);
      if (!fs.existsSync(f) || fs.statSync(f).size < 1024) {
        errors.push(`${tag}: gallery[${gi}] asset missing or invalid (${gItem.src})`);
      }
    });
  }

  byGroup[h.group] = (byGroup[h.group] || 0) + 1;
  byBrand[h.brand] = (byBrand[h.brand] || 0) + 1;
  if (status !== 'upcoming') {
    openByBrand[h.brand] = (openByBrand[h.brand] || 0) + 1;
  }
  byProvince[h.province] = (byProvince[h.province] || 0) + 1;
  cities.add(h.city);
});

for (const [brand, sc] of Object.entries(BRAND_SCOPE)) {
  const actual = byBrand[brand] || 0;
  if (actual === 0) errors.push(`BRAND_SCOPE "${brand}" has 0 properties in hotels.json`);
  if (sc.type === 'full') {
    const openActual = openByBrand[brand] || 0;
    const expected = parseInt(String(sc.marketTotal), 10);
    if (openActual !== expected) {
      errors.push(`Full brand "${brand}" open-count mismatch: openActual=${openActual}, marketTotal=${sc.marketTotal}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} error(s):`);
  errors.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}

const resortTotal = (byStayType.resort || 0) + (byStayType.urban_resort || 0);
console.log(
  `[validate-data] OK: ${hotels.length} hotels (${openCount} open + ${upcomingCount} upcoming) | ${resortTotal} resort (${byStayType.resort || 0} destination + ${byStayType.urban_resort || 0} urban-resort) | ${Object.keys(byGroup).length} camps | ${Object.keys(byBrand).length} brands | ${Object.keys(byProvince).length} provinces | ${cities.size} cities | ${totalPhotos} photos (${coveredHotels}/${hotels.length} covered)`
);
console.log(
  `[validate-data] Themes: ${Object.keys(THEMES).map((k) => `${THEMES[k].label}=${byTheme[k] || 0}`).join(' | ')}`
);
