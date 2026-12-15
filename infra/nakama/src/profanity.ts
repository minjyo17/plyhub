/// <reference path="../types/nakama-runtime/index.d.ts" />

// Server copy of filterProfanity in packages/game-sdk/index.js (the runtime is one ES5 file and cannot import it).
// tests/profanity.test.mjs fails if the word lists or results drift apart. Edit both together.
var PLAYHUB_BAD_WORDS = [
  '시발', '씨발', '씨바', '씨빨', '시빨', '씨팔', '시팔', '씌발', '씨벌', '시벌', '쓰벌', '십발', '씹새', '씹년', '씹할', '씹창',
  '좆', '좃같', '존나', '존내', '개새끼', '개새기', '개세끼', '개색', '개새', '병신', '븅신', '빙신', '병쉰',
  '미친놈', '미친년', '미치년', '미친새', '지랄', '염병', '엠창', '느금', '느개비', '니애미', '애미', '썅', '쌍년', '쌍놈', '창녀', '창년',
  'ㅅㅂ', 'ㅆㅂ', 'ㅄ', 'ㅂㅅ', 'ㅈㄴ', 'ㅈㄹ', 'ㅁㅊ',
  'fuck', 'fck', 'fuk', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'nigger', 'nigga',
].sort(function (a, b) { return b.length - a.length; });
var PLAYHUB_OK_WORDS = ['시발점', '시발역', '시발택시'];
var PLAYHUB_FOODS = ['떡볶이', '김밥', '순대', '붕어빵', '호떡', '만두', '라면', '치킨', '피자', '비빔밥', '짜장면', '탕수육', '떡국', '호빵', '핫도그', '와플', '딸기', '바나나', '고구마', '계란말이', '군만두', '꿀떡', '약과', '식혜'];

// Math.imul is not in the ES5 lib; this is the exact 32-bit equivalent.
function playHubImul(a: number, b: number): number {
  var ah = (a >>> 16) & 0xffff, al = a & 0xffff, bh = (b >>> 16) & 0xffff, bl = b & 0xffff;
  return (al * bl + (((ah * bl + al * bh) << 16) >>> 0)) | 0;
}
function playHubIsLetter(c: string | undefined): boolean {
  return !!c && /[a-zA-Zᄀ-ᇿ㄰-㆏가-힣]/.test(c);
}
function playHubFilterProfanity(text: string): string {
  if (!text) return text;
  var flat = '', at: number[] = [], i: number, j: number;
  for (i = 0; i < text.length; i++) if (playHubIsLetter(text[i])) { flat += text[i].toLowerCase(); at.push(i); }
  var okSpans: number[][] = [];
  for (j = 0; j < PLAYHUB_OK_WORDS.length; j++) for (i = flat.indexOf(PLAYHUB_OK_WORDS[j]); i >= 0; i = flat.indexOf(PLAYHUB_OK_WORDS[j], i + 1)) okSpans.push([i, i + PLAYHUB_OK_WORDS[j].length]);
  var spans: number[][] = [];
  for (i = 0; i < flat.length; i++) {
    var word = '';
    for (j = 0; j < PLAYHUB_BAD_WORDS.length; j++) if (flat.substr(i, PLAYHUB_BAD_WORDS[j].length) === PLAYHUB_BAD_WORDS[j]) { word = PLAYHUB_BAD_WORDS[j]; break; }
    if (!word) continue;
    var end = i + word.length, start = i;
    if (okSpans.some(function (s) { return start < s[1] && end > s[0]; })) continue;
    var a = at[i], b = at[end - 1] + 1;
    // A word split by spaces ("씨 발") only counts at word boundaries, so "다시 발사" stays.
    if (/\s/.test(text.slice(a, b)) && (playHubIsLetter(text[a - 1]) || playHubIsLetter(text[b]))) continue;
    spans.push([a, b]);
    i = end - 1;
  }
  if (!spans.length) return text;
  var seed = 2166136261;
  for (i = 0; i < text.length; i++) seed = playHubImul(seed ^ text.charCodeAt(i), 16777619);
  seed = seed >>> 0;
  var out = '', last = 0;
  for (j = 0; j < spans.length; j++) {
    out += text.slice(last, spans[j][0]) + PLAYHUB_FOODS[(seed + j * 7) % PLAYHUB_FOODS.length];
    last = spans[j][1];
  }
  return out + text.slice(last);
}
