import type { PlayHub } from './index.js'

/** 게스트 기본 이름(guest_7bfe306c…)을 "게스트 7bfe"로 바꾼다. 빈 이름은 "친구". */
export declare function niceName(name: string): string

/** 칸 색. 두 색만 넘기면 버튼 글자·내 줄 바탕·글자·테두리 색은 SDK가 계산한다. */
export interface UiStyle {
  /** 게임 배경 밝기. 'light'(기본) | 'dark'. background를 주면 바탕 밝기로 자동 결정 */
  theme?: 'light' | 'dark'
  /** 강조색(버튼·내 말풍선·내 줄·연결 점). '#2a9d8f' 같은 색 코드 */
  accent?: string
  /** 칸 바탕. '#1d2540' 같은 색 코드 */
  background?: string
}
/** 게임 전체 칸의 색을 한 번에 정한다. 이미 붙은 칸도 바로 바뀐다. 인자 없이 부르면 PlayHub 기본 */
export declare function setStyle(style?: UiStyle): void
/** 색 옵션 → 칸에 넣을 CSS 변수 (화면 없음). 골조로 직접 그릴 때 같은 색을 쓰고 싶으면 */
export declare function styleVars(style?: UiStyle): { theme: 'light' | 'dark'; vars: Record<string, string> }

// ── 골조(headless) ──

export interface ChatViewMessage {
  readonly id: string
  /** 화면에 넣을 때는 textContent로 넣는다(innerHTML 금지). */
  readonly text: string
  readonly at: number
  /** 내가 보낸 메시지인지 */
  readonly mine: boolean
  readonly from: { readonly userId: string; readonly displayName: string; /** 화면용 이름 (게스트는 "게스트 7bfe") */ readonly name: string }
}

export type ChatStatus = 'closed' | 'connecting' | 'open' | 'failed' | 'disconnected'
export type ChatNotice = 'rate_limited' | 'send_failed'

export interface ChatState {
  /** 열린(또는 여는 중인) 채팅 키. 닫혀 있으면 ''. */
  readonly key: string
  readonly status: ChatStatus
  /** 오래된 것부터, 최대 keep개 */
  readonly messages: readonly ChatViewMessage[]
  /** 마지막 보내기가 실패한 이유. 다음에 보내기가 성공하면 null. */
  readonly notice: ChatNotice | null
  readonly sending: boolean
}

export type ChatSendResult = 'sent' | 'empty' | 'closed' | 'busy' | ChatNotice

export interface ChatController {
  /** 이 키(보통 방 코드)의 채팅에 들어간다. 같은 키면 아무것도 안 한다. */
  open(key: string): Promise<void>
  /** 채팅에서 나간다. */
  close(): void
  /** 앞뒤 공백을 빼고 1~200자. 결과를 돌려준다 (실패해도 throw하지 않는다). */
  send(text: string): Promise<ChatSendResult>
  readonly state: ChatState
  /** 상태가 바뀔 때마다 불린다. 등록하자마자 지금 상태로 한 번 불린다. 해제 함수를 돌려준다. */
  subscribe(listener: (state: ChatState) => void): () => void
  destroy(): void
}

/** 방 채팅의 상태와 동작만 제공한다. 화면을 직접 그리고 싶을 때 쓴다. */
export declare function createChat(sdk: PlayHub, options?: { /** 남겨 둘 메시지 수 (10~200, 기본 60) */ keep?: number }): ChatController

// ── 완성품(PlayHub 디자인) ──

export interface MountChatOptions extends UiStyle {
  /** 게임 배경에 맞춘 밝기. 색은 PlayHub 디자인으로 고정이다. 기본 'light'. */
  theme?: 'light' | 'dark'
  /** 메시지 목록 높이 (숫자면 px, 기본 140px) */
  height?: number | string
  /** 입력칸에서 Esc를 누르면 입력칸에서 빠져나온 뒤 불린다 (예: 게임 캔버스로 포커스 돌리기) */
  onEscape?: () => void
  keep?: number
}

export interface ChatView {
  open(key: string): Promise<void>
  close(): void
  readonly key: string
  readonly state: ChatState
  /** close() 후 그렸던 화면까지 지운다. */
  destroy(): void
}

/**
 * PlayHub 디자인의 방 채팅 칸을 container에 그린다. Shadow DOM 안에 그려서 게임 CSS가 섞이지 않는다.
 * container 자체의 바깥 여백·폭은 게임이 정해도 된다.
 */
export declare function mountChat(container: HTMLElement, sdk: PlayHub, options?: MountChatOptions): ChatView

// ── 방 목록·방 만들기 ──

