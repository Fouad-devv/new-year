// The real Moon of a date, at 21:00 UTC. lit: 0..1 (part of the disc in light). phase: 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter.
// Formula: Jean Meeus, "Astronomical Algorithms", chapter 48.
export function moonOf(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number), jd = Date.UTC(y, m - 1, d, 21) / 864e5 + 2440587.5, T = (jd - 2451545) / 36525, r = Math.PI / 180, n = (x) => ((x % 360) + 360) % 360;
  const D = n(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T), M = n(357.5291092 + 35999.0502909 * T), Mm = n(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const i = 180 - D - 6.289 * Math.sin(Mm * r) + 2.1 * Math.sin(M * r) - 1.274 * Math.sin((2 * D - Mm) * r) - 0.658 * Math.sin(2 * D * r) - 0.214 * Math.sin(2 * Mm * r) - 0.11 * Math.sin(D * r);
  return { lit: (1 + Math.cos(i * r)) / 2, phase: n(180 - i) / 360 };
}
