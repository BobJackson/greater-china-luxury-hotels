// Albers Equal-Area Conic projection matching src/data/provinces.json
const D2R = Math.PI / 180;
const PHI1 = 25 * D2R;
const PHI2 = 47 * D2R;
const PHI0 = 35 * D2R;
const LAM0 = 104 * D2R;
const N = 0.5 * (Math.sin(PHI1) + Math.sin(PHI2));
const C = Math.cos(PHI1) ** 2 + 2 * N * Math.sin(PHI1);
const RHO0 = Math.sqrt(C - 2 * N * Math.sin(PHI0)) / N;

export function projectChina(lon, lat) {
  const phi = lat * D2R;
  const lam = lon * D2R;
  const theta = N * (lam - LAM0);
  const rho = Math.sqrt(Math.max(0, C - 2 * N * Math.sin(phi))) / N;
  return [
    490 + rho * Math.sin(theta) * 1060,
    405 - (RHO0 - rho * Math.cos(theta)) * 1060,
  ];
}
