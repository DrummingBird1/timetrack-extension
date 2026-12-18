// The TimeTrack brand mark and palette, in one place. Everything visual is generated from this:
//   node scripts/icons.mjs        -> extension/icons/*.png
//   node scripts/promo-tiles.mjs  -> store-assets/promo/<lang>/promo-*.png
//   node scripts/make-release-banner.mjs, and the mark in the README banner, hero and site (see scripts/brand-apply.mjs)
//
// The mark is a stopwatch: a white face with a cyan wedge of "time so far" from twelve o'clock, a crown on top
// and a small side button, on a violet-to-blue tile. At 16-32 px the side button drops out and the face grows a
// little, so the shape stays solid in the toolbar. (Chosen 2026-12-18 for 3.0.0; it replaced a progress-ring clock.)

export const PALETTE = {
  violet: '#8b5cf6',
  indigo: '#6366f1',
  cyan: '#22d3ee',
  ink: '#0b0b14',
  card: '#15151f',
  line: '#2a2a3a',
  text: '#ececf4',
  dim: '#9595ad',
  green: '#34d399',
  pink: '#f472b6',
  amber: '#fbbf24',
};

let counter = 0;

/**
 * The mark as an SVG string.
 * @param {number} size  pixel size (width = height)
 * @param {{ small?: boolean, flat?: boolean }} [opts]  small: fewer details for tiny sizes; flat: no background tile (just the ring, for dark surfaces)
 */
export function markSvg(size, { small = false, flat = false } = {}) {
  const id = `m${++counter}`;
  const r = small ? 27 : 26;                 // face
  const w = small ? 22 : 21;                 // wedge radius
  // The wedge runs from 12 o'clock clockwise to about 4 o'clock (105 degrees).
  const a = (105 * Math.PI) / 180;
  const ex = (44 + w * Math.sin(a)).toFixed(1);
  const ey = (49 - w * Math.cos(a)).toFixed(1);
  const tile = flat ? '' : `
    <rect width="88" height="88" rx="22" fill="url(#${id}b)"/>
    <rect width="88" height="88" rx="22" fill="url(#${id}g)"/>`;
  return `<svg width="${size}" height="${size}" viewBox="0 0 88 88" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="${id}b" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="${PALETTE.violet}"/><stop offset="0.55" stop-color="${PALETTE.indigo}"/><stop offset="1" stop-color="#3b82f6"/>
    </linearGradient>
    <radialGradient id="${id}g" cx="0.25" cy="0.12" r="0.8">
      <stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>${tile}
  <rect x="38" y="${small ? 10 : 11}" width="12" height="${small ? 9 : 8}" rx="3" fill="#fff"/>
  ${small ? '' : '<path d="M63 22 L68 17" stroke="#fff" stroke-width="5" stroke-linecap="round"/>'}
  <circle cx="44" cy="49" r="${r}" fill="#fff"/>
  <path d="M44 49 L44 ${49 - w} A${w} ${w} 0 0 1 ${ex} ${ey} Z" fill="${PALETTE.cyan}"/>
  <circle cx="44" cy="49" r="${small ? 5 : 4}" fill="${PALETTE.indigo}"/>
</svg>`;
}

/** The mark as a data: URI, for CSS backgrounds. */
export function markDataUri(opts = {}) {
  return `data:image/svg+xml,${encodeURIComponent(markSvg(88, opts).replace(/\s*\n\s*/g, ' '))}`;
}
