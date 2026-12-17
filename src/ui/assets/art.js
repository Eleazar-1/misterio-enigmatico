/** Ilustraciones originales en SVG: logotipo, iconos, sellos, mapa y vecinos de Villabruma. */

const svg = (viewBox, body, extra = '') => `<svg viewBox="${viewBox}" ${extra} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const INK = '#2b1d14';

// ------------------------------------------------------------------ iconos --
const icon = (body) => svg('0 0 24 24', `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</g>`);

export const icons = {
  lens: icon('<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5 21 21"/><path d="M7 9a3.5 3.5 0 0 1 3-2.500"/>'),
  key: icon('<circle cx="7" cy="7" r="3.800"/><circle cx="7" cy="7" r="1"/><path d="M9.800 9.800 20 20M16 16l2.500-2.500M18.500 18.500l2-2"/>'),
  watch: icon('<circle cx="12" cy="14" r="7.500"/><path d="M12 14V9.500M12 14l3 1.500M12 6.500V4M10 2.500h4"/>'),
  candle: icon('<path d="M9 11h6v10H9zM7 21h10M12 11V8.500"/><path d="M12 8c-2-1.500-1.500-3.500 0-5.500 1.500 2 2 4 0 5.500z" fill="currentColor"/><path d="M9 13.500c1 1.500 2 0 2 2"/>'),
  lock: icon('<rect x="5" y="11" width="14" height="9" rx="1.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 14.500v2"/>'),
  music: icon('<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/><path class="slash" d="M3 3l18 18"/>'),
  pencil: icon('<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500M5 15.500l3.500 3.500"/>'),
  eraser: icon('<path d="M9 19.500l-5-5L14 4.500l6 6-9 9zM9 9.500l6 6M6 19.500h14"/>'),
  undo: icon('<path d="M8 5L4 9l4 4M4 9h9.500a5.500 5.500 0 0 1 0 11H8"/>'),
  trash: icon('<path d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13M10.500 10.500v6M13.500 10.500v6"/>'),
  seal: icon('<path d="M12 3l2 1.800 2.700-.3.800 2.500 2.300 1.300-.8 2.700.8 2.700-2.300 1.300-.8 2.500-2.700-.3L12 19l-2-1.800-2.700.3-.8-2.500-2.300-1.300.8-2.700-.8-2.700 2.300-1.300.8-2.500 2.700.3z"/><path d="M9 11l2 2 4-4"/>'),
};

// --------------------------------------------------------------- logotipo --
export const logo = svg('0 -40 420 270', `
  <defs><path id="curva" d="M40 112 Q210 42 380 112"/></defs>
  <g fill="none" stroke="#b08d3c" stroke-width="2.500" stroke-linecap="round">
    <path d="M60 178c30-26 62-22 70-4s-18 24-20 10 24-24 60-12M360 178c-30-26-62-22-70-4s18 24 20 10-24-24-60-12"/>
    <path d="M30 128c-14-30 6-58 34-60M390 128c14-30-6-58-34-60"/>
  </g>
  <g transform="translate(206 -8) scale(.8)">
    <circle r="27" fill="#f3e6c8" fill-opacity=".9" stroke="#b08d3c" stroke-width="5"/>
    <circle r="21" fill="none" stroke="#7a5230" stroke-width="1"/>
    <path d="M19 19 46 46" stroke="#7a5230" stroke-width="9" stroke-linecap="round"/>
    <path d="M19 19 46 46" stroke="#b08d3c" stroke-width="3" stroke-linecap="round"/>
    <circle cy="-5" r="6.500" fill="${INK}"/><path d="M0-3-6 14H6z" fill="${INK}"/>
  </g>
  <text font-family="'IM Fell English SC', Georgia, serif" font-size="66" text-anchor="middle" fill="currentColor" letter-spacing="2">
    <textPath href="#curva" startOffset="50%">Misterio</textPath></text>
  <text x="210" y="162" font-family="'IM Fell English SC', Georgia, serif" font-size="58" text-anchor="middle" fill="currentColor" letter-spacing="3">Enigmático</text>
  <g transform="translate(210 198)" fill="none" stroke="#b08d3c" stroke-width="4" stroke-linecap="round">
    <circle cx="-62" r="11"/><circle cx="-62" r="3.500"/><path d="M-51 0H66M50 0v11M60 0v14"/>
  </g>`, 'role="img" aria-label="Misterio Enigmático"');

// -------------------------------------------------------------- sellos --
const SEAL_PATH = 'M50 4c8 0 11 7 18 8s15 0 19 7-1 13 3 20 8 12 4 20-11 7-15 14-4 14-12 17-12-3-20-1-13 6-20 2-7-11-13-16S2 67 4 58s7-10 8-18-3-14 3-20 13-3 19-7S42 4 50 4z';
/** Sello de lacre con una inicial o símbolo corto. */
export const seal = (color, mark) => svg('0 0 100 100', `
  <path d="${SEAL_PATH}" fill="${color}"/>
  <path d="${SEAL_PATH}" fill="#000" opacity=".16" transform="translate(5 7) scale(.94)"/>
  <circle cx="48" cy="48" r="29" fill="${color}" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
  <path d="M26 36a27 27 0 0 1 22-16" stroke="#fff" stroke-opacity=".45" stroke-width="4" fill="none" stroke-linecap="round"/>
  <text x="48" y="60" font-size="34" text-anchor="middle" fill="#fff" fill-opacity=".92" font-family="'IM Fell English SC', Georgia, serif">${mark}</text>`);
export const PLAYER_COLORS = { 1: '#3b5873', 2: '#7b2d26' };

// ---------------------------------------------------------------- mapa --
const house = (x, y, roof, w = 26) => `<g transform="translate(${x} ${y})" stroke="${INK}" stroke-width="1.200" stroke-linejoin="round">
  <path d="M0 0h${w}v${w * 0.7}H0z" fill="#ead7ad"/><path d="M-4 0 ${w / 2}-${w * 0.55} ${w + 4} 0z" fill="${roof}"/>
  <path d="M${w * 0.38} ${w * 0.7}v-${w * 0.36}h${w * 0.24}v${w * 0.36}" fill="#7a5230"/><path d="M${w * 0.1} ${w * 0.2}h${w * 0.18}v${w * 0.18}H${w * 0.1}z" fill="#b08d3c"/></g>`;
const tree = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0v10" stroke="#7a5230" stroke-width="2.500"/><circle cy="-6" r="9" fill="#2f4a3a" opacity=".8"/><circle cx="4" cy="-9" r="5" fill="#5d7a5c" opacity=".8"/></g>`;

