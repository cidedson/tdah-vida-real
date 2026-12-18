// Sons de fundo para o foco, gerados no próprio celular (Web Audio): nenhum arquivo, nenhum download.
// Chuva, rio, floresta e ruído marrom. Um laço de ruído de 8 s com as pontas emendadas (sem clique)
// passa por filtros; gotas e passarinhos são agendados por cima. Volume de 0 a 1.

export const SONS = [['chuva', 'Chuva'], ['rio', 'Rio'], ['floresta', 'Floresta'], ['marrom', 'Ruído marrom']];

let ctx = null, mestre = null, fontes = [], relogios = [], atual = '', vol = 0.5;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Laço de ruído emendado: gera um pouco a mais e mistura o fim no começo.
const cacheRuido = {};
function ruido(c, tipo, seg = 8) {
  if (cacheRuido[tipo]) return cacheRuido[tipo];
  const n = Math.floor(c.sampleRate * seg), F = Math.floor(c.sampleRate * 0.5), tot = n + F;
  const x = new Float32Array(tot);
  if (tipo === 'rosa') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < tot; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    }
  } else if (tipo === 'marrom') {
    let ult = 0;
    for (let i = 0; i < tot; i++) { ult = (ult + 0.02 * (Math.random() * 2 - 1)) / 1.02; x[i] = ult * 3.5; }
  } else {
    for (let i = 0; i < tot; i++) x[i] = Math.random() * 2 - 1;
  }
  const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = x[i];
  for (let i = 0; i < F; i++) { const a = i / F; d[i] = x[i] * a + x[n + i] * (1 - a); }
  cacheRuido[tipo] = b;
  return b;
}

function laco(c, tipo, destino, filtros = [], ganho = 1) {
  const s = c.createBufferSource(); s.buffer = ruido(c, tipo); s.loop = true;
  let no = s;
  for (const [t, f, q] of filtros) { const bq = c.createBiquadFilter(); bq.type = t; bq.frequency.value = f; if (q) bq.Q.value = q; no.connect(bq); no = bq; }
  const g = c.createGain(); g.gain.value = ganho; no.connect(g); g.connect(destino);
  s.start(); fontes.push(s);
  return g;
}

// Variação lenta (LFO) num parâmetro: deixa o rio e o vento "andando".
function onda(c, param, freq, prof) {
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = freq; g.gain.value = prof; o.connect(g); g.connect(param); o.start(); fontes.push(o);
}

// Agenda eventos curtos (gotas, passarinhos) um pouco à frente do relógio do áudio.
function agendar(c, cada, fazer) {
  let prox = c.currentTime + 0.2;
  const tick = () => { while (prox < c.currentTime + 1.2) { fazer(prox); prox += cada(); } };
  tick(); relogios.push(setInterval(tick, 400));
}

function gota(c, destino, t) {
  const s = c.createBufferSource(); s.buffer = ruido(c, 'branco', 1);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 + Math.random() * 3200; bp.Q.value = 6;
  const g = c.createGain(); const v = 0.05 + Math.random() * 0.12;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05 + Math.random() * 0.05);
  s.connect(bp); bp.connect(g); g.connect(destino); s.start(t, Math.random() * 0.5, 0.12);
}

function passarinho(c, destino, t) {
  const base = 2600 + Math.random() * 1600, vezes = 2 + Math.floor(Math.random() * 4), sobe = Math.random() < 0.5;
  for (let i = 0; i < vezes; i++) {
    const t0 = t + i * (0.11 + Math.random() * 0.05), o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(base * (sobe ? 0.82 : 1.15), t0); o.frequency.exponentialRampToValueAtTime(base * (sobe ? 1.2 : 0.8), t0 + 0.08);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.07, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.1);
    o.connect(g); g.connect(destino); o.start(t0); o.stop(t0 + 0.12);
  }
}

function montar(c, tipo, destino) {
  if (tipo === 'marrom') { laco(c, 'marrom', destino, [['lowpass', 900]], 0.9); return; }
  if (tipo === 'chuva') {
    laco(c, 'rosa', destino, [['highpass', 400], ['lowpass', 7000]], 0.55);
    laco(c, 'marrom', destino, [['lowpass', 300]], 0.35);
    agendar(c, () => 0.025 + Math.random() * 0.11, t => gota(c, destino, t));
    return;
  }
  if (tipo === 'rio') {
    const g1 = laco(c, 'marrom', destino, [['lowpass', 1200]], 0.7);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.8;
    const s = c.createBufferSource(); s.buffer = ruido(c, 'rosa'); s.loop = true; const g2 = c.createGain(); g2.gain.value = 0.35;
    s.connect(bp); bp.connect(g2); g2.connect(destino); s.start(); fontes.push(s);
    onda(c, bp.frequency, 0.07, 220); onda(c, g2.gain, 0.11, 0.12); onda(c, g1.gain, 0.05, 0.15);
    return;
  }
  if (tipo === 'floresta') {
    const vento = laco(c, 'marrom', destino, [['lowpass', 520]], 0.55);
    onda(c, vento.gain, 0.06, 0.25);
    laco(c, 'rosa', destino, [['highpass', 2500], ['lowpass', 6000]], 0.05); // folhas
    agendar(c, () => 1.8 + Math.random() * 5.5, t => passarinho(c, destino, t));
  }
}

export function tocarSom(tipo, volume = vol) {
  const c = ac(); if (!c) return false;
  if (atual === tipo && mestre) { volumeSom(volume); return true; }
  pararSom(0.4);
  vol = volume; atual = tipo;
  mestre = c.createGain(); mestre.gain.setValueAtTime(0, c.currentTime); mestre.gain.linearRampToValueAtTime(vol * 0.8, c.currentTime + 1.5);
  mestre.connect(c.destination);
  montar(c, tipo, mestre);
  return true;
}

export function pararSom(fade = 0.8) {
  const c = ctx, m = mestre, fs = fontes, rs = relogios;
  fontes = []; relogios = []; mestre = null; atual = '';
  rs.forEach(clearInterval);
  if (!c || !m) return;
  const t = c.currentTime;
  try { m.gain.cancelScheduledValues(t); m.gain.setValueAtTime(m.gain.value, t); m.gain.linearRampToValueAtTime(0, t + fade); } catch (e) { /* segue */ }
  setTimeout(() => { fs.forEach(s => { try { s.stop(); } catch (e) { /* já parou */ } }); try { m.disconnect(); } catch (e) { /* segue */ } }, fade * 1000 + 100);
}

export function volumeSom(v) {
  vol = Math.max(0, Math.min(1, Number(v) || 0));
  if (ctx && mestre) { const t = ctx.currentTime; mestre.gain.cancelScheduledValues(t); mestre.gain.setTargetAtTime(vol * 0.8, t, 0.08); }
}

export const somAtual = () => atual;
