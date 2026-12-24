/** The three directions as drawn for the hiring manager. `c` is the main color, `b` what lies behind it, `m` a tone between the two. */
const mid = (c, b, share) => `color-mix(in srgb, ${c} ${share}%, ${b})`;
const svg = (size, inner) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="display:block;flex:none">${inner}</svg>`;

// A. Desk signs: a tile, like the portal's icon, with one solid thing that runs off its edge.
const A = {
  hiring: (c, b, m) => `<g fill="${m}"><circle cx="16.6" cy="8.6" r="3"/><path d="M12 24v-4.8a5.6 5.6 0 0 1 10.2-3.2V24z"/></g><g fill="${c}" stroke="${b}" stroke-width="1.5" paint-order="stroke"><circle cx="9.2" cy="8.7" r="3.9"/><path d="M1.8 25v-3.2a7.4 7.4 0 0 1 14.8 0V25z"/></g>`,
  onboarding: (c, b, m) => `<path d="M5.200 24V5.800a2 2 0 0 1 2-2h9.600a2 2 0 0 1 2 2V24z" fill="${m}"/><path d="M5.200 24V4.900c0-1 .8-1.500 1.700-1.100l5.600 2.500c.8.3 1.200 1 1.200 1.800V24z" fill="${c}" stroke="${b}" stroke-width="1.300" paint-order="stroke"/><circle cx="11" cy="15.200" r="1.300" fill="${b}"/>`,
  receipts: (c, b) => `<path d="M5.500 0h13v18.200l-2.170-1.700-2.160 1.700L12 16.500l-2.170 1.700-2.160-1.700L5.500 18.200z" transform="translate(0 1.600) scale(1 1.050) translate(0 -1.600)" fill="${c}" stroke="${c}" stroke-width=".8" stroke-linejoin="round"/><g stroke="${b}" stroke-width="1.900" stroke-linecap="round"><path d="M8.700 5h6.600M8.700 8.700h3.600"/></g><circle cx="14.800" cy="12.300" r="1.250" fill="${b}"/>`,
  communications: (c, b, m) => `<path d="M7.200 14.500h3.700l1.200 4.700a1.500 1.500 0 0 1-1.450 1.900H9.500A1.500 1.500 0 0 1 8 20z" fill="${m}"/><path d="M4.600 8.800h5.200L18.200 4.300a1 1 0 0 1 1.500.9v13.100a1 1 0 0 1-1.500.9L9.800 14.900H4.600A1.600 1.600 0 0 1 3 13.300v-2.900a1.600 1.600 0 0 1 1.600-1.600z" fill="${c}"/>`,
  directory: (c, b, m) => `<g fill="${m}"><rect x="17" y="5.600" width="4" height="3.600" rx="1"/><rect x="17" y="10.600" width="4" height="3.600" rx="1"/><rect x="17" y="15.600" width="4" height="3.600" rx="1"/></g><rect x="4" y="3.200" width="14.400" height="17.600" rx="2.200" fill="${c}"/><g fill="${b}"><circle cx="11.200" cy="9.200" r="2.400"/><path d="M6.900 17.200a4.300 4.300 0 0 1 8.600 0z"/></g>`,
};

// B. Solid shapes: one flat silhouette, no tile. Pages keep their thin lines.
const B = {
  hiring: (c) => `<g fill="${c}"><circle cx="9.500" cy="7.300" r="4.500"/><path d="M1.500 20.500a8 7 0 0 1 16 0 .9.9 0 0 1-.9.9H2.400a.9.9 0 0 1-.9-.9z"/><path d="M18.200 5.200h2v2.500h2.500v2h-2.500v2.500h-2V9.700h-2.500v-2h2.500z"/></g>`,
  onboarding: (c, b) => `<path d="M12.500 3.300H17a2 2 0 0 1 2 2v15.500" fill="none" stroke="${c}" stroke-width="2.200"/><path d="M1.500 20.800h2.200M17.500 20.800h5" stroke="${c}" stroke-width="2.200" stroke-linecap="round"/><path d="M4 3.600c0-1.300 1-2.200 2.300-1.900l6.500 1.500c1 .2 1.700 1 1.700 2V21c0 1-.7 1.800-1.700 1.900L6.300 23.300C5 23.500 4 22.700 4 21.400z" fill="${c}"/><circle cx="11.200" cy="12.700" r="1.400" fill="${b}"/>`,
  receipts: (c, b) => `<path d="M4 2.500 6.700 4.200 9.300 2.500 12 4.200l2.700-1.700 2.600 1.700L20 2.500v19l-2.700-1.700-2.600 1.700L12 19.800l-2.700 1.700-2.600-1.700L4 21.500z" fill="${c}" stroke="${c}" stroke-linejoin="round"/><path d="M8 9h8M8 13.500h5" stroke="${b}" stroke-width="2" stroke-linecap="round"/>`,
  communications: (c, b) => `<path d="M5 3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-6.500l-4.700 4a.8.8 0 0 1-1.300-.6V18H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z" fill="${c}"/><path d="M7 8.300h10M7 12.700h6" stroke="${b}" stroke-width="2" stroke-linecap="round"/>`,
  directory: (c, b) => `<path d="M6.500 2H18a2.500 2.500 0 0 1 2.500 2.500v15A2.500 2.500 0 0 1 18 22H6.500A2.500 2.500 0 0 1 4 19.500V18H2.800a1 1 0 0 1 0-2H4v-3H2.800a1 1 0 0 1 0-2H4V8H2.800a1 1 0 0 1 0-2H4V4.500A2.500 2.500 0 0 1 6.500 2z" fill="${c}"/><g fill="${b}"><circle cx="12.300" cy="9.200" r="2.600"/><path d="M7.600 17.200a4.700 4.200 0 0 1 9.400 0z"/></g>`,
};

// C. Building blocks: four squares, each a circle, a quarter circle, a half circle or a bar, in two tones.
const C = {
  hiring: (c, b, m) => `<g fill="${c}"><circle cx="6.500" cy="6.500" r="4.500"/><path d="M1 22.500v-4.750a5.250 5.250 0 0 1 10.500 0v4.750z"/></g><g fill="${m}"><circle cx="17.500" cy="6.500" r="4.500"/><path d="M12.500 22.500v-4.750a5.250 5.250 0 0 1 10.500 0v4.750z"/></g>`,
  onboarding: (c, b, m) => `<path d="M11.500 1.500v21H1.500v-11a10 10 0 0 1 10-10z" fill="${c}"/><path d="M12.500 1.500v21h10v-11a10 10 0 0 0-10-10z" fill="${m}"/><circle cx="8.700" cy="13" r="1.500" fill="${b}"/>`,
  receipts: (c, b, m) => `<path d="M3 1.500h18v9.500H3z" fill="${c}"/><path d="M3 12h18v7.500a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" fill="${m}"/><circle cx="12" cy="6.250" r="2.500" fill="${b}"/>`,
  communications: (c, b, m) => `<path d="M1.5 12L8.00 8.25A7.5 7.5 0 0 1 8.00 15.75z" fill="${c}"/><path d="M8.95 7.70L13.45 5.10A13.8 13.8 0 0 1 13.45 18.90L8.95 16.30A8.6 8.6 0 0 0 8.95 7.70z" fill="${m}"/><path d="M14.40 4.55L19.69 1.50A21 21 0 0 1 19.69 22.50L14.40 19.45A14.9 14.9 0 0 0 14.40 4.55z" fill="${c}"/>`,
  directory: (c, b, m) => `<g fill="${c}"><circle cx="6.500" cy="6.500" r="4.500"/><path d="M1 22.500v-4.750a5.250 5.250 0 0 1 10.500 0v4.750z"/></g><g fill="${m}"><rect x="13.500" y="2" width="9" height="4.200"/><rect x="13.500" y="7.400" width="9" height="4.200"/><rect x="13.500" y="12.800" width="9" height="4.200"/><rect x="13.500" y="18.200" width="9" height="4.200"/></g>`,
};

/** `on` is the drawing, `ground` the tile it sits on. */
export const tile = (key, size, on, ground, share = 66) =>
  `<span style="display:block;flex:none;width:${size}px;height:${size}px;border-radius:${size * 0.225}px;overflow:hidden;background:${ground}">${svg(size, A[key](on, ground, mid(on, ground, share)))}</span>`;
export const solid = (key, size, color, behind) => svg(size, B[key](color, behind));
export const blocks = (key, size, color, behind, share = 74) => svg(size, C[key](color, behind, mid(color, behind, share)));
