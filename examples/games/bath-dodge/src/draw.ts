// 화면 그리기. 판 상태(Game)를 읽기만 한다.
import { img } from './assets.ts';
import {
  ARENA, BOSS, BOSS_NAME, BREAK_TIME, DOG_R, H, ROUNDS, ROUND_TIME, SPLASH_TIME, W,
  roundTime, type Attack, type Dog, type Game,
} from './sim.ts';

/** 잠깐 보였다 사라지는 효과 (물 튀김, 방울 터짐, 하트) */
export type Fx = { kind: 'splash' | 'pop' | 'heart' | 'droplets' | 'dust'; x: number; y: number; at: number; life: number };

const DOG_SIZE = 150; // 강아지 그림 크기
const FOOT = 0.93; // 그림 안에서 발 높이 (위에서부터 비율)

export function draw(c: CanvasRenderingContext2D, g: Game, fx: Fx[], meId: string | null, now: number) {
  c.clearRect(0, 0, W, H);
  const bg = img('bg-yard');
  if (bg) c.drawImage(bg, 0, 0, W, H);
  else {
    c.fillStyle = '#9fd36f';
    c.fillRect(0, 0, W, H);
  }

  const rt = roundTime(g);
  const live = g.phase === 'round';

  // 바닥에 깔리는 것: 거품 웅덩이 → 경고 표시
  if (live) {
    for (const a of g.attacks) if (a.kind === 'foam') drawFoam(c, a, rt);
    for (const a of g.attacks) drawWarning(c, a, rt, now);
  }

  drawBoss(c, g, rt, now);

  // 강아지 (아래쪽에 있는 강아지가 앞에 보이게)
  const dogs = [...g.dogs].sort((a, b) => a.y - b.y);
  for (const d of dogs) drawDog(c, g, d, d.id === meId, now);

  if (live) {
    for (const a of g.attacks) drawActive(c, a, rt, now);
    for (const b of g.bubbles) {
      const s = img(b.r > 30 ? 'atk-bubble-big' : 'atk-bubble-small');
      const size = b.r * 2.5;
      const wob = 1 + Math.sin(now * 6 + b.x * 0.01) * 0.04;
      if (s) c.drawImage(s, b.x - (size * wob) / 2, b.y - (size / wob) / 2, size * wob, size / wob);
    }
    drawWind(c, g, rt, now);
  }

  drawFx(c, fx, now);
  drawHud(c, g, rt, meId);
  drawBanner(c, g, now);
}

function drawFoam(c: CanvasRenderingContext2D, a: Extract<Attack, { kind: 'foam' }>, rt: number) {
  if (rt < a.t || rt > a.t + a.life) return;
  const s = img('atk-foam');
  const k = rt - a.t;
  const grow = Math.min(1, k / 0.4) * Math.min(1, (a.t + a.life - rt) / 0.6);
  if (!s || grow <= 0) return;
  const w = a.rx * 2.3 * grow;
  const h = a.ry * 2.6 * grow;
  c.drawImage(s, a.x - w / 2, a.y - h / 2, w, h);
}

