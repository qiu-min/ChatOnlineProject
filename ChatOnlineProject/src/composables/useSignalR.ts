import { ref } from 'vue'
import {
  HubConnectionBuilder,
  HubConnectionState,
  type HubConnection,
} from '@microsoft/signalr'
import type {
  ConversationMessageResponse,
  CreateConversationResponse,
  ConversationEvaluationResponse,
  UploadFileResponse,
} from '../types/customer-chat-types'

const HUB_URL = 'https://localhost:44356/hubs/chat'
//const HUB_URL = 'http://localhost:5119/hubs/chat'

// 全局单例连接（所有组件共享同一连接）
let sharedConnection: HubConnection | null = null
const connectionState = ref<'connecting' | 'connected' | 'disconnected' | 'reconnecting'>('disconnected')
const registeredAccount = ref<string | null>(null)

// 事件监听器注册表，用于清理
const listenerCleanups: Array<() => void> = []

function onEvent<T>(method: string, callback: (data: T) => void) {
  if (!sharedConnection) return () => {}

  sharedConnection.on(method, callback)
  const cleanup = () => sharedConnection?.off(method, callback)
  listenerCleanups.push(cleanup)
  return cleanup
}

async function ensureConnection(): Promise<HubConnection> {
  if (sharedConnection && sharedConnection.state === HubConnectionState.Connected) {
    return sharedConnection
  }

  if (!sharedConnection) {
    sharedConnection = new HubConnectionBuilder()
      .withUrl(HUB_URL)
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .build()

    sharedConnection.onreconnecting(() => {
      connectionState.value = 'reconnecting'
    })

    sharedConnection.onreconnected(() => {
      connectionState.value = 'connected'
      // 断线重连后重新注册账号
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
  /**
   * 连接 SignalR 并注册用户账号
   */
  async function connect(account: string) {
    const conn = await ensureConnection()
    registeredAccount.value = account
    await conn.invoke('Register', account)
  }

  /**
   * 加入会话组，开始接收该会话的实时消息
   */
  async function joinConversation(conversationId: string) {
    const conn = await ensureConnection()
    await conn.invoke('JoinConversation', conversationId)
  }

  /**
   * 离开会话组
   */
  async function leaveConversation(conversationId: string) {
    const conn = await ensureConnection()
    await conn.invoke('LeaveConversation', conversationId)
  }

  /**
   * 通过 SignalR 发送实时消息（替代 REST API 发送）
   */
  async function sendMessage(conversationId: string, senderAccount: string, content: string) {
    const conn = await ensureConnection()
    await conn.invoke('SendMessage', conversationId, senderAccount, content)
  }

  /**
   * 发送正在输入指示
   */
  async function sendTyping(conversationId: string, senderAccount: string) {
    const conn = await ensureConnection()
    await conn.invoke('SendTyping', conversationId, senderAccount)
  }

  /**
   * 停止输入指示
   */
  async function stopTyping(conversationId: string, senderAccount: string) {
    const conn = await ensureConnection()
    await conn.invoke('StopTyping', conversationId, senderAccount)
  }

  /**
   * 监听新消息
   */
  function onReceiveMessage(callback: (msg: ConversationMessageResponse) => void) {
    return onEvent<ConversationMessageResponse>('ReceiveMessage', callback)
  }

  /**
   * 监听新会话创建（客服端监听）
   */
  function onConversationCreated(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationCreated', callback)
  }

  /**
   * 监听会话分配
   */
  function onConversationAssigned(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationAssigned', callback)
  }

  /**
   * 监听会话关闭
   */
  function onConversationClosed(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationClosed', callback)
  }

  /**
   * 监听会话正在等待用户确认关闭（客服发起结束）
   */
  function onConversationClosingConfirmation(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationClosingConfirmation', callback)
  }

  /**
   * 监听会话重新打开
   */
  function onConversationReopened(callback: (data: CreateConversationResponse) => void) {
    return onEvent<CreateConversationResponse>('ConversationReopened', callback)
  }

  /**
   * 监听会话评价
   */
  function onConversationEvaluated(callback: (data: ConversationEvaluationResponse) => void) {
    return onEvent<ConversationEvaluationResponse>('ConversationEvaluated', callback)
  }

  /**
   * 监听对方正在输入
   */
  function onUserTyping(callback: (data: { conversationId: string; account: string }) => void) {
    return onEvent<{ conversationId: string; account: string }>('UserTyping', callback)
  }

  /**
   * 监听对方停止输入
   */
  function onUserStopTyping(callback: (data: { conversationId: string; account: string }) => void) {
    return onEvent<{ conversationId: string; account: string }>('UserStopTyping', callback)
  }

  /**
   * 监听文件上传通知
   */
  function onFileUploaded(callback: (data: UploadFileResponse) => void) {
    return onEvent<UploadFileResponse>('FileUploaded', callback)
  }

  /**
   * 监听服务端错误
   */
  function onError(callback: (data: { message: string }) => void) {
    return onEvent<{ message: string }>('Error', callback)
  }

  /**
   * 断开连接并清理所有监听器
   */
  async function disconnect() {
    listenerCleanups.forEach(fn => fn())
    listenerCleanups.length = 0

    if (sharedConnection) {
      await sharedConnection.stop()
      sharedConnection = null
    }

    connectionState.value = 'disconnected'
    registeredAccount.value = null
  }

  return {
    // 状态
    connectionState,
    registeredAccount,

    // 连接管理
    connect,
    disconnect,

    // 会话操作
    joinConversation,
    leaveConversation,

    // 消息操作
    sendMessage,
    sendTyping,
    stopTyping,

    // 事件监听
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
