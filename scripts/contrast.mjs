// Prints WCAG contrast ratios for the theme colours. Usage: node scripts/contrast.mjs
const L = (hex) => {
  const c = hex.match(/\w\w/g).map((h) => parseInt(h, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
export const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const fg = { text: '#10291c', accent: '#1f3f94', ok: '#164a2c', warn: '#6e2e00' };
const bg = { bg: '#ffffff', surface: '#eef4f0', today: '#e3eefc' };
for (const [fn, f] of Object.entries(fg)) for (const [bn, b] of Object.entries(bg)) console.log(fn.padEnd(7), 'on', bn.padEnd(8), ratio(f, b).toFixed(2));