function drawWarning(c: CanvasRenderingContext2D, a: Attack, rt: number, now: number) {
  if (a.kind === 'beam') {
    if (rt < a.t || rt >= a.t + a.warn) return;
    const k = (rt - a.t) / a.warn;
    c.save();
    c.globalAlpha = 0.25 + 0.25 * Math.abs(Math.sin(now * 14));
    c.fillStyle = '#4aa8ff';
    const half = a.half * (0.4 + k * 0.6);
    if (a.axis === 'h') c.fillRect(ARENA.x0 - 60, a.pos - half, ARENA.x1 - ARENA.x0 + 120, half * 2);
    else c.fillRect(a.pos - half, ARENA.y0 - 40, half * 2, ARENA.y1 - ARENA.y0 + 80);
    c.globalAlpha = 0.85;
    c.setLineDash([18, 12]);
    c.lineWidth = 4;
    c.strokeStyle = '#2d6fb8';
    c.beginPath();
    if (a.axis === 'h') {
      c.moveTo(ARENA.x0 - 60, a.pos);
      c.lineTo(ARENA.x1 + 60, a.pos);
    } else {
      c.moveTo(a.pos, ARENA.y0 - 40);
      c.lineTo(a.pos, ARENA.y1 + 40);
    }
    c.stroke();
    c.restore();
  } else if (a.kind === 'drop') {
    const land = a.t + a.warn;
    if (rt < a.t || rt >= land) return;
    const k = (rt - a.t) / a.warn;
    // 점점 진해지는 그림자
    c.save();
    c.globalAlpha = 0.18 + k * 0.4;
    c.fillStyle = '#2b4a6b';
    c.beginPath();
    c.ellipse(a.x, a.y, a.r * (0.5 + k * 0.5), a.r * 0.55 * (0.5 + k * 0.5), 0, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 0.6;
    c.lineWidth = 3;
    c.strokeStyle = '#2b4a6b';
    c.beginPath();
    c.ellipse(a.x, a.y, a.r, a.r * 0.55, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    // 마지막 0.45초 동안 물방울이 떨어진다
    const fall = (rt - (land - 0.45)) / 0.45;
    const s = img('atk-water-drop');
    if (s && fall > 0) c.drawImage(s, a.x - 28, a.y - 70 - (1 - fall) * 420, 56, 56);
  }
}

function drawActive(c: CanvasRenderingContext2D, a: Attack, rt: number, now: number) {
  if (a.kind === 'beam') {
    const on = a.t + a.warn;
    if (rt < on || rt > on + a.dur) return;
    const s = img('atk-water-stream');
    const k = Math.min(1, (rt - on) / 0.08) * Math.min(1, (on + a.dur - rt) / 0.15);
    const thick = a.half * 2 * (0.6 + 0.4 * k);
    c.save();
    if (a.axis === 'h') c.translate(0, a.pos);
    else {
      c.translate(a.pos, 0);
      c.rotate(Math.PI / 2);
    }
    const from = a.axis === 'h' ? ARENA.x0 - 80 : ARENA.y0 - 60;
    const to = a.axis === 'h' ? ARENA.x1 + 80 : ARENA.y1 + 60;
    if (s) {
      const tw = (s.naturalWidth * thick) / s.naturalHeight;
      const scroll = (now * 900) % tw;
      c.beginPath();
      c.rect(from, -thick / 2, to - from, thick);
      c.clip();
      for (let x = from - tw + scroll; x < to; x += tw) c.drawImage(s, x, -thick / 2, tw + 1, thick);
    } else {
      c.fillStyle = '#5db4f5';
      c.fillRect(from, -thick / 2, to - from, thick);
    }
    c.restore();
  } else if (a.kind === 'drop') {
    const land = a.t + a.warn;
    if (rt < land || rt > land + SPLASH_TIME + 0.15) return;
    const s = img('atk-splash');
    const k = (rt - land) / (SPLASH_TIME + 0.15);
    const size = a.r * 2.3 * (0.8 + k * 0.3);
    c.save();
    c.globalAlpha = 1 - k * 0.6;
    if (s) c.drawImage(s, a.x - size / 2, a.y - size * 0.62, size, size);
    c.restore();
  }
}

function drawWind(c: CanvasRenderingContext2D, g: Game, rt: number, now: number) {
  const s = img('atk-wind');
  if (!s) return;
  for (const a of g.attacks) {
    if (a.kind !== 'wind' || rt < a.t || rt > a.t + a.dur) continue;
    const k = Math.min(1, (rt - a.t) / 0.3) * Math.min(1, (a.t + a.dur - rt) / 0.3);
    c.save();
    c.globalAlpha = 0.95 * k;
    for (let i = 0; i < 9; i++) {
      const lane = ARENA.y0 + ((i + 0.5) / 9) * (ARENA.y1 - ARENA.y0);
      const span = ARENA.x1 - ARENA.x0 + 400;
      const x0 = ((now * 700 + i * 337) % span) - 200;
      const x = a.dir === 1 ? ARENA.x0 + x0 : ARENA.x1 - x0;
      c.save();
      c.translate(x, lane + Math.sin(now * 3 + i) * 10);
      c.scale(a.dir, 1);
      c.drawImage(s, -160, -43, 320, 86);
      c.restore();
    }
    c.restore();
  }
}

function drawBoss(c: CanvasRenderingContext2D, g: Game, rt: number, now: number) {
  const kind = ROUNDS[g.round];
  // 최근 0.6초 안에 공격을 시작했으면 공격 얼굴
  let attacking = false;
  if (g.phase === 'round') for (const a of g.attacks) if (a.t <= rt && rt - a.t < 0.6 && a.kind !== 'foam') attacking = true;
  const s = img(`boss-${kind}-${attacking ? 'attack' : 'idle'}`);
  if (!s) return;
  const appear = g.phase === 'break' ? Math.min(1, Math.max(0, (g.time - g.phaseAt - 0.4) / 0.5)) : 1;
  const size = 230 * (g.phase === 'over' ? 0.9 : 1);
  const bob = Math.sin(now * (attacking ? 12 : 3)) * (attacking ? 5 : 6);
  c.save();
  c.globalAlpha = appear;
  c.translate(BOSS.x, BOSS.y + bob + (1 - appear) * -60);
  if (attacking) c.rotate(Math.sin(now * 20) * 0.04);
  c.drawImage(s, -size / 2, -size / 2, size, size);
  c.restore();
}

function drawDog(c: CanvasRenderingContext2D, g: Game, d: Dog, me: boolean, now: number) {
  const pose = d.out ? 'out' : g.time < d.happyUntil ? 'happy' : 'idle';
  const s = img(`${d.breed}-${d.team}-${pose}`);
  // 그림자
  c.save();
  c.globalAlpha = 0.22;
  c.fillStyle = '#23361a';
  c.beginPath();
  c.ellipse(d.x, d.y + 14, 38, 12, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // 친구가 살려 주는 중이면 원형 게이지
  if (d.out && d.revive > 0) {
    c.save();
    c.lineWidth = 8;
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.beginPath();
    c.arc(d.x, d.y - 30, 62, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = '#ff7aa2';
    c.beginPath();
    c.arc(d.x, d.y - 30, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, d.revive));
    c.stroke();
    c.restore();
  }

  const blink = !d.out && g.time < d.safeUntil && g.time >= d.dashUntil && Math.floor(now * 12) % 2 === 0;
  const running = !d.out && d.moving && pose === 'idle';
  // 걸음: 대시 중에는 더 빨리 종종
  const phase = now * (g.time < d.dashUntil ? 30 : 17) + d.x * 0.003 + d.id.length;
  const hop = running ? Math.abs(Math.sin(phase)) * 6 : 0;
  const tilt = running ? Math.sin(phase * 2) * 0.025 + 0.05 : 0; // 살짝 앞으로 숙이고 뛴다
  c.save();
  c.globalAlpha = blink ? 0.45 : 1;
  c.translate(d.x, d.y + 18 - hop);
  c.scale(d.face, 1);
  c.rotate(tilt);
  // 달리기 그림(run1·run2)이 있으면 번갈아 보여 주고, 없으면 서 있는 그림이 통통 튄다
  const frame = running ? img(`${d.breed}-${d.team}-run${Math.sin(phase) > 0 ? 1 : 2}`) : null;
  const pic = frame ?? s;
  if (pic) c.drawImage(pic, -DOG_SIZE / 2, -DOG_SIZE * FOOT, DOG_SIZE, DOG_SIZE);
  else {
    c.fillStyle = d.team === 'red' ? '#e4574a' : '#4a8fe4';
    c.beginPath();
    c.arc(0, -DOG_R, DOG_R, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  // 이름표
  const label = me ? '나' : d.name;
  c.save();
  c.font = '800 20px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  c.textAlign = 'center';
  const tw = c.measureText(label).width + 18;
  const ty = d.y - (d.out ? 118 : 120) - hop;
  c.fillStyle = me ? '#fff3b0' : 'rgba(255,250,241,0.92)';
  c.strokeStyle = d.team === 'red' ? '#d9473c' : '#3a7fd6';
  c.lineWidth = 3;
  roundRect(c, d.x - tw / 2, ty - 17, tw, 28, 12);
  c.fill();
  c.stroke();
  c.fillStyle = '#4a3428';
  c.fillText(label, d.x, ty + 4);
  if (me && !d.out) {
    c.beginPath();
    c.moveTo(d.x - 8, ty + 14);
    c.lineTo(d.x + 8, ty + 14);
    c.lineTo(d.x, ty + 24);
    c.closePath();
    c.fillStyle = d.team === 'red' ? '#d9473c' : '#3a7fd6';
    c.fill();
  }
  c.restore();
}

function drawFx(c: CanvasRenderingContext2D, fx: Fx[], now: number) {
  for (const f of fx) {
    const k = (now - f.at) / f.life;
    if (k < 0 || k > 1) continue;
    c.save();
    c.globalAlpha = 1 - k;
    if (f.kind === 'pop') {
      const s = img('atk-bubble-pop');
      const size = 90 + k * 40;
      if (s) c.drawImage(s, f.x - size / 2, f.y - size / 2, size, size);
    } else if (f.kind === 'heart') {
      const s = img('fx-heart');
      const size = 56;
      if (s) c.drawImage(s, f.x - size / 2, f.y - 150 - k * 60, size, size);
    } else if (f.kind === 'droplets') {
      const s = img('fx-droplets');
      const size = 120 + k * 40;
      if (s) c.drawImage(s, f.x - size / 2, f.y - 90 - size / 2, size, size);
    } else if (f.kind === 'dust') {
      const s = img('fx-dust');
      const size = 50 + k * 30;
      if (s) c.drawImage(s, f.x - size / 2, f.y - size / 2, size, size);
    }
    c.restore();
  }
}

function drawHud(c: CanvasRenderingContext2D, g: Game, rt: number, meId: string | null) {
  c.save();
  c.font = '800 24px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  c.textBaseline = 'middle';
  // 팀별 남은 강아지
  const side = (team: 'red' | 'blue', x: number, align: 1 | -1) => {
    const dogs = g.dogs.filter((d) => d.team === team);
    const paw = img(`ui-paw-${team}`);
    const towel = img('ui-towel');
    dogs.forEach((d, i) => {
      const px = x + align * i * 54;
      c.globalAlpha = d.out ? 0.9 : 1;
      const s = d.out ? towel : paw;
      if (s) c.drawImage(s, px - 24, 22, 48, 48);
    });
    c.globalAlpha = 1;
  };
  panel(c, 16, 12, 60 + g.dogs.filter((d) => d.team === 'red').length * 54, 68);
  side('red', 52, 1);
  const blueN = g.dogs.filter((d) => d.team === 'blue').length;
  panel(c, W - 16 - (60 + blueN * 54), 12, 60 + blueN * 54, 68);
  side('blue', W - 52, -1);

  // 라운드 표시 (보스 아이콘 4개) + 남은 시간 막대
  const cx = W / 2;
  panel(c, cx - 190, 12, 380, 68);
  ROUNDS.forEach((k, i) => {
    const s = img(`boss-${k}-idle`);
    const x = cx - 135 + i * 90;
    c.globalAlpha = i < g.round ? 0.35 : i === g.round ? 1 : 0.6;
    if (i === g.round) {
      c.fillStyle = '#ffe39a';
      c.beginPath();
      c.arc(x, 40, 27, 0, Math.PI * 2);
      c.fill();
    }
    if (s) c.drawImage(s, x - 24, 16, 48, 48);
  });
  c.globalAlpha = 1;
  const left = g.phase === 'round' ? Math.max(0, 1 - rt / ROUND_TIME) : g.phase === 'break' ? 1 : 0;
  c.fillStyle = '#4a3428';
  roundRect(c, cx - 170, 70, 340, 10, 5);
  c.fill();
  c.fillStyle = left < 0.25 ? '#e4574a' : '#5db4f5';
  roundRect(c, cx - 168, 72, 336 * left, 6, 3);
  c.fill();

  // 내 대시 준비 표시
  const me = g.dogs.find((d) => d.id === meId);
  if (me && !me.out) {
    const s = img('ui-dash');
    const ready = g.time >= me.dashReady;
    c.globalAlpha = ready ? 1 : 0.4;
    panel(c, 16, H - 92, 150, 76);
    if (s) c.drawImage(s, 24, H - 88, 68, 68);
    c.globalAlpha = 1;
    c.fillStyle = '#4a3428';
    c.font = '800 18px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    c.fillText(ready ? '대시!' : '충전 중', 96, H - 62);
    c.font = '700 13px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    c.fillText('스페이스', 96, H - 40);
  }
  c.restore();
}

function drawBanner(c: CanvasRenderingContext2D, g: Game, now: number) {
  if (g.phase !== 'break') return;
  const t = g.time - g.phaseAt;
  const left = BREAK_TIME - t;
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const pop = Math.min(1, t / 0.25);
  c.translate(W / 2, H / 2 + 40);
  c.scale(pop, pop);
  c.fillStyle = 'rgba(255,250,241,0.95)';
  c.strokeStyle = '#4a3428';
  c.lineWidth = 5;
  roundRect(c, -260, -90, 520, 180, 28);
  c.fill();
  c.stroke();
  c.fillStyle = '#4a3428';
  c.font = '900 30px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  c.fillText(`ROUND ${g.round + 1}`, 0, -48);
  c.font = '900 56px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  c.fillStyle = '#3a7fd6';
  c.fillText(`${BOSS_NAME[ROUNDS[g.round]]} 등장!`, 0, 10);
  c.font = '800 24px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  c.fillStyle = '#7a6352';
  c.fillText(left > 0.5 ? `${Math.ceil(left - 0.5)}초 뒤 시작` : '피해라!', 0, 62 + Math.sin(now * 8) * 2);
  c.restore();
}

function panel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.save();
  c.fillStyle = 'rgba(255,250,241,0.88)';
  c.strokeStyle = '#4a3428';
  c.lineWidth = 3;
  roundRect(c, x, y, w, h, 16);
  c.fill();
  c.stroke();
  c.restore();
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, Math.max(0, w), h, r);
}