/** Contenido del mapa (300×300); lo comparten el tablero, la portada y el puzzle deslizante. */
export const mapBody = `
  <rect width="300" height="300" fill="#e6d2a2"/>
  <path d="M0 0h300v60c-60 30-90-10-150 12S40 66 0 88z" fill="#c9c79b" opacity=".7"/>
  <path d="M0 250c50-20 90 14 150 0s90-30 150-12v62H0z" fill="#c3b98a" opacity=".7"/>
  <path d="M-10 196c60-34 96 22 150-10s70-92 170-76" fill="none" stroke="#7f9aa3" stroke-width="22" opacity=".85"/>
  <path d="M-10 190c60-34 96 22 150-10s70-92 170-76M-10 202c60-34 96 22 150-10" fill="none" stroke="#e8efe6" stroke-width="1.500" opacity=".7"/>
  <g fill="none" stroke="#f6ecd2" stroke-width="9" stroke-linecap="round"><path d="M34 34C80 90 90 120 110 150s10 70 60 120M110 150c50-10 60-60 130-110M60 262c50-30 120-20 200-30"/></g>
  <g fill="none" stroke="#b79a68" stroke-width="1" stroke-dasharray="4 4"><path d="M34 34C80 90 90 120 110 150s10 70 60 120M110 150c50-10 60-60 130-110M60 262c50-30 120-20 200-30"/></g>
  <g stroke="${INK}" stroke-width="1.500"><path d="M98 168l26 22M104 160l26 22" stroke="#7a5230" stroke-width="3"/></g>
  <g transform="translate(138 96)" stroke="${INK}" stroke-width="1.300" stroke-linejoin="round">
    <path d="M0 0h24v46H0z" fill="#ead7ad"/><path d="M-4 0 12-28 28 0z" fill="#7b2d26"/><circle cx="12" cy="13" r="8" fill="#f6ecd2"/><path d="M12 13V8M12 13l3 2"/><path d="M8 46V34h8v12" fill="#7a5230"/></g>
  ${house(30, 60, '#7b2d26')}${house(64, 110, '#3b5873')}${house(196, 44, '#2f4a3a', 30)}${house(246, 72, '#7b2d26')}
  ${house(206, 172, '#3b5873')}${house(250, 190, '#7a5230', 24)}${house(34, 214, '#2f4a3a')}${house(112, 222, '#7b2d26', 30)}${house(196, 246, '#7a5230')}
  ${tree(20, 130)}${tree(40, 144, 0.8)}${tree(118, 48)}${tree(172, 30, 0.8)}${tree(274, 150)}${tree(284, 266, 1.1)}${tree(90, 276)}${tree(16, 276, 0.9)}${tree(180, 214, 0.8)}
  <g transform="translate(268 26)" fill="none" stroke="${INK}" stroke-width="1.200"><circle r="14"/><path d="M0-18 4 0 0 18-4 0z" fill="#7b2d26"/><path d="M-18 0 0-4 18 0 0 4z" fill="#b08d3c"/></g>`;
