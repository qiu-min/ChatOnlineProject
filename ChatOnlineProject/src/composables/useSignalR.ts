import { ref } from 'vue'
import {
  HubConnectionBuilder,
  HubConnectionState,
  type HubConnection,
} from '@microsoft/signalr'
import {
  ensureChatAuthToken,
  setChatAuthContext,
  type ChatAuthRole,
} from '../api/auth'
import { CHAT_HUB_URL } from '../api/chat-config'
import type {
  ConversationMessageResponse,
  ConversationEvaluationResponse,
  CreateConversationResponse,
  UploadFileResponse,
} from '../types/customer-chat-types'

let sharedConnection: HubConnection | null = null
let connectionIdentity: string | null = null
const connectionState = ref<'connecting' | 'connected' | 'disconnected' | 'reconnecting'>('disconnected')
const registeredAccount = ref<string | null>(null)
const registeredRole = ref<ChatAuthRole | null>(null)

const listenerCleanups: Array<() => void> = []

function onEvent<T>(method: string, callback: (data: T) => void) {
  if (!sharedConnection) return () => {}

  sharedConnection.on(method, callback)
  const cleanup = () => sharedConnection?.off(method, callback)
  listenerCleanups.push(cleanup)
  return cleanup
}

async function resetConnection() {
  if (sharedConnection) {
    await sharedConnection.stop()
    sharedConnection = null
  }

  connectionIdentity = null
  registeredAccount.value = null
  registeredRole.value = null
  connectionState.value = 'disconnected'
}

async function ensureConnection(identity: string): Promise<HubConnection> {
  if (sharedConnection && connectionIdentity && connectionIdentity !== identity) {
    await resetConnection()
  }

  if (sharedConnection && sharedConnection.state === HubConnectionState.Connected) {
    return sharedConnection
  }

  if (!sharedConnection) {
    sharedConnection = new HubConnectionBuilder()
      .withUrl(CHAT_HUB_URL, {
        accessTokenFactory: () => ensureChatAuthToken(),
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .build()

    connectionIdentity = identity

    sharedConnection.onreconnecting(() => {
      connectionState.value = 'reconnecting'
    })

    sharedConnection.onreconnected(() => {
      connectionState.value = 'connected'
      if (registeredAccount.value) {
        sharedConnection?.invoke('Register', registeredAccount.value).catch(console.error)
      }
    })

    sharedConnection.onclose(() => {
      connectionState.value = 'disconnected'
    })
  }

  if (sharedConnection.state === HubConnectionState.Disconnected) {
    connectionState.value = 'connecting'
    try {
      await sharedConnection.start()
      connectionState.value = 'connected'
    } catch (err) {
      connectionState.value = 'disconnected'
      throw err
    }
  }

  return sharedConnection
}

export function useSignalR() {
  async function connect(account: string, role: ChatAuthRole = 'customer') {
    setChatAuthContext(account, role)
    const identity = `${role}:${account}`
    const conn = await ensureConnection(identity)
    registeredAccount.value = account
    registeredRole.value = role
    await conn.invoke('Register', account)
  }

  async function joinConversation(conversationId: string) {
    if (!registeredAccount.value || !registeredRole.value) {
      throw new Error('SignalR connection has not been initialized')
    }

    const conn = await ensureConnection(`${registeredRole.value}:${registeredAccount.value}`)
    await conn.invoke('JoinConversation', conversationId)
  }

  async function leaveConversation(conversationId: string) {
    if (!registeredAccount.value || !registeredRole.value) {
      throw new Error('SignalR connection has not been initialized')
    }

    const conn = await ensureConnection(`${registeredRole.value}:${registeredAccount.value}`)
    await conn.invoke('LeaveConversation', conversationId)
  }

  async function sendMessage(conversationId: string, senderAccount: string, content: string) {
    if (!registeredRole.value) {
      throw new Error('SignalR connection has not been initialized')
    }

    const conn = await ensureConnection(`${registeredRole.value}:${senderAccount}`)
    await conn.invoke('SendMessage', conversationId, senderAccount, content)
  }

  async function sendTyping(conversationId: string, senderAccount: string) {
    if (!registeredRole.value) {
      throw new Error('SignalR connection has not been initialized')
    }

    const conn = await ensureConnection(`${registeredRole.value}:${senderAccount}`)
    await conn.invoke('SendTyping', conversationId, senderAccount)
  }

  async function stopTyping(conversationId: string, senderAccount: string) {
    if (!registeredRole.value) {
      throw new Error('SignalR connection has not been initialized')
    }

    const conn = await ensureConnection(`${registeredRole.value}:${senderAccount}`)
    await conn.invoke('StopTyping', conversationId, senderAccount)
  }

  function onReceiveMessage(callback: (msg: ConversationMessageResponse) => void) {
    return onEvent<ConversationMessageResponse>('ReceiveMessage', callback)
  }

  function onConversationCreated(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationCreated', callback)
  }

  function onConversationAssigned(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationAssigned', callback)
  }

  function onConversationClosed(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationClosed', callback)
  }

  function onConversationClosingConfirmation(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationClosingConfirmation', callback)
  }

  function onConversationReopened(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationReopened', callback)
  }

  function onConversationEvaluated(callback: (data: ConversationEvaluationResponse) => void) {
    return onEvent<ConversationEvaluationResponse>('ConversationEvaluated', callback)
  }

  function onUserTyping(callback: (data: { conversationId: string; account: string }) => void) {
    return onEvent<{ conversationId: string; account: string }>('UserTyping', callback)
  }

  function onUserStopTyping(callback: (data: { conversationId: string; account: string }) => void) {
    return onEvent<{ conversationId: string; account: string }>('UserStopTyping', callback)
  }

  function onFileUploaded(callback: (data: UploadFileResponse) => void) {
    return onEvent<UploadFileResponse>('FileUploaded', callback)
  }

  function onError(callback: (data: { message: string }) => void) {
    return onEvent<{ message: string }>('Error', callback)
  }

  async function disconnect() {
    listenerCleanups.forEach(fn => fn())
    listenerCleanups.length = 0
    await resetConnection()
  }

  return {
    connectionState,
    registeredAccount,
    connect,
    disconnect,
    joinConversation,
    leaveConversation,
    sendMessage,
    sendTyping,
    stopTyping,
    onReceiveMessage,
    onConversationCreated,
    onConversationAssigned,
    onConversationClosed,
    onConversationClosingConfirmation,
    onConversationReopened,
    onConversationEvaluated,
    onFileUploaded,
    onUserTyping,
    onUserStopTyping,
    onError,
  }
}
