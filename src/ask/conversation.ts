import type { AskSource, ChatMessage } from './types'
import type { ReasoningMode } from '../multiSource/types'

export type PendingQuestion = { id: string; question: string; sourceOnly?: boolean; sourceOverride?: AskSource; skillId?: string; reasoningMode?:ReasoningMode; unavailableSourceIds?:string[] }
export type ConversationState = {
  sourceKey: string
  messages: ChatMessage[]
  pending: PendingQuestion[]
  activeId?: string
  error?: string
}

export type ConversationAction =
  | { type: 'reset'; sourceKey: string }
  | { type: 'restore'; sourceKey: string; messages: ChatMessage[] }
  | { type: 'scope'; sourceKey: string; preservePending?: boolean }
  | { type: 'enqueue'; sourceKey: string; id: string; question: string; sourceOnly?: boolean; sourceOverride?: AskSource; skillId?: string; reasoningMode?:ReasoningMode; unavailableSourceIds?:string[] }
  | { type: 'start'; sourceKey: string; id: string }
  | { type: 'complete'; sourceKey: string; id: string; answer: Omit<ChatMessage, 'id' | 'role'> }
  | { type: 'fail'; sourceKey: string; id: string; message: string }

export const emptyConversation = (sourceKey: string): ConversationState => ({
  sourceKey, messages: [], pending: [],
})

export function conversationReducer(state: ConversationState, action: ConversationAction): ConversationState {
  if (action.type === 'reset') return emptyConversation(action.sourceKey)
  if (action.type === 'restore') return {sourceKey:action.sourceKey,messages:action.messages.slice(-12),pending:[]}
  if (action.type === 'scope') {
    if (state.sourceKey === action.sourceKey) return state
    if (action.preservePending && !state.activeId) return {
      sourceKey: action.sourceKey, pending: state.pending,
      messages: state.messages.filter((message) => state.pending.some((item) => item.id === message.id)),
    }
    return emptyConversation(action.sourceKey)
  }
  if (action.type === 'enqueue') {
    const current = state.sourceKey === action.sourceKey ? state : emptyConversation(action.sourceKey)
    return {
      ...current,
      messages: [...current.messages, { id: action.id, role: 'user', content: action.question }],
      pending: [...current.pending, { id: action.id, question: action.question, ...(action.sourceOnly ? { sourceOnly: true } : {}),
        ...(action.sourceOverride ? { sourceOverride: action.sourceOverride } : {}),
        ...(action.skillId ? { skillId: action.skillId } : {}),
        ...(action.reasoningMode ? { reasoningMode:action.reasoningMode } : {}),
        ...(action.unavailableSourceIds?.length?{unavailableSourceIds:action.unavailableSourceIds}:{}) }],
      error: undefined,
    }
  }
  if (state.sourceKey !== action.sourceKey) return state
  if (action.type === 'start') {
    if (state.activeId || state.pending[0]?.id !== action.id) return state
    return { ...state, activeId: action.id, pending: state.pending.slice(1), error: undefined }
  }
  if (action.type === 'complete') {
    if (state.activeId !== action.id) return state
    return {
      ...state, activeId: undefined,
      messages: [...state.messages, { id: `${action.id}:answer`, role: 'assistant', ...action.answer }],
    }
  }
  if (state.activeId !== action.id && state.pending[0]?.id !== action.id) return state
  return {
    ...state,
    activeId: state.activeId === action.id ? undefined : state.activeId,
    pending: state.pending.filter((item) => item.id !== action.id),
    error: action.message,
  }
}