export declare const CODE_LENGTH: 6
/** 입력한 초대코드를 대문자·숫자 6자리로 정리 */
export declare function normalizeCode(raw: string): string
/** 방 이름: 적은 이름(공백 정리, 20자까지). 비우면 "내 이름의 방" */
export declare function roomTitle(typed: string, myName: string): string
/** 목록에 보일 게임 타입: 2팀이면 "2:2"처럼, 아니면 "4명" */
export declare function roomType(room: { max: number; teams: number }): string
/** SDK 오류(code)를 화면 문구로 */
export declare function roomErrorText(error: unknown): string

export interface RoomView {
  id: string
  code: string
  title: string
  /** 방장 이름(서버 값) */
  host: string
  /** 보여 줄 방장 이름 (게스트는 "게스트 7bfe") */
  hostName: string
  players: number
  max: number
  teams: number
  /** roomType() 결과 */
  type: string
  full: boolean
  open: boolean
}

export interface RoomsState {
  /** show()/start() 뒤 목록을 주기적으로 새로 받는 중 */
  running: boolean
  status: 'idle' | 'loading' | 'ready' | 'failed'
  rooms: readonly RoomView[]
  /** 방 만들기·들어가기를 하는 중이면 그 종류 (그동안 버튼이 잠긴다) */
  busy: null | 'create' | 'join'
  /** 화면에 보일 오류 문구 */
  error: string | null
}

export interface RoomsOptions<C = unknown> {
  /** 방 만들기. 게임이 sdk.createRoom 등으로 실제로 만든다. 실패하면 throw (SDK 오류면 문구로 바뀐다, 문자열이면 그대로 보인다). */
  onCreate(request: { title: string; choice: C | undefined }): Promise<unknown> | unknown
  /** 방 들어가기. 목록에서 고르면 id와 code, 초대코드로 들어가면 id는 null. */
  onJoin(target: { id: string | null; code: string }): Promise<unknown> | unknown
  /** 목록 새로고침 간격 ms (기본 3000) */
  interval?: number
}

export interface RoomsController {
  start(): void
  stop(): void
  refresh(): void
  create(title: string, choice?: unknown): Promise<boolean>
  join(room: RoomView): Promise<boolean>
  joinCode(raw: string): Promise<boolean>
  setError(text: string | null): void
  readonly state: RoomsState
  subscribe(listener: (state: RoomsState) => void): () => void
  destroy(): void
}

/** 방 목록·방 만들기의 상태와 동작만 제공한다. 화면을 직접 그리고 싶을 때 쓴다. */
export declare function createRooms<C = unknown>(sdk: PlayHub, options: RoomsOptions<C>): RoomsController

export interface MountRoomsOptions<C = unknown> extends RoomsOptions<C>, UiStyle {
  theme?: 'light' | 'dark'
  /** 칸 제목 (기본 '친구와 하기', 빈 문자열이면 제목 줄을 숨긴다) */
  title?: string
  /** 제목 옆 작은 설명 (예: '빈자리는 컴퓨터가 채워요') */
  hint?: string
  /** 방 만들 때 고를 게임 타입 (예: 2:2 / 3:3). 2개 이상일 때만 버튼으로 보인다. 고른 value가 onCreate의 choice로 간다. */
  choices?: { label: string; value: C }[]
  /** 처음 골라 둘 choice value (기본 첫 번째) */
  choice?: C
  /** 목록의 게임 타입 글자를 바꾸고 싶을 때 (기본 roomType) */
  roomType?: (room: RoomView) => string
  /** 열린 방 목록 높이 (숫자면 px, 기본 168px) */
  height?: number | string
  /** 입력칸에서 Esc를 누르면 불린다 */
  onEscape?: () => void
}

export interface RoomsView {
  /** 보이고 목록을 새로 받기 시작 */
  show(): void
  /** 숨기고 새로고침을 멈춤 (방에 들어갔을 때) */
  hide(): void
  refresh(): void
  setError(text: string | null): void
  readonly state: RoomsState
  destroy(): void
}

/** PlayHub 디자인의 방 목록·방 만들기 칸. 처음엔 숨겨져 있다. */
export declare function mountRooms<C = unknown>(container: HTMLElement, sdk: PlayHub, options: MountRoomsOptions<C>): RoomsView

// ── 대기실 ──

export interface WaitingPlayer {
  userId: string
  /** 보여 줄 이름 (게스트는 "게스트 7bfe") */
  name: string
  host: boolean
  me: boolean
  ready: boolean
  /** 팀 없는 방이면 null */
  team: number | null
}
export interface WaitingGroup {
  /** 팀 번호 (팀 없는 방이면 null) */
  team: number | null
  players: readonly WaitingPlayer[]
  /** 남은 자리 수 */
  open: number
}
export interface WaitingModel {
  title: string
  code: string
  max: number
  /** 0이면 팀 없음 */
  teams: number
  /** 팀 하나의 정원 (팀 없으면 max) */
  size: number
  players: readonly WaitingPlayer[]
  groups: readonly WaitingGroup[]
  mine: WaitingPlayer | null
  isHost: boolean
  ready: boolean
  /** 시작할 수 없는 이유 (없으면 null) */
  problem: string | null
  /** 팀 바꾸기로 갈 팀 (못 가면 null) */
  nextTeam: number | null
}

