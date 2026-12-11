import type { ChatMessage, GuestUser } from '~/lib/playhub'
import type { DirectConversation } from '~/lib/direct-chat'
export function useDirectChatState() {
  return {
    conversations: useState<DirectConversation[]>('direct-conversations', () => []),
    selected: useState<GuestUser | null>('direct-selected', () => null),
    messages: useState<ChatMessage[]>('direct-messages', () => []),
    connected: useState('direct-connected', () => false),
    loading: useState('direct-loading', () => false),
    sending: useState('direct-sending', () => false),
    error: useState('direct-error', () => ''),
    draft: useState('direct-draft', () => ''),
    olderAvailable: useState('direct-older', () => true),
  }
}
export function useDirectChats() {
  const app = useNuxtApp()
  const state = useDirectChatState()
  return { ...state,
    unread: computed(() => state.conversations.value.filter(c => c.unread).length),
    openChat: (player: GuestUser) => app.$directChats?.open(player),
    closeChat: () => app.$directChats?.back(),
    sendMessage: () => app.$directChats?.send(),
    retryChat: () => app.$directChats?.retry(),
    loadOlder: () => app.$directChats?.older(),
  }
}
