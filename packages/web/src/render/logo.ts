/**
 * The Harbor Isles logo, in the board's own style: flat colours, standing pieces, shadows cast
 * to the lower right. The lettering is drawn as strokes so it looks the same on every device.
 */

/** Letter outlines on a 20 x 32 grid, drawn with a round pen. */
const GLYPHS: Record<string, string> = {
  H: 'M0 0V32M20 0V32M0 16H20',
  A: 'M0 32L10 0L20 32M4 21H16',
  R: 'M0 32V0H11C23 0 23 17 11 17H0M10 17L20 32',
  B: 'M0 0V32H11C23 32 23 15 11 15H0M0 0H10C21 0 21 15 10 15',
  O: 'M12 0C-4 0-4 32 12 32C28 32 28 0 12 0Z',
  I: 'M4 0V32',
  S: 'M18 4C13-2 1-1 1 8C1 17 19 14 19 24C19 33 6 35 0 28',
  L: 'M0 0V32H17',
  E: 'M18 0H0V32H18M0 16H14',
};
const WIDTHS: Record<string, number> = { O: 24, I: 8, L: 17, E: 18, ' ': 8 };
const GAP = 10;

function wordmark(text: string, centre: number, y: number, shift: number): string {
  const total = [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? 20) + GAP, -GAP);
  let x = centre - total / 2;
  const paths = [...text].map((c) => {
    const at = x;
    x += (WIDTHS[c] ?? 20) + GAP;
    return GLYPHS[c] ? `<path transform="translate(${at} ${y})" d="${GLYPHS[c]}"/>` : '';
  }).join('');
  const layer = (stroke: string, width: number, dx = 0, dy = 0) =>
    `<g transform="translate(${dx} ${dy})" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
  return layer('rgba(16,32,44,.28)', 13, 3 + 7 * shift, 4) + layer('#fbf3dc', 13, 9 * shift) + layer('#1d5f7a', 7, 9 * shift);
}

const pine = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M0 0L26-7L6 3Z" fill="#10202c" opacity=".25"/>
  <path d="M-2-8H2V0H-2Z" fill="#7a5230"/>
  <path d="M-12-6L0-24L12-6ZM-10-16L0-33L10-16ZM-7-27L0-41L7-27Z" fill="#2f6b3a"/>
  <path d="M0-24L12-6H0ZM0-33L10-16H0ZM0-41L7-27H0Z" fill="#24542e"/></g>`;

/**
 * `shift` is for the stereogram menu: each depth step moves a part this far sideways, one way for
 * the left eye's copy and the other way for the right's. At 0 the logo is flat.
 */
export function logoSvg(label: string, shift = 0): string {
  const at = (depth: number, art: string) => (shift ? `<g transform="translate(${depth * shift} 0)">${art}</g>` : art);
  return `<svg viewBox="0 0 360 210" role="img" aria-label="${label}">
  ${at(1, `
  <path d="M96 66L138 8H222L264 66L222 124H138Z" fill="#3f9ccb" stroke="#2b7fae" stroke-width="3" stroke-linejoin="round"/>
  <path d="M115 77L146 45L214 45L247 78L217 108L145 108Z" fill="#6fc0dc" stroke="#6fc0dc" stroke-width="9" stroke-linejoin="round"/>`)}
  ${at(2, `
  <path d="M121 77L148 51L212 51L240 78L214 102L147 102Z" fill="#efdca6" stroke="#efdca6" stroke-width="7" stroke-linejoin="round"/>`)}
  ${at(3, `
  <path d="M130 76L151 57H207L229 76L209 94H151Z" fill="#8cc05a" stroke="#8cc05a" stroke-width="5" stroke-linejoin="round"/>`)}
  ${at(5, pine(148, 78, 0.85))}${at(4, pine(163, 67, 0.95))}${at(6, pine(208, 72, 0.8))}
  ${at(6, `
  <g transform="translate(168 58)">
    <path d="M2 30L52 22L34 34Z" fill="#10202c" opacity=".25"/>
    <path d="M2 8H26V30H2Z" fill="#e2808c"/><path d="M26 8L38 3V24L26 30Z" fill="#a73a4a"/>
    <path d="M-2 10L13-9L30 10Z" fill="#c74657"/><path d="M13-9L27-13L43 5L30 10Z" fill="#88303c"/>
    <path d="M10 17H18V30H10Z" fill="#3b2a20"/>
  </g>`)}
  ${at(4, `
  <path d="M214 98L250 108" stroke="#8a6236" stroke-width="5" stroke-linecap="round"/>`)}
  ${at(7, `
  <g transform="translate(232 72)">
    <path d="M6 36L62 34L38 42Z" fill="#10202c" opacity=".22"/>
    <path d="M0 28H40L32 39H8Z" fill="#7a5230"/><path d="M19-4H22V28H19Z" fill="#5a3a20"/>
    <path d="M23-2L42 23H23Z" fill="#fbf6e8" stroke="#8a6236" stroke-width="1.5" stroke-linejoin="round"/><path d="M18 3L4 23H18Z" fill="#ee8f2f"/>
  </g>`)}
  ${at(3, `
  <path d="M121 100q5-5 10 0t10 0M112 45q4-4 8 0t8 0M236 46q4-4 8 0t8 0" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".8"/>`)}
  ${wordmark('HARBOR ISLES', 180, 143, shift)}
  ${at(4, `
  <g stroke-width="7" stroke-linecap="round">
    <path d="M112 196H136" stroke="#d1495b"/><path d="M149 196H173" stroke="#2e78c2"/>
    <path d="M187 196H211" stroke="#ee8f2f"/><path d="M224 196H248" stroke="#8456b0"/>
  </g>`)}
</svg>`;
}
