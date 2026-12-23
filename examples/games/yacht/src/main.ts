import { setupMultiplayer, type MatchSnapshot } from './multiplayer.ts'
import './style.css'
import { createHoldSelection } from './hold-selection.ts'
import { CATEGORIES, completedTurns, isFinished, newGame, recordScore, rollDice, scoreDice, toggleHold, totals } from './rules.ts'
import type { Category } from './rules.ts'
import type { LeaderboardView } from '@playhub/game-sdk/ui'

const icon = (content: string, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`
const sail = icon('<path d="M12 3v13H3L12 3Z"/><path d="m15 6 6 10h-6V6Z"/><path d="M3 19h18l-3 3H6l-3-3Z"/>')
const refresh = icon('<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>')
const help = icon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4m0 3h.01"/>')
const arrow = icon('<path d="m5 12 14 0m-5-5 5 5-5 5"/>')
const cup = icon('<path d="M8 3h8v6a4 4 0 0 1-8 0V3Zm0 2H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4m-4 1v6m-4 2h8"/>')
const pips: Record<number, number[]> = { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
function dieFace(value: number) {
  return `<svg class="die-face" viewBox="0 0 60 60" aria-hidden="true">${(pips[value] || []).map(index => `<circle cx="${14 + index % 3 * 16}" cy="${14 + Math.floor(index / 3) * 16}" r="5"/>`).join('')}${!value ? '<path d="M30 16v28M16 30h28" opacity=".18" stroke="currentColor" stroke-width="2"/>' : ''}</svg>`
}

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div class="shell">
    <header class="topbar">
      <div class="brand"><span class="brand-mark">${sail}</span><span>playhub<span class="brand-dot">.</span><small>THE DICE CLUB</small></span></div>
      <div class="header-actions"><span class="mode"><i></i> 혼자 플레이</span><button id="rules" class="quiet-button">${help}<span>게임 방법</span></button><button id="restart" class="quiet-button">${refresh}<span>새 게임</span></button></div>
    </header>
    <main>
      <div class="page-heading"><div><p class="eyebrow">FIVE DICE. ENDLESS POSSIBILITIES.</p><h1>행운의 주사위<span>LUCKY DICE</span></h1><p class="intro">조금의 운, 그리고 당신의 선택.</p></div><div class="personal-best">${cup}<span>나의 최고 기록<strong id="best-score">—</strong></span></div></div>
      <div class="game-layout">
        <section class="play-area" aria-label="주사위 게임판">
          <div class="board" id="board">
            <div class="board-header"><div class="board-meta"><span class="round-tag" id="round">ROUND 01 / 13</span><span class="board-label">SOLO CHALLENGE</span></div>
            <div class="board-title"><span class="overline">MAKE YOUR NEXT MOVE</span><div class="turn-heading"><h2 id="turn-title">첫 주사위를 굴려볼까요?</h2><span id="turn-clock" class="turn-clock" hidden aria-label="남은 시간"></span></div><p id="turn-help">주사위 다섯 개로 시작하는 나만의 한 판.</p></div>
            </div><div class="dice-stage"><div id="match-score-summary" class="match-score-summary" hidden aria-label="참가자 점수 현황"></div><div id="dice" class="dice-rack" aria-label="주사위 5개"></div>
            <p class="hold-hint" id="hold-hint">주사위를 누르면 보관할 수 있어요.</p>
            <div class="roll-zone"><div id="roll-count" class="roll-count" aria-label="남은 굴리기 3회"></div><button id="roll" class="roll-button">${icon('<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r=".8"/><circle cx="15" cy="15" r=".8"/><circle cx="12" cy="12" r=".8"/>')}<span id="roll-label">주사위 굴리기</span>${arrow}</button><p id="roll-hint">한 턴에 최대 3번 굴릴 수 있어요.</p></div>
        </div><section class="scorecard" aria-labelledby="scorecard-title"><div class="scorecard-heading"><div><span class="eyebrow">YOUR STRATEGY, YOUR SCORE</span><h2 id="scorecard-title">나의 점수표</h2></div><span id="filled-count" class="count-chip">0 / 13</span></div>
          <div class="score-columns" id="score-columns"><span>점수 항목</span><span>기록 / 예상</span></div>
          <div id="upper-scores" class="score-group" role="group" aria-label="상단 점수"></div>
          <div class="bonus-block"><div><span><span id="bonus-label">상단 보너스</span> <small>63점 이상 +35</small></span><strong id="bonus-points">0 / 63</strong></div><div class="bonus-track"><div id="bonus-fill"></div></div></div>
          <div id="lower-scores" class="score-group" role="group" aria-label="조합 점수"></div>
          <div id="score-totals" class="score-totals"></div><div class="score-confirm"><p id="selection-description">굴린 뒤 기록할 항목을 선택하세요.</p><button id="confirm" disabled>점수 기록하기 ${arrow}</button></div>
        </section>
            <button id="show-match-result" class="secondary-button" hidden>최종 결과 보기</button><div class="board-bottom"><span>KEEP THE GOOD. ROLL THE REST.</span>${sail}</div>
          </div>
          <div class="turn-summary"><div><span class="eyebrow">MY SCORE</span><p><strong id="total">0</strong><span>점</span></p></div><div class="turn-progress"><span id="progress-text">13번의 선택, 나만의 최고 기록.</span><div class="progress-track"><div id="progress-fill"></div></div></div></div>
          <div class="how-to"><div><b>01</b><span><strong>굴리고</strong>한 턴에 최대 세 번</span></div><div><b>02</b><span><strong>남기고</strong>마음에 드는 눈은 보관</span></div><div><b>03</b><span><strong>기록하세요</strong>점수표에서 한 칸 선택</span></div></div>
          <p id="announcement" class="announcement" role="status" aria-live="polite">첫 번째 턴을 시작해 주세요.</p>
        </section>

      </div>
    </main>
    <footer><span>A LITTLE LUCK. A LITTLE STRATEGY.</span><span>PlayHub · 행운의 주사위</span></footer>
  </div>
  <dialog id="match-result-dialog" aria-labelledby="match-result-title"><div class="dialog-top"><span class="eyebrow">THE FINAL SCORES</span><button class="close-button" data-close="match-result-dialog" aria-label="결과 닫기">×</button></div><h2 id="match-result-title">이번 판의 결과</h2><p id="match-result-reason"></p><ol id="match-result-list" class="match-result-list"></ol><p id="match-result-ranking" role="status"></p><div id="match-leaderboard" class="match-leaderboard" hidden></div><button id="match-play-again" class="primary-button">다시하기 · 새 방 만들기</button><p class="rematch-note">새 대기실을 만들어요. 방 코드를 친구들에게 다시 공유해 주세요.</p><button class="result-back" data-close="match-result-dialog">점수표 돌아보기</button></dialog>
  <dialog id="rules-dialog" aria-labelledby="rules-title"><div class="dialog-top"><span class="eyebrow">HOW TO PLAY</span><button class="close-button" data-close="rules-dialog" aria-label="게임 방법 닫기">×</button></div><h2 id="rules-title">다섯 개의 주사위로<br>최고의 한 판을.</h2><ol class="rules-steps"><li>한 턴에 주사위 5개를 <strong>최대 3번</strong> 굴릴 수 있어요.</li><li>남기고 싶은 주사위를 눌러 <strong>보관</strong>하세요. 다시 누르면 해제됩니다.</li><li>점수표에서 빈 항목 하나를 고르고 <strong>점수 기록하기</strong>를 누르세요. 세 번을 다 굴리지 않아도 기록할 수 있어요.</li><li>조건을 만족하지 않는 항목은 <strong>0점</strong>으로 기록해요. 각 항목은 한 번만 쓸 수 있습니다.</li><li><strong>13개 항목</strong>을 모두 채우면 끝! 상단 합계가 63점 이상이면 35점 보너스를 받아요.</li></ol><div class="rule-note"><strong>이번 게임의 규칙</strong><p>풀하우스 25점 · 스몰 스트레이트 30점 · 라지 스트레이트 40점 · 요트 50점. 같은 눈 5개는 풀하우스로 인정하지 않습니다. 추가 요트 보너스와 조커 규칙은 적용하지 않습니다.</p></div><button class="primary-button" data-close="rules-dialog">좋아요, 해볼게요 ${arrow}</button></dialog>
  <dialog id="restart-dialog" aria-labelledby="restart-title"><div class="dialog-top"><span class="eyebrow">A FRESH START</span><button class="close-button" data-close="restart-dialog" aria-label="새 게임 취소">×</button></div><h2 id="restart-title">새로운 한 판을 시작할까요?</h2><p>진행 중인 점수는 사라집니다.<br>완료한 게임의 최고 기록은 유지돼요.</p><div class="dialog-actions"><button class="secondary-button" data-close="restart-dialog">계속 플레이</button><button class="primary-button" id="restart-confirm">새로 시작</button></div></dialog>
  <dialog id="result-dialog" aria-labelledby="result-title"><div class="dialog-top"><span class="eyebrow">ALL THIRTEEN. WELL PLAYED.</span><button class="close-button" data-close="result-dialog" aria-label="결과 닫고 점수표 보기">×</button></div><div class="result-icon">${cup}</div><h2 id="result-title">멋진 한 판이었어요.</h2><p id="result-message">13번의 선택이 만든 오늘의 기록.</p><div class="result-score"><strong id="result-score">0</strong><span>점</span></div><div class="result-details"><span>상단 점수<strong id="result-upper">0</strong></span><span>보너스<strong id="result-bonus">0</strong></span><span>최고 기록<strong id="result-best">0</strong></span></div><p class="local-note" id="storage-note">최고 기록은 이 브라우저에 저장돼요.</p><button class="primary-button" id="play-again">한 판 더 하기 ${arrow}</button><button class="result-back" data-close="result-dialog">내 점수표 돌아보기</button></dialog>
`

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T
let network: ReturnType<typeof setupMultiplayer> | undefined
let multiWasActive = false
let state = newGame()
let selected: Category | null = null
let rolling = false
let record = 0
let storageAvailable = true
try { const saved = Number(localStorage.getItem('playhub.yacht.solo-best.v1')); if (Number.isInteger(saved) && saved > 0 && saved <= 375) record = saved } catch { storageAvailable = false }
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
function announce(message: string) { $('announcement').textContent = message }
const escapeText = (text: string) => text.replace(/[&<>"']/g, value => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[value]!))
let animationEnd: ReturnType<typeof setTimeout> | undefined
let animationFrame: ReturnType<typeof setInterval> | undefined
let lastMatch: MatchSnapshot | null = null
let shownResultCode = ''
// 대전 결과 창의 랭킹 칸: 포털 UI SDK(mountLeaderboard)가 그린다.
// 점수는 서버가 직접 저장하므로, 판이 끝나면 한 번 그리고 저장 완료(rankingStatus 'saved')를 받으면 한 번 더 불러 방금 기록을 보여 준다.
let leaderboard: LeaderboardView | null = null
let leaderboardFor = ''
function showLeaderboard(match: MatchSnapshot) {
  const key = `${match.code}:${match.rankingStatus === 'saved' ? 'saved' : ''}`
  if (leaderboardFor === key || !network?.sdk || !network.ui) return
  leaderboardFor = key
  leaderboard ??= network.ui.mountLeaderboard($('match-leaderboard'), network.sdk, { limit: 5, accent: '#284f38', background: '#faf9f2' })
  leaderboard.show()
  void leaderboard.load()
}
const holds = createHoldSelection({
  read: () => ({ key: `${network?.snapshot?.code}:${network?.snapshot?.turnUserId}:${network?.snapshot?.rolls}`, held: state.held, canSelect: !!network?.isMyTurn && state.rolls > 0, canSend: !!network?.canAct }),
  send: (index, held) => network!.command('hold', {index, held}),
  changed: () => render(),
})
function stopRolling() {
  clearTimeout(animationEnd); clearInterval(animationFrame); rolling = false
}
function animateRoll() {
  stopRolling()
  if (reducedMotion.matches) return
  rolling = true
  // Cosmetic faces only: the actual dice always come from the rules or server.
  animationFrame = setInterval(() => {
    document.querySelectorAll<HTMLElement>('.die.rolling .die-tile').forEach(tile => {
      tile.innerHTML = dieFace(1 + Math.floor(Math.random() * 6))
    })
  }, 85)
  animationEnd = setTimeout(() => { stopRolling(); render() }, 650)
}
window.addEventListener('pagehide', stopRolling)
function scoreRows(upper: boolean) {
  const match = network?.active ? network.snapshot : null
  if (match) return CATEGORIES.filter(entry => Boolean(entry.face) === upper).map(entry => {
    const cells = match.players.map(player => {
      const stored = player.scores[entry.id]
      const mine = player.userId === network?.userId
      const candidate = mine && network?.canAct && state.rolls > 0 && !rolling && stored === undefined ? scoreDice(state.dice, entry.id) : null
      const value = stored ?? candidate
      const label = `${player.displayName}, ${entry.name}, ${value === null || value === undefined ? '미기록' : `${value}점 ${stored !== undefined ? '기록 완료' : '예상'}`}`
      return mine ? `<button id="score-${entry.id}" data-score="${entry.id}" class="shared-score-cell mine ${selected === entry.id ? 'selected' : ''} ${stored !== undefined ? 'recorded' : ''}" ${candidate === null ? 'disabled' : ''} aria-pressed="${selected === entry.id}" aria-label="${escapeText(label)}">${value ?? '—'}${candidate !== null ? '<small>예상</small>' : ''}</button>` : `<span class="shared-score-cell" aria-label="${escapeText(label)}">${value ?? '—'}</span>`
    }).join('')
    return `<div class="shared-score-row"><span class="shared-score-name" title="${entry.detail}">${entry.name}</span>${cells}</div>`
  }).join('')
  return CATEGORIES.filter(entry => Boolean(entry.face) === upper).map(entry => {
    const stored = state.scores[entry.id]
    const candidate = state.rolls > 0 && !rolling && stored === undefined && (!network?.active || network.canAct) ? scoreDice(state.dice, entry.id) : null
    const value = stored ?? candidate
    return `<button id="score-${entry.id}" data-score="${entry.id}" class="score-row ${stored !== undefined ? 'recorded' : ''} ${selected === entry.id ? 'selected' : ''} ${candidate !== null && candidate > 0 ? 'available' : ''}" ${stored !== undefined || !state.rolls || rolling || isFinished(state) || (network?.active && (!network.canAct || holds.pending)) ? 'disabled' : ''} aria-pressed="${selected === entry.id}" aria-label="${entry.name}, ${value === null ? '아직 굴리지 않음' : `${value}점 ${stored !== undefined ? '기록 완료' : '예상, 선택'}`}" title="${entry.detail}"><span class="score-name">${entry.face ? `<span class="mini-die">${dieFace(entry.face)}</span>` : `<span class="combo-mark">${entry.id === 'yacht' ? '✦' : entry.id === 'chance' ? '＋' : '◇'}</span>`}<span>${entry.name}<small>${entry.short}</small></span></span><span class="score-value">${stored !== undefined ? `<span class="record-check" aria-hidden="true">✓</span>` : ''}${value ?? '—'}</span></button>`
  }).join('')
}
function render() {
  if (multiWasActive && !network?.active) { stopRolling(); holds.clear(); shownResultCode = ''; lastMatch = null; state = newGame(); selected = null }
  multiWasActive = network?.active || false
  const match = network?.active ? network.snapshot : null
  const canPlay = !network?.active || (network.canAct && !holds.pending)
  const canHold = !network?.active || network.canAct || (holds.pending && network.isMyTurn)
  const displayedHeld = network?.active ? holds.values : state.held
  document.body.classList.toggle('compact-game', !network?.active || (!!match && match.phase !== 'lobby'))
  $('show-match-result').hidden = match?.phase !== 'finished'
  $('score-totals').innerHTML = match ? `<span>합계</span>${match.players.map(p => `<strong>${p.total}<small>점</small></strong>`).join('')}` : `<span>합계</span><strong>${totals(state.scores).total}<small>점</small></strong>`
  $('score-totals').style.setProperty('--players', String(match?.players.length || 1))
  const card = document.querySelector<HTMLElement>('.scorecard')!
  card.classList.toggle('shared-scorecard', !!match)
  card.style.setProperty('--players', String(match?.players.length || 1))
  $('scorecard-title').textContent = match ? '모두의 점수표' : '나의 점수표'
  $('bonus-label').textContent = match ? '내 상단 보너스' : '상단 보너스'
  $('score-columns').innerHTML = match ? `<span>점수 항목</span>${match.players.map(p => `<span class="${p.userId === network?.userId ? 'mine' : ''}">${escapeText(p.displayName)}${p.userId === network?.userId ? '<small>나</small>' : ''}</span>`).join('')}` : '<span>점수 항목</span><span>기록 / 예상</span>'
  $('match-score-summary').hidden = !match
  $('match-score-summary').innerHTML = match ? match.players.map(p => `<div class="player-score ${p.userId === match.turnUserId && match.phase === 'playing' ? 'is-turn' : ''}"><span>${escapeText(p.displayName)}${p.userId === network?.userId ? ' · 나' : ''}</span><strong>${p.total}<small>점</small></strong><small>${p.forfeited ? '기권' : match.phase === 'finished' ? '최종 점수' : p.userId === match.turnUserId ? '지금 차례' : '대기 중'}</small></div>`).join('') : ''
  document.querySelector<HTMLElement>('.board-label')!.textContent = match ? 'MULTIPLAYER' : 'SOLO CHALLENGE'
  document.querySelector<HTMLElement>('.play-area')!.hidden = !!network?.active && (!match || match.phase === 'lobby')
  const focused = document.activeElement?.id
  const done = match ? match.phase === 'finished' : isFinished(state), turns = completedTurns(state), sum = totals(state.scores)
  $('round').textContent = done ? 'ALL ROUNDS COMPLETE' : `ROUND ${String(Math.min(turns + 1, 13)).padStart(2, '0')} / 13`
  $('turn-title').textContent = done ? '당신의 한 판이 완성됐어요.' : rolling ? '행운을 굴리는 중…' : !state.rolls ? (turns ? '다음 한 수를 던져볼까요?' : '첫 주사위를 굴려볼까요?') : state.rolls === 3 ? '어디에 기록할까요?' : state.dice.every(value => value === state.dice[0]) ? '요트! 다섯 개가 모두 같아요.' : '좋은 눈은 남겨두세요.'
  $('turn-help').textContent = done ? '점수표를 살펴보거나 새로운 기록에 도전해 보세요.' : state.rolls === 3 ? '점수표의 빈 항목을 선택하고 기록해 주세요.' : state.rolls ? '더 굴려도, 지금 점수를 기록해도 좋아요.' : '주사위 다섯 개로 시작하는 나만의 한 판.'
  $('dice').innerHTML = state.dice.map((value, index) => `<button id="die-${index}" data-die="${index}" class="die ${displayedHeld[index] ? 'held' : ''} ${rolling && !displayedHeld[index] ? 'rolling' : ''}" style="--tilt:${[-9, 6, -5, 8, -7][index]}deg;--delay:${index * 25}ms" aria-label="주사위 ${index + 1}, ${value || '아직 굴리지 않음'}${value ? '눈' : ''}, ${displayedHeld[index] ? '보관 중, 누르면 해제' : '누르면 보관'}" aria-pressed="${displayedHeld[index]}" ${!state.rolls || rolling || done || !canHold ? 'disabled' : ''}><span class="die-tile">${dieFace(value)}</span><span class="held-label">${displayedHeld[index] ? '보관 중' : '보관하기'}</span></button>`).join('')
  $('hold-hint').textContent = rolling ? '보관한 주사위는 그대로 남아요.' : done ? '모든 항목을 기록했어요.' : displayedHeld.every(Boolean) ? '모두 보관 중이에요. 점수를 기록하거나 보관을 해제하세요.' : '주사위를 누르면 보관하거나 해제할 수 있어요.'
  $('roll-count').innerHTML = [1, 2, 3].map(count => `<span class="${count <= state.rolls ? 'used' : ''}"></span>`).join('') + `<small>${3 - state.rolls}번 남음</small>`
  $('roll-count').setAttribute('aria-label', `남은 굴리기 ${3 - state.rolls}회`)
  $<HTMLButtonElement>('roll').disabled = !canPlay || rolling || done || state.rolls >= 3 || state.held.every(Boolean)
  $('roll-label').textContent = done ? '게임 완료' : rolling ? '굴리는 중…' : state.rolls === 3 ? '세 번 모두 굴렸어요' : state.rolls ? '다시 굴리기' : '주사위 굴리기'
  $('roll-hint').textContent = done ? '새 게임 버튼으로 다시 시작할 수 있어요.' : state.rolls === 3 ? '점수표에서 이번 턴을 마무리하세요.' : '한 턴에 최대 3번 굴릴 수 있어요.'
  $('total').textContent = String(sum.total)
  $('best-score').textContent = record ? `${record}점` : '첫 기록에 도전!'
  $('progress-text').textContent = turns ? `${turns}개 기록 완료 · ${13 - turns}개 남음` : '13번의 선택, 나만의 최고 기록.'
  $('progress-fill').style.width = `${turns / 13 * 100}%`
  $('filled-count').textContent = `${match ? '내 기록 ' : ''}${turns} / 13`
  $('upper-scores').innerHTML = scoreRows(true)
  $('lower-scores').innerHTML = scoreRows(false)
  $('bonus-points').textContent = sum.bonus ? `${sum.upper}점 · +35 달성!` : `${sum.upper} / 63`
  $('bonus-fill').style.width = `${Math.min(sum.upper / 63, 1) * 100}%`
  const candidate = selected && state.rolls ? scoreDice(state.dice, selected) : null
  const entry = CATEGORIES.find(({ id }) => id === selected)
  $('selection-description').textContent = entry && candidate !== null ? `${entry.name} · ${candidate === 0 ? '조건 미달로 0점을 기록합니다.' : entry.detail}` : done ? '완성된 점수표예요. 수고했어요!' : state.rolls ? '점수표에서 기록할 항목을 선택하세요.' : '굴린 뒤 기록할 항목을 선택하세요.'
  $<HTMLButtonElement>('confirm').disabled = !canPlay || !selected || rolling || done
  $('confirm').innerHTML = selected ? `${candidate}점 기록하기 ${arrow}` : `점수 기록하기 ${arrow}`
  $<HTMLButtonElement>('restart').disabled = rolling || !!network?.active
  if (network?.active && !network.isMyTurn && match?.phase === 'playing') $('selection-description').textContent = '내 차례가 오면 점수를 기록할 수 있어요.'
  if (match) {
    const turnPlayer = match.players.find(p => p.userId === match.turnUserId)
    $('turn-title').textContent = match.phase === 'finished' ? '대전이 끝났어요.' : `${turnPlayer?.displayName || '플레이어'} 님의 차례`
    if (match.phase === 'finished') showMatchResult(match)
    $('turn-help').textContent = match.phase === 'finished' ? '모두의 점수표에서 최종 결과를 확인하세요.' : match.turnUserId === network?.userId ? '내 차례예요. 주사위를 굴리고 점수를 기록하세요.' : '상대의 주사위가 실시간으로 보입니다.'
    document.querySelector<HTMLElement>('.mode')!.innerHTML = '<i></i> 2~4인 대전'
  } else document.querySelector<HTMLElement>('.mode')!.innerHTML = '<i></i> 혼자 플레이'
  if (focused) {
    const target = document.getElementById(focused)
    if (target instanceof HTMLButtonElement && !target.disabled && document.activeElement !== target) target.focus({ preventScroll: true })
  }
}
function showMatchResult(match: MatchSnapshot) {
  const ranked = [...match.players].sort((a,b) => Number(a.forfeited)-Number(b.forfeited) || b.total-a.total)
  const best = ranked.find(p => !p.forfeited)?.total
  const winners = ranked.filter(p => !p.forfeited && p.total === best)
  $('match-result-title').textContent = winners.length ? `${winners.length > 1 ? '공동 ' : ''}우승 · ${winners.map(p => p.displayName).join(', ')}` : '이번 판을 마쳤어요'
  $('match-result-reason').textContent = match.reason
  $('match-result-list').innerHTML = ranked.map(p => {
    const rank = p.forfeited ? '—' : 1 + ranked.filter(other => !other.forfeited && other.total > p.total).length
    return `<li class="${!p.forfeited && p.total === best ? 'winner' : ''}"><span class="result-rank">${rank}</span><span class="result-player">${escapeText(p.displayName)}${p.userId === network?.userId ? '<small>나</small>' : ''}${p.forfeited ? '<small>기권</small>' : ''}</span><strong>${p.total}<small>점</small></strong></li>`
  }).join('')
  $('match-result-ranking').textContent = match.rankingStatus === 'saved' ? '완주 기록을 랭킹에 저장했어요.' : match.rankingStatus === 'pending' ? '완주 기록을 저장하고 있어요.' : '완주한 기록만 랭킹에 반영돼요.'
  showLeaderboard(match)
  if (shownResultCode !== match.code) {
    shownResultCode = match.code
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close())
    $<HTMLDialogElement>('match-result-dialog').showModal()
  }
}
$('show-match-result').addEventListener('click', () => $<HTMLDialogElement>('match-result-dialog').showModal())
$('match-play-again').addEventListener('click', () => {
  $<HTMLDialogElement>('match-result-dialog').close()
  void network?.playAgain()
})
function reset() {
  stopRolling(); state = newGame(); selected = null
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close())
  render(); announce('새 게임을 시작했어요. 주사위를 굴려 주세요.'); $('roll').focus({ preventScroll: true })
}
function showResult() {
  const sum = totals(state.scores), improved = sum.total > record
  record = Math.max(record, sum.total)
  try { localStorage.setItem('playhub.yacht.solo-best.v1', String(record)) } catch { storageAvailable = false }
  $('result-message').textContent = improved ? '새로운 최고 기록! 오늘의 선택이 빛났어요.' : '13번의 선택이 만든 오늘의 기록.'
  $('result-score').textContent = String(sum.total)
  $('result-upper').textContent = `${sum.upper}점`
  $('result-bonus').textContent = `+${sum.bonus}점`
  $('result-best').textContent = `${record}점`
  $('storage-note').textContent = storageAvailable ? '최고 기록은 이 브라우저에 저장돼요.' : '브라우저 저장소를 사용할 수 없어 기록은 이 화면에서만 유지돼요.'
  render(); $<HTMLDialogElement>('result-dialog').showModal()
}
$('roll').addEventListener('click', () => {
  if (rolling) return
  if (network?.active) { if (network.canAct && !holds.pending) void network.command('roll'); return }
  if (isFinished(state) || state.rolls >= 3 || state.held.every(Boolean)) return
  try {
    state = rollDice(state); selected = null; animateRoll(); render()
    announce(`${state.rolls}번째 굴리기: ${state.dice.join(', ')}. ${3 - state.rolls}번 더 굴릴 수 있어요.`)
  } catch (error) { announce(error instanceof Error ? error.message : '다시 시도해 주세요.') }
})
$('dice').addEventListener('click', event => {
  const target = (event.target as Element).closest<HTMLButtonElement>('[data-die]')
  if (!target || target.disabled || rolling) return
  if (network?.active) { holds.toggle(Number(target.dataset.die)); return }
  state = toggleHold(state, Number(target.dataset.die)); render()
})
for (const group of ['upper-scores', 'lower-scores']) $(group).addEventListener('click', event => {
  const target = (event.target as Element).closest<HTMLButtonElement>('[data-score]')
  if (!target || target.disabled || rolling || !state.rolls || (network?.active && (!network.canAct || holds.pending))) return
  selected = target.dataset.score as Category; render()
  announce(`${CATEGORIES.find(({ id }) => id === selected)!.name} ${scoreDice(state.dice, selected)}점을 선택했어요. 점수 기록하기로 확정하세요.`)
})
$('confirm').addEventListener('click', () => {
  if (!selected || rolling) return
  if (network?.active) { if (network.canAct && !holds.pending) void network.command('score', {category:selected}); return }
  const entry = CATEGORIES.find(({ id }) => id === selected)!, score = scoreDice(state.dice, selected)
  state = recordScore(state, selected); selected = null
  render(); announce(`${entry.name}에 ${score}점을 기록했어요. ${isFinished(state) ? `게임 종료! 총 ${totals(state.scores).total}점입니다.` : '다음 턴의 주사위를 굴려 주세요.'}`)
  if (isFinished(state)) showResult()
  else $('roll').focus({ preventScroll: true })
})
$('rules').addEventListener('click', () => $<HTMLDialogElement>('rules-dialog').showModal())
$('restart').addEventListener('click', () => { if (completedTurns(state) || state.rolls) $<HTMLDialogElement>('restart-dialog').showModal(); else reset() })
$('restart-confirm').addEventListener('click', reset)
$('play-again').addEventListener('click', reset)
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(button => button.addEventListener('click', () => $<HTMLDialogElement>(button.dataset.close!).close()))
render()

network = setupMultiplayer(render, (match, userId) => {
  const me = match.players.find(player => player.userId === userId)
  state = {dice:[...match.dice],held:[...match.held],rolls:match.rolls,scores:{...me?.scores}}
  const rolled = lastMatch?.code === match.code && lastMatch.phase === 'playing' && match.phase === 'playing' && lastMatch.turnUserId === match.turnUserId && match.rolls > lastMatch.rolls
  const changedTurn = lastMatch?.turnUserId !== match.turnUserId || lastMatch?.phase !== match.phase || lastMatch?.code !== match.code
  if (changedTurn) { stopRolling(); holds.clear() }
  if (match.phase !== 'finished') { shownResultCode = ''; leaderboardFor = ''; leaderboard?.hide(); $<HTMLDialogElement>('match-result-dialog').close() }
  if (rolled) animateRoll()
  lastMatch = match
  selected = null
})