export const villageMap = svg('0 0 300 300', mapBody, 'preserveAspectRatio="xMidYMid slice"');

// ------------------------------------------------------------- personajes --
const SKINS = ['#e8c49a', '#d9a878', '#c08a5c', '#f0d2b0'];

/**
 * Retrato a plumilla y acuarela construido por piezas.
 * hat: gorra|chistera|boina|cofia|paja|ninguno · hair: color · extra: rasgos añadidos
 */
function portrait({ skin = 0, hair, hairStyle = 'corto', hat = 'ninguno', hatColor = INK, coat, scarf, extra = '' }) {
  const hairShapes = {
    corto: 'M28 46c-3-24 12-32 24-31s24 10 20 31c-4-12-12-16-22-16s-18 4-22 16z',
    mono: 'M27 48c-4-26 10-34 23-34s27 8 23 34c-4-14-13-19-23-19s-19 5-23 19zM40 14a11 9 0 1 1 20 0z',
    largo: 'M25 76c-6-44 4-62 25-62s31 18 25 62c-4-4-6-20-7-32-5-9-11-12-18-12s-13 3-18 12c-1 12-3 28-7 32z',
    calvo: 'M27 50c-4-4-3-12 0-14 0 6 1 10 3 14zM73 50c4-4 3-12 0-14 0 6-1 10-3 14z',
  };
  const hats = {
    ninguno: '',
    gorra: `<path d="M26 34c0-18 14-24 25-24s24 7 23 22l12 5c-16 3-44 2-60-3z" fill="${hatColor}"/>`,
    chistera: `<path d="M34 28V2h32v26z" fill="${hatColor}"/><path d="M22 28h56v5H22z" fill="${hatColor}"/><path d="M34 21h32v6H34z" fill="#b08d3c"/>`,
    boina: `<path d="M24 32c-6-18 16-26 34-22s24 16 18 22c-14-5-36-6-52 0z" fill="${hatColor}"/><path d="M50 10V5" stroke="${INK}" stroke-width="2"/>`,
    cofia: `<path d="M24 38C18 12 36 4 50 4s32 8 26 34c-8-12-16-15-26-15s-18 3-26 15z" fill="#f6ecd2"/>`,
    paja: `<path d="M34 26c0-16 8-18 16-18s16 2 16 18z" fill="#d9b96a"/><path d="M14 28c20-6 52-6 72 0-20 7-52 7-72 0z" fill="#d9b96a"/><path d="M34 22h32v4H34z" fill="${hatColor}"/>`,
  };
  return svg('0 0 100 110', `
    <ellipse cx="50" cy="58" rx="46" ry="48" fill="#b9a273" opacity=".35"/><ellipse cx="44" cy="52" rx="36" ry="42" fill="#f6ecd2" opacity=".5"/>
    <g stroke="${INK}" stroke-width="1.500" stroke-linejoin="round" stroke-linecap="round">
      <path d="M12 110c2-24 18-30 38-30s36 6 38 30z" fill="${coat}"/>
      <path d="M43 70h14v14c-4 5-10 5-14 0z" fill="${SKINS[skin]}"/>
      <path d="M29 46c0-18 10-25 21-25s21 7 21 25c0 17-11 30-21 30S29 63 29 46z" fill="${SKINS[skin]}"/>
      <path d="${hairShapes[hairStyle]}" fill="${hair}"/>${hats[hat]}
      ${scarf ? `<path d="M34 78c8 7 24 7 32 0l3 8c-10 8-28 8-38 0z" fill="${scarf}"/><path d="M58 86l6 22h-9l-4-20z" fill="${scarf}"/>` : '<path d="M43 80l7 10 7-10" fill="#f6ecd2"/>'}
      <g fill="${INK}" stroke="none"><circle cx="42" cy="48" r="2"/><circle cx="58" cy="48" r="2"/></g>
      <path d="M37 42c3-2 6-2 8 0M55 42c3-2 6-2 8 0M50 50l-2 7h4M44 64c4 3 8 3 12 0" fill="none"/>
      <g stroke="none" fill="#b5533c" opacity=".25"><circle cx="37" cy="57" r="4.500"/><circle cx="63" cy="57" r="4.500"/></g>${extra}</g>`);
}

