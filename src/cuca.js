// Cuca: o personagem do app. Um cérebro fofinho com pés e mãos, desenhado do zero em SVG.
// Traço simples, contorno grosso e cores chapadas; o "divergente" é um tênis de cada cor.
// Nunca fica triste nem cobra nada: no máximo dorme quando você descansa.
//
// cucaSvg({ pose, fase, tam })
//   pose: 'feliz' | 'dormindo' | 'festa' | 'foco' | 'respira'
//   fase: 1..4 (cresce com o nível: 1 bebê, 2 broto, 3 cachecol, 4 estrelas)
//   tam:  largura em px (a altura acompanha)

const COR = {
  linha: '#4a3a40', pele: '#f7a8bb', dobra: '#d97a92', bochecha: '#ff7f93', brilho: '#ffffff',
  tenisA: '#6fc2b8', tenisB: '#f2b84b', sola: '#ffffff', folha: '#7cc47a', cachecol: '#8fb3ff', estrela: '#f2b84b', fone: '#6b7bd6',
};
const W = 5; // espessura do contorno

// Os "gomos" do cérebro: círculos que, juntos, fazem a silhueta.
const GOMOS = [
  [100, 88, 58], [52, 96, 30], [62, 64, 30], [96, 50, 32], [132, 56, 30], [156, 82, 29],
  [152, 112, 26], [120, 122, 28], [80, 124, 28], [50, 116, 24],
];

function corpo() {
  const contorno = GOMOS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r + W / 2}" fill="${COR.linha}"/>`).join('');
  const recheio = GOMOS.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r - W / 2}" fill="${COR.pele}"/>`).join('');
  // dobrinhas: só em cima, para o rosto ficar limpo
  const dobras = [
    'M100 30 q-9 13 0 26 q9 12 0 24',
    'M56 62 q9 -9 19 0',
    'M128 46 q9 2 12 11',
    'M150 78 q-11 -2 -16 7',
    'M70 82 q-6 6 -2 13',
  ].map(d => `<path d="${d}" fill="none" stroke="${COR.dobra}" stroke-width="4" stroke-linecap="round"/>`).join('');
  return contorno + recheio + dobras;
}

function rosto(pose) {
  const bochechas = `<ellipse cx="66" cy="114" rx="10" ry="6.5" fill="${COR.bochecha}" opacity=".45"/><ellipse cx="134" cy="114" rx="10" ry="6.5" fill="${COR.bochecha}" opacity=".45"/>`;
  let olhos, boca;
  if (pose === 'dormindo' || pose === 'respira') {
    olhos = `<path d="M74 102 q8 7 16 0 M110 102 q8 7 16 0" fill="none" stroke="${COR.linha}" stroke-width="4.5" stroke-linecap="round"/>`;
    boca = pose === 'respira'
      ? `<ellipse cx="100" cy="118" rx="5" ry="4" fill="${COR.linha}"/>`
      : `<path d="M95 117 q5 3 10 0" fill="none" stroke="${COR.linha}" stroke-width="4" stroke-linecap="round"/>`;
  } else {
    olhos = `<circle cx="81" cy="100" r="9.5" fill="${COR.linha}"/><circle cx="119" cy="100" r="9.5" fill="${COR.linha}"/>`
      + `<circle cx="84.2" cy="96.4" r="3.2" fill="${COR.brilho}"/><circle cx="122.2" cy="96.4" r="3.2" fill="${COR.brilho}"/>`;
    boca = pose === 'festa'
      ? `<path d="M90 111 q10 14 20 0 z" fill="${COR.linha}" stroke="${COR.linha}" stroke-width="3" stroke-linejoin="round"/><path d="M95 116 q5 4 10 0" fill="${COR.bochecha}" />`
      : `<path d="M92 112 q8 8 16 0" fill="none" stroke="${COR.linha}" stroke-width="4.5" stroke-linecap="round"/>`;
  }
  return bochechas + olhos + boca;
}

function bracos(pose) {
  const traco = d => `<path d="${d}" fill="none" stroke="${COR.linha}" stroke-width="7" stroke-linecap="round"/>`;
  const mao = (x, y) => `<circle cx="${x}" cy="${y}" r="9" fill="${COR.pele}" stroke="${COR.linha}" stroke-width="${W}"/>`;
  // os braços saem da lateral do corpo (x≈26 e x≈174) para ficarem visíveis
  if (pose === 'festa') return traco('M30 100 q-20 -6 -24 -36') + mao(6, 60) + traco('M170 100 q20 -6 24 -36') + mao(194, 60);
  if (pose === 'respira') return traco('M28 112 q-18 4 -20 24') + mao(8, 138) + traco('M172 112 q18 4 20 24') + mao(192, 138);
  if (pose === 'foco') return traco('M28 118 q-16 8 -14 28') + mao(14, 148) + traco('M172 112 q22 -4 22 -26') + mao(194, 84);
  return traco('M28 114 q-20 6 -22 30') + mao(6, 146) + traco('M172 114 q20 6 22 30') + mao(194, 146);
}

