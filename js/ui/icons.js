/* Schlichte Linien-Icons (24x24), als SVG-Elemente erzeugt. Keine externe Icon-Bibliothek. */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICONS = {
  home: [['path', { d: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' }]],
  target: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['circle', { cx: 12, cy: 12, r: 5 }],
    ['circle', { cx: 12, cy: 12, r: 1, fill: 'currentColor' }],
  ],
  stopwatch: [
    ['circle', { cx: 12, cy: 13.5, r: 7.5 }],
    ['path', { d: 'M12 9.5v4l2.5 2' }],
    ['path', { d: 'M9.5 2.5h5' }],
  ],
  chart: [
    ['path', { d: 'M5 20v-7M12 20V5M19 20v-10' }],
    ['path', { d: 'M3 20.5h18' }],
  ],
  sliders: [
    ['path', { d: 'M4 7h9M19 7h1M4 17h1M11 17h9' }],
    ['circle', { cx: 16, cy: 7, r: 2.5 }],
    ['circle', { cx: 8, cy: 17, r: 2.5 }],
  ],
  check: [['path', { d: 'm5 12.5 4.5 4.5L19 7.5' }]],
  chevron: [['path', { d: 'm9 5 7 7-7 7' }]],
  arrowLeft: [['path', { d: 'M19 12H5M11 6l-6 6 6 6' }]],
  back: [['path', { d: 'M15 4 7 12l8 8' }]],
  close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
  undo: [
    ['path', { d: 'M9 14 4 9l5-5' }],
    ['path', { d: 'M4 9h11a5 5 0 0 1 0 10h-3' }],
  ],
  info: [
    ['circle', { cx: 12, cy: 12, r: 9 }],
    ['path', { d: 'M12 11v5.5' }],
    ['circle', { cx: 12, cy: 7.8, r: 0.6, fill: 'currentColor' }],
  ],
};

/**
 * @param {string} name   Name des Icons (siehe ICONS)
 * @param {{size?: number, className?: string}} [opts]
 */
export function icon(name, { size = 24, className = '' } = {}) {
  const shapes = ICONS[name];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (className) svg.setAttribute('class', className);

  for (const [tag, attrs] of shapes ?? []) {
    const shape = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, String(value));
    svg.append(shape);
  }
  return svg;
}

export const ICON_NAMES = Object.keys(ICONS);