const glasses = '<g fill="#f6ecd2" fill-opacity=".35"><circle cx="41" cy="48" r="7.500"/><circle cx="59" cy="48" r="7.500"/></g><path d="M48.500 48h3M33.500 47l-4-2M66.500 47l4-2" fill="none"/>';
const moustache = (color) => `<path d="M50 60c-4-3-10-1-13 3 5 1 10 1 13-1 3 2 8 2 13 1-3-4-9-6-13-3z" fill="${color}"/>`;
const beard = (color) => `<path d="M31 54c2 22 12 28 19 28s17-6 19-28c-5 8-10 7-19 7s-14 1-19-7z" fill="${color}"/><path d="M45 66c3 2 7 2 10 0" fill="none"/>`;

export const CHARACTERS = {
  elvira: { name: 'Doctora Elvira Montenebro', svg: portrait({ skin: 0, hair: '#4a2c1c', hairStyle: 'mono', coat: '#7a5230', scarf: '#2f4a3a', extra: glasses }) },
  bruno: { name: 'Bruno', svg: portrait({ skin: 3, hair: '#a0612c', hat: 'gorra', hatColor: '#5b4632', coat: '#3b5873', extra: '<path d="M22 84 70 110" stroke-width="4" stroke="#7a5230"/>' }) },
  relojero: { name: 'Anselmo, el relojero', svg: portrait({ skin: 0, hair: '#d8d0c0', hairStyle: 'calvo', coat: '#4d4033', extra: `<circle cx="59" cy="48" r="8" fill="#f6ecd2" fill-opacity=".4"/><path d="M67 50c5 12 2 22-4 32" fill="none" stroke="#b08d3c"/>${moustache('#d8d0c0')}` }) },
  bibliotecaria: { name: 'Leonor, la bibliotecaria', svg: portrait({ skin: 2, hair: '#2a1a12', hairStyle: 'mono', coat: '#7b2d26', extra: glasses }) },
  barquera: { name: 'Marina, la barquera', svg: portrait({ skin: 1, hair: '#6b3a1e', hairStyle: 'largo', hat: 'paja', hatColor: '#3b5873', coat: '#52707c' }) },
  panadero: { name: 'Tobías, el panadero', svg: portrait({ skin: 3, hair: '#5a3a22', hat: 'boina', hatColor: '#f6ecd2', coat: '#e8dcc0', extra: moustache('#5a3a22') }) },
  joyero: { name: 'Casimiro, el joyero', svg: portrait({ skin: 1, hair: '#1f1712', hat: 'chistera', coat: '#33293a', extra: moustache('#1f1712') }) },
  posadera: { name: 'Remedios, la posadera', svg: portrait({ skin: 0, hair: '#8a4a2a', hat: 'cofia', coat: '#7a6a3a' }) },
  alcaldesa: { name: 'Doña Úrsula, la alcaldesa', svg: portrait({ skin: 2, hair: '#8d8478', hairStyle: 'mono', coat: '#2f4a3a', extra: '<path d="M26 84 64 110" stroke="#7b2d26" stroke-width="7"/>' }) },
  florista: { name: 'Violeta, la florista', svg: portrait({ skin: 3, hair: '#b5742e', hairStyle: 'largo', coat: '#6d7f5a', extra: '<g fill="#7b2d26" stroke-width="1"><circle cx="69" cy="30" r="4"/><circle cx="75" cy="35" r="4"/><circle cx="68" cy="37" r="4"/></g>' }) },
  cartero: { name: 'Hilario, el cartero', svg: portrait({ skin: 1, hair: '#3a2a1c', hat: 'gorra', hatColor: '#3b5873', coat: '#3b5873', extra: moustache('#3a2a1c') }) },
  sastre: { name: 'Fermín, el sastre', svg: portrait({ skin: 2, hair: '#3a2a1c', coat: '#5a3d4a', extra: `${glasses}<path d="M36 80c-4 10-4 18-2 30M64 80c4 10 4 18 2 30" fill="none" stroke="#d9b96a" stroke-width="4"/>` }) },
  farolero: { name: 'Gaspar, el farolero', svg: portrait({ skin: 0, hair: '#6a5a4a', hat: 'boina', hatColor: '#4d4033', coat: '#5b4632', extra: beard('#8a7a66') }) },
  pastor: { name: 'Eloy, el pastor', svg: portrait({ skin: 1, hair: '#7a6a58', hat: 'paja', hatColor: '#7a5230', coat: '#8a7448', extra: beard('#7a6a58') }) },
  medico: { name: 'Doctor Arístides', svg: portrait({ skin: 2, hair: '#d8d0c0', hat: 'chistera', coat: '#3a3a3a', extra: `${glasses}${moustache('#d8d0c0')}` }) },
  banquero: { name: 'Don Celedonio, el banquero', svg: portrait({ skin: 3, hair: '#9a8a70', hairStyle: 'calvo', coat: '#4a3a2a', extra: `<circle cx="59" cy="48" r="8" fill="#f6ecd2" fill-opacity=".4"/>${beard('#9a8a70')}` }) },
};
