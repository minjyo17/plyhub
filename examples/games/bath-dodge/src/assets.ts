/// <reference types="vite/client" />
// assets/ 의 그림을 불러오고, 효과음은 코드로 만든다 (파일 없이 WebAudio).

const urls = import.meta.glob('../assets/*.{png,mp3}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const urlOf = (file: string): string | undefined => urls[`../assets/${file}`];

const images = new Map<string, HTMLImageElement>();

export const imageUrl = (name: string): string => urlOf(`${name}.png`) ?? '';

/** img('kong-red-idle') → assets/kong-red-idle.png. 아직 로딩 중이면 null */
export function img(name: string): HTMLImageElement | null {
  let el = images.get(name);
  if (!el) {
    const url = urlOf(`${name}.png`);
    if (!url) return null;
    el = new Image();
    el.src = url;
    images.set(name, el);
  }
  return el.complete && el.naturalWidth > 0 ? el : null;
}

export function preloadImages() {
  for (const key of Object.keys(urls)) {
    const m = key.match(/\/([^/]+)\.png$/);
    if (m) img(m[1]);
  }
}

// ── 소리 ──────────────────────────────────────────────
export type Sfx = 'splash' | 'pop' | 'dash' | 'out' | 'revive' | 'round' | 'beam' | 'win' | 'lose' | 'tick';
const SOUND_KEY = 'bath-dodge.sound';
let soundOn = (() => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
})();
let ctx: AudioContext | null = null;
let bgm: HTMLAudioElement | null = null;

export const isSoundOn = () => soundOn;
export function setSoundOn(on: boolean) {
  soundOn = on;
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* 저장 못 해도 이번 판에는 적용 */
  }
  if (on) startBgm();
  else bgm?.pause();
}

/** 브라우저는 클릭한 뒤에만 소리를 낸다 → 시작 버튼에서 부른다 */
export function startBgm() {
  if (!soundOn) return;
  ctx ??= new AudioContext();
  void ctx.resume();
  const url = urlOf('bgm.mp3');
  if (!url) return;
  if (!bgm) {
    bgm = new Audio(url);
    bgm.loop = true;
    bgm.volume = 0.25;
  }
  bgm.play().catch(() => {});
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const gn = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gn.gain.setValueAtTime(vol, t);
  gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(gn).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
}

function noise(dur: number, vol: number, freq: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const gn = ctx.createGain();
  gn.gain.value = vol;
  src.connect(f).connect(gn).connect(ctx.destination);
  src.start(t);
}

export function play(name: Sfx) {
  if (!soundOn || !ctx) return;
  switch (name) {
    case 'splash': noise(0.25, 0.35, 900); tone(500, 0.12, 'sine', 0.08, 180); break;
    case 'pop': tone(900, 0.07, 'sine', 0.15, 1500); break;
    case 'dash': noise(0.15, 0.25, 2500); break;
    case 'beam': noise(0.5, 0.18, 1500); break;
    case 'out': tone(600, 0.35, 'triangle', 0.18, 200); noise(0.3, 0.25, 700); break;
    case 'revive': [523, 659, 784].forEach((f, i) => tone(f, 0.15, 'triangle', 0.15, undefined, i * 0.08)); break;
    case 'round': tone(880, 0.12, 'square', 0.08); tone(1320, 0.2, 'square', 0.08, undefined, 0.12); break;
    case 'tick': tone(660, 0.08, 'square', 0.06); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, undefined, i * 0.12)); break;
    case 'lose': [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.15, undefined, i * 0.18)); break;
  }
}
