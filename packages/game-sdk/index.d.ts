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
export interface PlayHub {
  readonly user: Readonly<Player>
  readonly gameId: string
  submitScore(score: number): Promise<void>
  getTop(limit?: number): Promise<Ranking>
  /** 같은 게임에서 같은 코드(영문 대문자·숫자 4~12자)로 들어온 사람끼리 같은 방이 된다. 방은 한 번에 하나. */
  joinRoom(code: string, options?: { create?: boolean }): Promise<Room>
  /** 같은 게임에서 같은 키(영문·숫자·._- 1~40자, 보통 방 코드)로 들어온 사람끼리 같은 채팅. 채팅은 한 번에 하나. */
  joinChat(key: string): Promise<Chat>
  dispose(): void
}
/** 욕설을 음식 이름으로 바꾼 글을 돌려준다(같은 글은 항상 같은 음식). 욕이 없으면 그대로. 강아지 이름 등 게임이 받는 글에 쓴다. */
export function filterProfanity(text: string): string
export function connectPlayHub(options: { platformOrigin: string; timeoutMs?: number }): Promise<PlayHub>
