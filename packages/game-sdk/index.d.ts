export type Player = { userId: string; displayName: string }
export type RankEntry = Player & { rank: number; score: number }
export type Ranking = { records: RankEntry[]; myRecord: RankEntry | null }
export class PlayHubError extends Error { code: string }
export interface Room {
  readonly code: string
  /** 나를 뺀, 지금 방에 있는 사람들 */
  readonly others: Player[]
  readonly closed: boolean
  /** 방장: 대기실에서 true, 게임 시작 시 false. 포털의 친구 초대/같이하기 노출을 제어한다. */
  setJoinable(joinable: boolean): Promise<void>
  /** 현재 대기방의 PlayHub 숏링크. 방장만 발급 가능. */
  getInviteLink(): Promise<string>
  /** 방의 다른 사람 모두에게 보낸다. 4,096자 이하로 직렬화되는 JSON 객체만 된다. */
  send(data: object): Promise<void>
  leave(): Promise<void>
  /** 받은 데이터는 상대 게임이 보낸 값이라 믿지 말고 검사해서 쓴다. */
  onMessage(listener: (data: unknown, from: Player) => void): () => void
  onPlayers(listener: (change: { joined: Player[]; left: Player[] }) => void): () => void
  /** 연결이 끊기거나 leave()로 나가면 한 번 불린다. */
  onClose(listener: () => void): () => void
}
export interface ChatMessage {
  readonly id: string
  /** 공백을 뺀 1~200자. 화면에 넣을 때는 textContent로 넣는다(innerHTML 금지). */
  readonly text: string
  readonly from: Player
  /** 보낸 시각 (ms) */
  readonly at: number
}
export interface Chat {
  readonly key: string
  /** 들어올 때 받은 최근 메시지 (오래된 것부터, 최대 30개) */
  readonly history: ChatMessage[]
  readonly closed: boolean
  /** 공백을 뺀 1~200자. 5초에 5개까지 보낼 수 있다(넘으면 RATE_LIMITED). */
  send(text: string): Promise<void>
  leave(): Promise<void>
  /** 내가 보낸 메시지도 여기로 돌아온다. from.userId로 내 것인지 구분한다. */
  onMessage(listener: (message: ChatMessage) => void): () => void
  /** 연결이 끊기거나 leave()로 나가면 한 번 불린다. */
  onClose(listener: () => void): () => void
}
export interface LobbyPlayer extends Player {
  /** 0부터 시작하는 팀 번호. 팀 없는 방(teams=0)이면 null */
  team: number | null
  ready: boolean
}
export interface LobbyState {
  /** 방 ID (joinLobby에 쓰는 값). 방이 살아 있는 동안 바뀌지 않는다. */
  id: string
  /** 6자리 방 코드 (joinByCode·초대 링크·채팅 키에 쓰는 값) */
  code: string
  title: string
  /** 방장 userId */
  host: string
  max: number
  /** 0이면 팀 없음, 2~4 */
  teams: number
  /** true면 팀마다 1명 이상 있어야 시작할 수 있다 */
  teamsMustBeFilled: boolean
  started: boolean
  /** 들어온 순서 */
  players: LobbyPlayer[]
}
export interface RoomSummary { id: string; code: string; title: string; /** 방장 이름 */ host: string; players: number; max: number; teams: number; open: boolean }
export interface CreateRoomOptions {
  /** 공백을 뺀 1~40자 */
  title: string
  /** 정원 2~8 */
  max: number
  /** 0(팀 없음, 기본) 또는 2~4. 정원보다 많을 수 없다 */
  teams?: number
  /** 기본 true. false면 한 팀에만 사람이 있어도 시작할 수 있다(빈자리는 게임이 컴퓨터로 채운다) */
  teamsMustBeFilled?: boolean
}
export interface StartInfo { seed: number; /** 시작할 때의 players 순서 (userId) */ order: string[] }
export interface Lobby {
  /** 내 userId */
  readonly me: string
  /** 마지막으로 받은 서버 상태의 복사본 */
  readonly state: LobbyState
  readonly closed: boolean
  /** 사람·팀·준비·방장·시작 여부가 바뀔 때마다 새 상태 */
  onLobby(listener: (state: LobbyState) => void): () => void
  /** 시작 전에만 */
  setReady(ready: boolean): Promise<void>
  /** 시작 전에만. 팀을 바꾸면 준비가 풀린다. 팀 정원(ceil(max/teams))이 차 있으면 서버가 무시한다 */
  setTeam(team: number): Promise<void>
  /** 방장만. 2명 이상 + 전원 준비 (+ teamsMustBeFilled면 팀마다 1명). 아니면 NOT_HOST / NOT_READY */
  start(): Promise<void>
  /** 방장만. 판이 끝난 뒤 같은 방을 대기실로 되돌린다 (started=false, 모두 준비 해제, 목록에 다시 보임) */
  reopen(): Promise<void>
  /** 서버가 seed와 순서를 정해 모두(나 포함)에게 한 번 보낸다 */
  onStart(listener: (info: StartInfo) => void): () => void
  /** 시작 후에만. 나를 뺀 모두에게. 4,096자 이하 JSON 객체. 한 사람당 초당 30개를 넘으면 서버가 버린다 */
  send(data: object): Promise<void>
  /** from은 서버가 채운다(위조 불가). data는 다른 게임 화면이 보낸 값이라 검사해서 쓴다 */
  onMessage(listener: (data: unknown, from: Player) => void): () => void
  /** 연결이 끊기거나 leave()로 나가면 한 번 불린다 */
  onClose(listener: () => void): () => void
  leave(): Promise<void>
}
export interface PlayHub {
  readonly user: Readonly<Player>
  readonly gameId: string
  submitScore(score: number): Promise<void>
  getTop(limit?: number): Promise<Ranking>
  /** 같은 게임에서 같은 코드(영문 대문자·숫자 4~12자)로 들어온 사람끼리 같은 방이 된다. 방은 한 번에 하나. */
  joinRoom(code: string, options?: { create?: boolean; /** create일 때 방 이름 (비우면 '내 이름의 방') */ title?: string }): Promise<Room>
  /** 같은 게임에서 같은 키(영문·숫자·._- 1~40자, 보통 방 코드)로 들어온 사람끼리 같은 채팅. 채팅은 한 번에 하나. */
  joinChat(key: string): Promise<Chat>
  /** 이 게임의 들어갈 수 있는 방 (시작 전 + 자리 있음) */
  listRooms(): Promise<RoomSummary[]>
  /** 방을 만들고 방장으로 들어간다. 로비는 한 번에 하나 */
  createRoom(options: CreateRoomOptions): Promise<Lobby>
  /** 목록에서 고른 방 (RoomSummary.id) */
  joinLobby(id: string): Promise<Lobby>
  /** 초대 링크의 6자리 코드. 없으면 NO_ROOM, 꽉 찼으면 ROOM_FULL, 시작했으면 ROOM_STARTED */
  joinByCode(code: string): Promise<Lobby>
  dispose(): void
}
/** 욕설을 음식 이름으로 바꾼 글을 돌려준다(같은 글은 항상 같은 음식). 욕이 없으면 그대로. 강아지 이름 등 게임이 받는 글에 쓴다. */
export function filterProfanity(text: string): string
export function connectPlayHub(options: { platformOrigin: string; timeoutMs?: number }): Promise<PlayHub>
