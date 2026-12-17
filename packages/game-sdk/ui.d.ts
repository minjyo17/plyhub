import type { PlayHub } from './index.js'

/** 게스트 기본 이름(guest_7bfe306c…)을 "게스트 7bfe"로 바꾼다. 빈 이름은 "친구". */
export declare function niceName(name: string): string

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

export interface MountChatOptions {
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