/** 로비 상태를 대기실 화면용 모델로 바꾼다 (서버와 같은 시작 조건 포함). */
export declare function lobbyModel(state: import('./index.js').LobbyState, me: string): WaitingModel

export interface MountWaitingRoomOptions extends UiStyle {
  theme?: 'light' | 'dark'
  /** 팀 이름·색 (팀 번호 순서). 기본 "1팀"… */
  teams?: { name: string; color?: string }[]
  /** 빈자리에 보일 글자 (기본 "빈자리"). 예: 컴퓨터가 채울 자리 이름 */
  emptySlot?: (team: number | null, index: number) => string
  /** 팀 바꾸기 버튼 (기본 true). 게임이 직접 고르게 하면 false */
  teamSwitch?: boolean
  /** 초대 링크를 만든다. 없으면 "링크 복사" 버튼을 숨긴다. */
  inviteLink?: (code: string) => string
  /** 안내 문구를 바꾸고 싶을 때. null을 돌려주면 기본 문구 */
  note?: (model: WaitingModel) => string | null
  /** 나가기 버튼. 방을 나가는 정리는 게임이 한다. */
  onLeave?: () => void
  /** update()로 그리는 방(로비 SDK가 아닌 방)에서만 쓴다. attach(lobby)면 SDK를 바로 부른다. */
  onReady?: (ready: boolean) => Promise<unknown> | unknown
  onStart?: () => Promise<unknown> | unknown
  onTeam?: (team: number) => Promise<unknown> | unknown
}

export interface WaitingRoomView {
  /** 로비 SDK의 Lobby를 붙인다. 상태가 바뀔 때마다 다시 그린다. */
  attach(lobby: import('./index.js').Lobby, me?: string): void
  detach(): void
  /** 로비 SDK가 아닌 방은 모델을 직접 넘긴다. */
  update(model: WaitingModel): void
  setNote(text: string | null, error?: boolean): void
  show(): void
  hide(): void
  readonly model: WaitingModel | null
  destroy(): void
}

/**
 * PlayHub 디자인의 대기실 칸. container 안에 넣어 둔 자식 요소(게임만의 고르기 등)는 칸 가운데에 보인다.
 */
export declare function mountWaitingRoom(container: HTMLElement, options?: MountWaitingRoomOptions): WaitingRoomView

// ── 리더보드(랭킹) ─────────────────────────────────────

export interface RankingRow {
  userId: string
  /** niceName으로 정리한 이름 */
  name: string
  rank: number
  score: number
  me: boolean
}

export interface RankingModel {
  /** TOP N 줄 */
  rows: readonly RankingRow[]
  /** 내 기록 (없으면 null) */
  mine: RankingRow | null
  /** 내 기록이 TOP N 밖이면 true (목록 아래에 한 줄 더 그린다) */
  mineOutside: boolean
  empty: boolean
}

/** getTop() 결과를 화면용 모델로 바꾼다. 직접 그리고 싶은 게임이 쓴다. */
export declare function rankingModel(ranking: import('./index.js').Ranking | null | undefined, myUserId?: string, limit?: number): RankingModel

export interface MountLeaderboardOptions extends UiStyle {
  /** 기본 light. 어두운 게임 화면이면 dark */
  theme?: 'light' | 'dark'
  /** 몇 등까지 보일지 (1~50, 기본 5) */
  limit?: number
  /** 칸 제목 (기본 "랭킹 TOP 5") */
  title?: string
  /** 점수 뒤 단위 (기본 "점", 빈 문자열이면 없음) */
  unit?: string
  /** 점수 글자 (기본 1,234 모양) */
  format?: (score: number) => string
  /** 기록이 하나도 없을 때 문구 */
  emptyText?: string
}

export interface LeaderboardView {
  /** sdk.getTop(limit)으로 다시 받아 그린다. 실패하면 "다시" 버튼이 보인다. */
  load(): Promise<{ status: 'idle' | 'loading' | 'ready' | 'error'; model: RankingModel | null }>
  /** 이미 받은 랭킹을 그린다 */
  set(ranking: import('./index.js').Ranking): void
  show(): void
  hide(): void
  readonly state: { status: 'idle' | 'loading' | 'ready' | 'error'; model: RankingModel | null }
  destroy(): void
}

/** PlayHub 디자인의 랭킹 칸. 점수 저장(submitScore)이 끝난 뒤 load()를 부르면 된다. */
export declare function mountLeaderboard(container: HTMLElement, sdk: import('./index.js').PlayHub, options?: MountLeaderboardOptions): LeaderboardView
