/**
 * Hand-crafted flat workshop illustrations for Plan Setup cards.
 * Intentional geometry, hard edges, no soft AI shadows.
 */
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public', 'planning-tools');

const C = {
  bg: '#F2EBE1',
  slate: '#3A4150',
  slateSoft: '#5A6272',
  orange: '#E4572E',
  orangeDeep: '#C44724',
  cream: '#FFF8F0',
  wood: '#C4A37A',
  line: '#3A4150',
};

function wrap(inner) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-hidden="true">
  <rect width="512" height="512" fill="${C.bg}"/>
  ${inner}
</svg>
`;
}

function hardShadow(content, dx = 5, dy = 5) {
  return `<g opacity="0.14" transform="translate(${dx} ${dy})" fill="${C.slate}">${content}</g>
  <g>${content}</g>`;
}

const arts = {
  scope: wrap(`
    ${hardShadow(`
      <rect x="146" y="96" width="190" height="280" rx="8" fill="${C.slate}"/>
    `)}
    <rect x="158" y="112" width="166" height="200" rx="4" fill="${C.cream}" stroke="${C.orange}" stroke-width="4"/>
    <path d="M190 160 H292 M190 200 H292 M190 240 H260" stroke="${C.slateSoft}" stroke-width="3" stroke-linecap="square"/>
    <path d="M210 280 L250 250 L290 280 Z" fill="none" stroke="${C.orange}" stroke-width="3"/>
    <circle cx="210" cy="280" r="4" fill="${C.orange}"/>
    <circle cx="290" cy="280" r="4" fill="${C.orange}"/>
    <g transform="rotate(-28 300 220)">
      <rect x="268" y="120" width="34" height="220" rx="4" fill="${C.orange}"/>
      <rect x="268" y="120" width="34" height="28" fill="${C.slate}"/>
      <polygon points="268,340 302,340 285,372" fill="${C.wood}"/>
      <polygon points="278,360 292,360 285,372" fill="${C.slate}"/>
    </g>
    <circle cx="340" cy="360" r="48" fill="${C.cream}" stroke="${C.orange}" stroke-width="6"/>
    <path d="M318 348 l10 10 18-22" fill="none" stroke="${C.slate}" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>
    <path d="M318 368 h44 M318 380 h32" stroke="${C.slateSoft}" stroke-width="4" stroke-linecap="square"/>
  `),

  assumptions: wrap(`
    ${hardShadow(`
      <rect x="130" y="110" width="220" height="280" rx="10" fill="${C.slate}"/>
    `)}
    <rect x="130" y="110" width="220" height="280" rx="10" fill="${C.cream}" stroke="${C.slate}" stroke-width="5"/>
    <rect x="130" y="110" width="220" height="48" rx="10" fill="${C.orange}"/>
    <rect x="130" y="142" width="220" height="16" fill="${C.orange}"/>
    <path d="M170 134 h100" stroke="${C.cream}" stroke-width="6" stroke-linecap="square"/>
    <rect x="158" y="190" width="28" height="28" rx="4" fill="${C.orange}"/>
    <path d="M164 204 l6 6 12-14" fill="none" stroke="${C.cream}" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter"/>
    <path d="M204 204 h110" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <rect x="158" y="246" width="28" height="28" rx="4" fill="none" stroke="${C.slate}" stroke-width="4"/>
    <path d="M204 260 h90" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <rect x="158" y="302" width="28" height="28" rx="4" fill="${C.orange}"/>
    <path d="M164 316 l6 6 12-14" fill="none" stroke="${C.cream}" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter"/>
    <path d="M204 316 h110" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <circle cx="360" cy="360" r="52" fill="${C.cream}" stroke="${C.orange}" stroke-width="6"/>
    <path d="M336 360 l14 14 28-30" fill="none" stroke="${C.slate}" stroke-width="6" stroke-linecap="square" stroke-linejoin="miter"/>
  `),

  risk: wrap(`
    ${hardShadow(`<circle cx="256" cy="256" r="150" fill="${C.slate}"/>`)}
    <circle cx="256" cy="256" r="118" fill="none" stroke="${C.cream}" stroke-width="3" opacity="0.35"/>
    <circle cx="256" cy="256" r="82" fill="none" stroke="${C.cream}" stroke-width="3" opacity="0.35"/>
    <circle cx="256" cy="256" r="46" fill="none" stroke="${C.cream}" stroke-width="3" opacity="0.35"/>
    <line x1="256" y1="106" x2="256" y2="406" stroke="${C.cream}" stroke-width="2" opacity="0.35"/>
    <line x1="106" y1="256" x2="406" y2="256" stroke="${C.cream}" stroke-width="2" opacity="0.35"/>
    <path d="M256 256 L360 170 A150 150 0 0 1 390 230 Z" fill="${C.orange}"/>
    <path d="M230 208 L282 208 L256 252 Z" fill="${C.orange}" stroke="${C.cream}" stroke-width="4" stroke-linejoin="miter"/>
    <rect x="250" y="220" width="12" height="20" fill="${C.cream}"/>
    <rect x="250" y="244" width="12" height="10" fill="${C.cream}"/>
    <rect x="248" y="98" width="16" height="20" fill="${C.cream}"/>
    <rect x="248" y="394" width="16" height="20" fill="${C.cream}"/>
    <rect x="98" y="248" width="20" height="16" fill="${C.cream}"/>
    <rect x="394" y="248" width="20" height="16" fill="${C.cream}"/>
  `),

  schedule: wrap(`
    ${hardShadow(`
      <rect x="118" y="140" width="180" height="200" rx="10" fill="${C.slate}"/>
    `)}
    <rect x="118" y="140" width="180" height="200" rx="10" fill="${C.cream}" stroke="${C.slate}" stroke-width="5"/>
    <rect x="118" y="140" width="180" height="44" rx="10" fill="${C.orange}"/>
    <rect x="118" y="168" width="180" height="16" fill="${C.orange}"/>
    <rect x="148" y="128" width="14" height="28" rx="3" fill="${C.slate}"/>
    <rect x="254" y="128" width="14" height="28" rx="3" fill="${C.slate}"/>
    <g fill="${C.slateSoft}">
      <circle cx="158" cy="220" r="7"/><circle cx="198" cy="220" r="7"/><circle cx="238" cy="220" r="7"/>
      <circle cx="158" cy="258" r="7"/><circle cx="198" cy="258" r="7"/><circle cx="238" cy="258" r="7"/>
      <circle cx="158" cy="296" r="7"/><circle cx="198" cy="296" r="7"/>
    </g>
    <circle cx="198" cy="258" r="7" fill="${C.orange}"/>
    ${hardShadow(`<circle cx="340" cy="280" r="88" fill="${C.slate}"/>`, 4, 4)}
    <circle cx="340" cy="280" r="88" fill="${C.cream}" stroke="${C.slate}" stroke-width="6"/>
    <circle cx="340" cy="280" r="6" fill="${C.orange}"/>
    <line x1="340" y1="280" x2="340" y2="220" stroke="${C.slate}" stroke-width="6" stroke-linecap="square"/>
    <line x1="340" y1="280" x2="388" y2="280" stroke="${C.orange}" stroke-width="5" stroke-linecap="square"/>
    <g fill="${C.slate}">
      <rect x="336" y="204" width="8" height="14"/>
      <rect x="336" y="342" width="8" height="14"/>
      <rect x="264" y="276" width="14" height="8"/>
      <rect x="402" y="276" width="14" height="8"/>
    </g>
  `),

  budget: wrap(`
    ${hardShadow(`
      <rect x="120" y="210" width="220" height="140" rx="16" fill="${C.slate}"/>
    `)}
    <rect x="120" y="210" width="220" height="140" rx="16" fill="${C.orange}"/>
    <rect x="136" y="226" width="188" height="108" rx="8" fill="${C.orangeDeep}"/>
    <circle cx="230" cy="280" r="28" fill="${C.cream}" stroke="${C.slate}" stroke-width="4"/>
    <path d="M230 262 v36" stroke="${C.slate}" stroke-width="4" stroke-linecap="square"/>
    <path d="M242 270 c0-10-24-10-24 2 c0 8 24 6 24 16 c0 12-24 12-24 2" fill="none" stroke="${C.slate}" stroke-width="4" stroke-linecap="square"/>
    <rect x="150" y="180" width="48" height="40" rx="4" fill="${C.wood}" stroke="${C.slate}" stroke-width="3"/>
    <rect x="210" y="168" width="48" height="52" rx="4" fill="${C.wood}" stroke="${C.slate}" stroke-width="3"/>
    <rect x="270" y="188" width="48" height="32" rx="4" fill="${C.wood}" stroke="${C.slate}" stroke-width="3"/>
    <g stroke="${C.slate}" stroke-width="4" fill="none" stroke-linecap="square">
      <path d="M360 320 V250"/>
      <path d="M392 320 V220"/>
      <path d="M424 320 V190"/>
    </g>
    <g fill="${C.orange}">
      <rect x="348" y="250" width="24" height="70"/>
      <rect x="380" y="220" width="24" height="100"/>
      <rect x="412" y="190" width="24" height="130"/>
    </g>
    <path d="M348 240 L436 168" stroke="${C.slate}" stroke-width="4"/>
    <polygon points="436,168 412,172 428,192" fill="${C.slate}"/>
  `),

  shopping_list: wrap(`
    ${hardShadow(`
      <path d="M170 150 h140 l24 180 h-188 z" fill="${C.slate}"/>
    `)}
    <path d="M170 150 h140 l24 180 h-188 z" fill="${C.orange}" stroke="${C.slate}" stroke-width="5" stroke-linejoin="miter"/>
    <path d="M198 150 C198 118 230 110 240 110 C250 110 282 118 282 150" fill="none" stroke="${C.slate}" stroke-width="8" stroke-linecap="square"/>
    <circle cx="210" cy="210" r="14" fill="${C.cream}"/>
    <circle cx="270" cy="210" r="14" fill="${C.cream}"/>
    ${hardShadow(`
      <rect x="300" y="250" width="120" height="150" rx="6" fill="${C.slate}"/>
    `, 4, 4)}
    <rect x="300" y="250" width="120" height="150" rx="6" fill="${C.cream}" stroke="${C.slate}" stroke-width="5"/>
    <rect x="300" y="250" width="120" height="28" fill="${C.slate}"/>
    <path d="M318 302 l10 10 18-20" fill="none" stroke="${C.orange}" stroke-width="5" stroke-linecap="square"/>
    <path d="M318 338 l10 10 18-20" fill="none" stroke="${C.orange}" stroke-width="5" stroke-linecap="square"/>
    <path d="M318 374 h70" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <g transform="translate(120 330)">
      <rect x="0" y="20" width="90" height="18" rx="2" fill="${C.slate}"/>
      <rect x="10" y="0" width="70" height="28" rx="4" fill="${C.orange}"/>
      <circle cx="22" cy="14" r="6" fill="${C.cream}"/>
      <circle cx="68" cy="14" r="6" fill="${C.cream}"/>
    </g>
  `),

  quality_control: wrap(`
    ${hardShadow(`
      <rect x="120" y="120" width="170" height="220" rx="8" fill="${C.slate}"/>
    `)}
    <rect x="120" y="120" width="170" height="220" rx="8" fill="${C.cream}" stroke="${C.slate}" stroke-width="5"/>
    <path d="M145 170 h120 M145 210 h120 M145 250 h90" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <path d="M145 290 l14 14 26-28" fill="none" stroke="${C.orange}" stroke-width="6" stroke-linecap="square" stroke-linejoin="miter"/>
    <g transform="translate(280 200)">
      <circle cx="70" cy="70" r="70" fill="none" stroke="${C.slate}" stroke-width="14"/>
      <circle cx="70" cy="70" r="52" fill="${C.cream}" stroke="${C.orange}" stroke-width="6"/>
      <path d="M50 72 l16 16 30-34" fill="none" stroke="${C.orange}" stroke-width="8" stroke-linecap="square" stroke-linejoin="miter"/>
      <rect x="118" y="118" width="22" height="70" rx="4" transform="rotate(40 118 118)" fill="${C.slate}"/>
    </g>
    <circle cx="360" cy="140" r="36" fill="${C.orange}" stroke="${C.slate}" stroke-width="4"/>
    <path d="M348 140 l8 8 16-18" fill="none" stroke="${C.cream}" stroke-width="5" stroke-linecap="square"/>
  `),

  communication_plan: wrap(`
    ${hardShadow(`
      <path d="M120 160 h160 v110 h-40 l-36 36 v-36 h-84 z" fill="${C.slate}"/>
    `)}
    <path d="M120 160 h160 v110 h-40 l-36 36 v-36 h-84 z" fill="${C.cream}" stroke="${C.slate}" stroke-width="5" stroke-linejoin="miter"/>
    <path d="M145 195 h110 M145 220 h90" stroke="${C.slateSoft}" stroke-width="5" stroke-linecap="square"/>
    <path d="M210 210 h150 v100 h-34 l-30 30 v-30 h-86 z" fill="${C.orange}" stroke="${C.slate}" stroke-width="5" stroke-linejoin="miter"/>
    <path d="M236 245 h100 M236 270 h72" stroke="${C.cream}" stroke-width="5" stroke-linecap="square"/>
    <g transform="translate(340 120) rotate(18)">
      <path d="M20 80 L20 30 L70 10 L70 100 Z" fill="${C.orange}" stroke="${C.slate}" stroke-width="4" stroke-linejoin="miter"/>
      <rect x="8" y="40" width="14" height="40" fill="${C.slate}"/>
      <path d="M78 28 Q108 55 78 82" fill="none" stroke="${C.slate}" stroke-width="5" stroke-linecap="square"/>
      <path d="M90 18 Q132 55 90 92" fill="none" stroke="${C.slateSoft}" stroke-width="4" stroke-linecap="square"/>
    </g>
  `),

  tool_rentals: wrap(`
    ${hardShadow(`
      <rect x="150" y="180" width="212" height="150" rx="12" fill="${C.slate}"/>
    `)}
    <rect x="150" y="180" width="212" height="150" rx="12" fill="${C.slate}"/>
    <rect x="168" y="198" width="176" height="90" rx="6" fill="${C.cream}"/>
    <rect x="186" y="214" width="50" height="58" rx="4" fill="${C.orange}"/>
    <rect x="248" y="214" width="50" height="58" rx="4" fill="${C.orangeDeep}"/>
    <rect x="310" y="214" width="18" height="58" rx="3" fill="${C.wood}"/>
    <rect x="190" y="300" width="70" height="16" rx="3" fill="${C.orange}"/>
    <circle cx="200" cy="350" r="28" fill="${C.slate}" stroke="${C.cream}" stroke-width="6"/>
    <circle cx="312" cy="350" r="28" fill="${C.slate}" stroke="${C.cream}" stroke-width="6"/>
    <circle cx="200" cy="350" r="10" fill="${C.orange}"/>
    <circle cx="312" cy="350" r="10" fill="${C.orange}"/>
    <path d="M228 350 h56" stroke="${C.slate}" stroke-width="10" stroke-linecap="square"/>
  `),

  waste_removal: wrap(`
    ${hardShadow(`
      <path d="M150 170 h212 l-20 190 h-172 z" fill="${C.slate}"/>
    `)}
    <path d="M150 170 h212 l-20 190 h-172 z" fill="${C.slate}" stroke="${C.slate}" stroke-width="2"/>
    <path d="M168 190 h176 l-14 150 h-148 z" fill="${C.cream}"/>
    <rect x="140" y="150" width="232" height="28" rx="4" fill="${C.orange}"/>
    <rect x="220" y="130" width="72" height="28" rx="4" fill="${C.orangeDeep}"/>
    <path d="M200 230 h112 M200 270 h112 M200 310 h80" stroke="${C.slateSoft}" stroke-width="6" stroke-linecap="square"/>
    <g transform="translate(340 300)">
      <circle cx="40" cy="40" r="40" fill="${C.orange}" stroke="${C.slate}" stroke-width="4"/>
      <path d="M40 18 v28 M28 34 h24" stroke="${C.cream}" stroke-width="6" stroke-linecap="square"/>
      <path d="M26 54 h28" stroke="${C.cream}" stroke-width="6" stroke-linecap="square"/>
    </g>
  `),

  expert_support: wrap(`
    ${hardShadow(`
      <circle cx="220" cy="210" r="90" fill="${C.slate}"/>
    `)}
    <circle cx="220" cy="210" r="90" fill="${C.cream}" stroke="${C.slate}" stroke-width="6"/>
    <circle cx="220" cy="190" r="36" fill="${C.orange}"/>
    <path d="M160 280 C160 240 280 240 280 280" fill="${C.slate}"/>
    <g transform="translate(300 250)">
      <rect x="0" y="20" width="120" height="70" rx="12" fill="${C.orange}" stroke="${C.slate}" stroke-width="5"/>
      <path d="M30 20 C30 0 90 0 90 20" fill="none" stroke="${C.slate}" stroke-width="8"/>
      <circle cx="42" cy="52" r="8" fill="${C.cream}"/>
      <circle cx="78" cy="52" r="8" fill="${C.cream}"/>
      <path d="M50 72 h20" stroke="${C.cream}" stroke-width="5" stroke-linecap="square"/>
    </g>
    <path d="M340 180 l18 -28 M360 180 l18 -28 M380 180 l18 -28" stroke="${C.orange}" stroke-width="6" stroke-linecap="square"/>
  `),
};

for (const [name, svg] of Object.entries(arts)) {
  const path = join(outDir, `${name}.svg`);
  writeFileSync(path, svg, 'utf8');
  console.log('wrote', path);
}
