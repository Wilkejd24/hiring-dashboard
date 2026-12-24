/** Round two: today's four pictures, redrawn the way the church's symbol is drawn. One color (`currentColor`), true circles, straight square-ended bars, and the symbol's one square corner at the top right. */
const svg = (size, inner) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="display:block;flex:none">${inner}</svg>`;

// Solid, with the details cut out as bars, as the cross is cut out of the symbol.
const cut = (id, bars, shape) => `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><path d="M0 0h24v24H0z" fill="#fff"/><g fill="#000" stroke="#000" stroke-width="0">${bars}</g></mask><g fill="currentColor" mask="url(#${id})">${shape}</g>`;
let n = 0;
const SOLID = {
  hiring: () => `<g fill="currentColor"><circle cx="8.250" cy="6" r="4.500"/><path d="M1 22.500V19.500A7.250 7.250 0 0 1 8.250 12.250H15.500V22.500z"/><path d="M15 1.500a4.500 4.500 0 0 1 0 9z"/><path d="M17.500 12.250A5.500 5.500 0 0 1 23 17.750V22.500H17.500z"/></g>`,
  onboarding: () => cut(`k${n++}`, `<path d="M6.900 0h10.200v6.200H6.900z"/><path d="M7.500 13.700l3.300 3.300 6-6" fill="none" stroke-width="2.700"/>`, `<path d="M3 6A3 3 0 0 1 6 3H21V20a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z"/>`) + `<path d="M8.300 3A2 2 0 0 1 10.300 1H15.700V4.800H8.300z" fill="currentColor"/>`,
  receipts: () => cut(`k${n++}`, `<path d="M16 6.600H10.200a2.200 2.200 0 0 0 0 4.400h3.600a2.200 2.200 0 0 1 0 4.400H8M12 4.200V17.800" fill="none" stroke-width="2"/>`, `<path d="M3.500 4.500A3.500 3.500 0 0 1 7 1H20.500V23l-2.830-2.600L14.830 23 12 20.400 9.170 23 6.330 20.400 3.500 23z"/>`),
  communications: () => cut(`k${n++}`, `<path d="M8.300 5h2.300v13H8.300z"/>`, `<path d="M8.300 7.250H11L22.500 1.500V20.500L11 15H5.400A3.900 3.900 0 0 1 5.400 7.250z"/>`) + `<path d="M4 16.700H8.500V22.800H7A3 3 0 0 1 4 19.800z" fill="currentColor"/>`,
  directory: () => cut(`k${n++}`, `<circle cx="13" cy="8.700" r="2.900"/><path d="M8 18.500v-1a4 4 0 0 1 4-4h6v5z"/>`, `<path d="M5 4A3 3 0 0 1 8 1H21V20a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2 5h4.500v2.700H2zM2 10.650h4.500v2.700H2zM2 16.300h4.500V19H2z"/>`),
};

// Lines, as today, but as thick as the symbol's bars allow, with square ends and the one square corner.
const l = (d, w = 2.3) => `<g fill="none" stroke="currentColor" stroke-width="${w}" stroke-miterlimit="8">${d}</g>`;
const LINE = {
  hiring: () => l(`<circle cx="8.500" cy="6.700" r="4"/><path d="M2 22V20.250A6 6 0 0 1 8 14.250H15V22M15.300 2.700a4 4 0 0 1 0 8M18 14.250A4 4 0 0 1 22 18.250V22"/>`),
  onboarding: () => l(`<path d="M8 4.200H6.500A2.700 2.700 0 0 0 3.800 6.900V19.300A2.700 2.700 0 0 0 6.500 22H17.500A2.700 2.700 0 0 0 20.200 19.300V4.200H16"/><path d="M8.500 2.200H15.500V6.200H8.500zM8 14l2.900 2.900L16.200 11.600"/>`),
  receipts: () => l(`<path d="M4.200 20.800V5A2.800 2.800 0 0 1 7 2.200H19.800V20.800L17.200 18.700 14.600 20.800 12 18.700 9.400 20.800 6.800 18.700z"/>`) + l(`<path d="M15.600 7.300H10.500a1.900 1.900 0 0 0 0 3.800h3a1.900 1.900 0 0 1 0 3.800H8.400M12 5.200V17"/>`, 1.8),
  communications: () => l(`<path d="M21 3.200V18.800L10.500 14.700H6A3.350 3.350 0 0 1 6 8H10.500z"/><path d="M6.500 14.700V18.700A2.600 2.600 0 0 0 9.100 21.300H11V14.700"/>`),
  directory: () => l(`<path d="M5.200 5A2.800 2.800 0 0 1 8 2.200H20.800V19A2.800 2.800 0 0 1 18 21.800H8A2.800 2.800 0 0 1 5.200 19zM2 7h6M2 12h6M2 17h6"/><circle cx="14" cy="9.200" r="2.300"/><path d="M10.500 18V17A2.800 2.800 0 0 1 13.300 14.200H17.500V18"/>`),
};
export const solid2 = (key, size) => svg(size, SOLID[key]());
export const line2 = (key, size) => svg(size, LINE[key]());