function pernas() {
  const traco = d => `<path d="${d}" fill="none" stroke="${COR.linha}" stroke-width="7" stroke-linecap="round"/>`;
  const tenis = (x, cor, vira) => `<g transform="translate(${x} 176) scale(${vira} 1)"><path d="M-6 -8 h10 a14 10 0 0 1 14 10 v2 h-30 v-4 a8 8 0 0 1 6 -8z" fill="${cor}" stroke="${COR.linha}" stroke-width="${W}" stroke-linejoin="round"/><path d="M-12 2 h30" stroke="${COR.sola}" stroke-width="3" stroke-linecap="round"/></g>`;
  return traco('M86 146 v20') + traco('M114 146 v20') + tenis(82, COR.tenisA, -1) + tenis(118, COR.tenisB, 1);
}

function acessorios(pose, fase) {
  let a = '';
  if (fase >= 2) a += `<path d="M100 22 q-2 -12 6 -18" fill="none" stroke="${COR.linha}" stroke-width="4" stroke-linecap="round"/><path d="M104 8 q12 -8 20 2 q-10 8 -20 -2z" fill="${COR.folha}" stroke="${COR.linha}" stroke-width="3.5" stroke-linejoin="round"/>`;
  if (fase >= 3) a += `<path d="M62 138 q38 16 76 0 l-2 10 q-36 14 -72 0z" fill="${COR.cachecol}" stroke="${COR.linha}" stroke-width="${W - 1}" stroke-linejoin="round"/><path d="M122 146 l6 20 l10 -4 l-4 -18" fill="${COR.cachecol}" stroke="${COR.linha}" stroke-width="${W - 1}" stroke-linejoin="round"/>`;
  if (fase >= 4) a += [[22, 30, 7], [182, 34, 6], [176, 8, 4]].map(([x, y, r]) => `<path d="M${x} ${y - r * 1.6} l${r * .45} ${r * 1.15} l${r * 1.15} ${r * .45} l${-r * 1.15} ${r * .45} l${-r * .45} ${r * 1.15} l${-r * .45} ${-r * 1.15} l${-r * 1.15} ${-r * .45} l${r * 1.15} ${-r * .45}z" fill="${COR.estrela}" stroke="${COR.linha}" stroke-width="2.5" stroke-linejoin="round"/>`).join('');
  if (pose === 'foco') a += `<path d="M38 92 q0 -74 62 -78 q62 4 62 78" fill="none" stroke="${COR.linha}" stroke-width="12" stroke-linecap="round"/><path d="M38 92 q0 -74 62 -78 q62 4 62 78" fill="none" stroke="${COR.fone}" stroke-width="6" stroke-linecap="round"/>`
    + `<rect x="24" y="80" width="22" height="34" rx="10" fill="${COR.fone}" stroke="${COR.linha}" stroke-width="${W}"/><rect x="154" y="80" width="22" height="34" rx="10" fill="${COR.fone}" stroke="${COR.linha}" stroke-width="${W}"/>`;
  if (pose === 'dormindo') a += `<text x="160" y="40" font-family="system-ui, sans-serif" font-weight="800" font-size="22" fill="${COR.linha}">z</text><text x="176" y="22" font-family="system-ui, sans-serif" font-weight="800" font-size="15" fill="${COR.linha}">z</text>`;
  if (pose === 'festa') a += [[14, 40, COR.tenisA], [186, 44, COR.tenisB], [30, 12, COR.cachecol], [170, 12, COR.bochecha]].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="7" height="12" rx="2" fill="${c}" transform="rotate(${x < 100 ? -25 : 25} ${x} ${y})"/>`).join('');
  return a;
}

export function cucaSvg({ pose = 'feliz', fase = 1, tam = 140, classe = '' } = {}) {
  const f = Math.max(1, Math.min(4, fase | 0));
  // bebê é um pouco menor; o desenho cresce até a fase 3
  const esc = [0.82, 0.9, 1, 1][f - 1];
  return `<svg class="cuca ${classe}" viewBox="-14 -8 228 204" width="${tam}" height="${tam}" role="img" aria-label="Cuca, o cérebro do app" xmlns="http://www.w3.org/2000/svg">
    <g transform="translate(100 186) scale(${esc}) translate(-100 -186)">
      <g class="cuca-corpo">${pernas()}${bracos(pose)}${corpo()}${rosto(pose)}${acessorios(pose, f)}</g>
    </g></svg>`;
}

// Fase pelo nível de pontos: 1–2 bebê, 3–5 broto, 6–9 cachecol, 10+ estrelas.
export const cucaFase = nivel => nivel >= 10 ? 4 : nivel >= 6 ? 3 : nivel >= 3 ? 2 : 1;
