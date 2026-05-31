/**
 * 客服聊天系统 - TypeScript 类型定义
 * 基于后端 WebApi.Model.Model.CustomerChatModels.ChatModel
 * 
 * 使用方法：
 * 1. 将此文件复制到你的 Vue 项目中 (例如: src/types/customer-chat.ts)
 * 2. 在需要的地方 import 使用
 */

// ==================== 枚举类型 ====================

/** 会话状态 */
export const ConversationStatus = {
  Queued: 'Queued',
  Active: 'Active',
  WaitingEvaluation: 'WaitingEvaluation',
  Archived: 'Archived',
  Expired: 'Expired',
  ClosingConfirmation: 'ClosingConfirmation',
} as const

export type ConversationStatus =
  (typeof ConversationStatus)[keyof typeof ConversationStatus]


// ==================== 请求模型 ====================

/** 创建会话请求 */
export interface CreateConversationRequest {
  /** 客户账号 */
  customerAccount: string
  /** 初始消息内容 */
  initialMessage: string
  /** 服务代理账号 (可选) */
  serviceAgentAccount?: string
  /** 业务类型 (可选) */
  businessType?: string
}

/** 发送消息请求 */
export interface SendMessageRequest {
  /** 发送人账号 */
  senderAccount: string
  /** 消息内容 */
  content: string
}

/** 分配会话请求 */
export interface AssignConversationRequest {
  /** 服务代理账号 */
  serviceAgentAccount: string
}

/** 关闭会话请求 */
export interface CloseConversationRequest {
  /** 操作人账号 */
  operatorAccount: string
}

/** 评价会话请求 */
export interface EvaluateConversationRequest {
  /** 客户账号 */
  customerAccount: string
  /** 评分 (1-5) */
  score: number
  /** 评价内容 */
  comment: string
}

// ==================== 响应模型 ====================

/** 会话信息响应 */
export interface CreateConversationResponse {
  /** 会话ID */
  conversationId: string
  /** 客户账号 */
  customerAccount: string
  /** 服务代理账号 */
  serviceAgentAccount: string | null
  /** 会话状态 */
  status: ConversationStatus
  /** 创建时间 (UTC) */
  createdAtUtc: string
  /** 过期时间 (UTC, 计算属性: createdAtUtc + 1小时) */
  expiresAtUtc: string
}

/** 排队位置响应 */
export interface QueuePositionResponse {
  /** 前方排队人数（-1 表示不在排队状态） */
  positionAhead: number
}

/** 会话消息响应 */
export interface ConversationMessageResponse {
  /** 消息ID */
  messageId: string
  /** 会话ID */
  conversationId: string
  /** 发送人账号 */
  senderAccount: string
  /** 消息内容 */
  content: string
  /** 创建时间 (UTC) */
  createdAtUtc: string
}

/** 会话评价响应 */
export interface ConversationEvaluationResponse {
  /** 会话ID */
  conversationId: string
  /** 客户账号 */
  customerAccount: string
  /** 服务代理账号 */
  serviceAgentAccount: string
  /** 评价时间 (UTC) */
  evaluatedAtUtc: string
  /** 评分 (1-5) */
  score: number
  /** 评价内容 */
  comment: string
}

/** 文件上传响应 */
export interface UploadFileResponse {
  /** 文件ID */
  fileId: string
  /** 会话ID */
  conversationId: string
  /** 原始文件名 */
  fileName: string
  /** 文件大小 (字节) */
  fileSize: number
  /** 文件MIME类型 */
  contentType: string
  /** 下载URL */
  downloadUrl: string
  /** 上传时间 (UTC) */
  uploadedAtUtc: string
}

/** 会话文件信息 */
export interface ConversationFileInfo {
  /** 文件ID */
  fileId: string
  /** 会话ID */
  conversationId: string
  /** 原始文件名 */
  originalFileName: string
  /** 存储文件名 */
  storedFileName: string
  /** 文件大小 (字节) */
  fileSize: number
  /** 文件MIME类型 */
  contentType: string
  /** 上传者账号 */
  uploaderAccount: string
  /** 上传时间 (UTC) */
  uploadedAtUtc: string
}

// ==================== SignalR Hub 事件类型 ====================

/** SignalR 客户端 -> 服务器 方法 */
export interface ChatHubClientMethods {
  /** 注册用户账号 */
  register: (account: string) => Promise<void>
  /** 加入会话组 */
  joinConversation: (conversationId: string) => Promise<void>
  /** 离开会话组 */
  leaveConversation: (conversationId: string) => Promise<void>
  /** 发送消息 (通过 Hub) */
  sendMessage: (conversationId: string, senderAccount: string, content: string) => Promise<void>
  /** 发送正在输入指示器 */
  sendTyping: (conversationId: string, senderAccount: string) => Promise<void>
  /** 停止输入指示器 */
  stopTyping: (conversationId: string, senderAccount: string) => Promise<void>
}

/** SignalR 服务器 -> 客户端 事件 */
export interface ChatHubServerEvents {
  /** 注册成功回调 */
  Registered: (data: { account: string; connectionId: string }) => void
  /** 加入会话成功回调 */
  JoinedConversation: (data: { conversationId: string }) => void
  /** 离开会话成功回调 */
  LeftConversation: (data: { conversationId: string }) => void
  /** 接收消息 */
  ReceiveMessage: (message: ConversationMessageResponse) => void
  /** 新会话创建通知 (广播给所有客服) */
  ConversationCreated: (conversation: CreateConversationResponse) => void
  /** 会话已分配通知 */
  ConversationAssigned: (conversation: CreateConversationResponse) => void
  /** 会话正在等待用户确认关闭 */
  ConversationClosingConfirmation: (conversation: CreateConversationResponse) => void
  /** 会话已关闭通知 */
  ConversationClosed: (conversation: CreateConversationResponse) => void
  /** 会话已重新打开 */
  ConversationReopened: (conversation: CreateConversationResponse) => void
  /** 会话已评价通知 */
  ConversationEvaluated: (evaluation: ConversationEvaluationResponse) => void
  /** 文件已上传通知 */
  FileUploaded: (fileInfo: UploadFileResponse) => void
  /** 用户正在输入 */
  UserTyping: (data: { conversationId: string; account: string }) => void
  /** 用户停止输入 */
  UserStopTyping: (data: { conversationId: string; account: string }) => void
  /** 错误通知 */
  Error: (data: { message: string }) => void
}

// ==================== API 端点常量 ====================

/** 客服聊天 API 端点 */
export const CustomerChatApi = {
  /** 创建会话 */
  createConversation: '/v3/Chat/conversations',
  /** 获取当前会话 */
  getCurrentConversation: '/v3/Chat/conversations/current',
  /** 获取会话队列 */
  getQueue: '/v3/Chat/conversations/queue',
  /** 分配会话 */
  assignConversation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/assign`,
  /** 关闭会话 */
  closeConversation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/close`,
  /** 确认关闭 */
  confirmClose: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/confirm-close`,
  /** 重新打开会话 */
  reopenConversation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/reopen`,
  /** 评价会话 */
  evaluateConversation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/evaluation`,
  /** 获取会话评价 */
  getEvaluation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/evaluation`,
  /** 跳过评价 */
  skipEvaluation: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/skip-evaluation`,
  /** 发送消息 */
  sendMessage: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/messages`,
  /** 获取消息列表 */
  getMessages: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/messages`,
  /** 上传文件 */
  uploadFile: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/files`,
  /** 下载文件 */
  downloadFile: (conversationId: string, fileId: string) => `/v3/Chat/conversations/${conversationId}/files/${fileId}`,
  /** 获取会话文件列表 */
  getConversationFiles: (conversationId: string) => `/v3/Chat/conversations/${conversationId}/files`,
} as const

/** SignalR Hub 连接地址 */
export const CHAT_HUB_URL = '/hubs/chat'

// ==================== 辅助类型 ====================

/** 会话状态中文映射 */
export const ConversationStatusLabels: Record<ConversationStatus, string> = {
  [ConversationStatus.Queued]: '排队中',
  [ConversationStatus.Active]: '进行中',
  [ConversationStatus.WaitingEvaluation]: '待评价',
  [ConversationStatus.Archived]: '已归档',
  [ConversationStatus.Expired]: '已过期',
  [ConversationStatus.ClosingConfirmation]: '待确认关闭',
}

/** 获取会话状态中文标签 */
export function getConversationStatusLabel(status: ConversationStatus): string {
  return ConversationStatusLabels[status] ?? status
}

/** 判断会话是否可发送消息 */
export function canSendMessage(status: ConversationStatus): boolean {
  return status === ConversationStatus.Active || status === ConversationStatus.Queued
}

/** 判断会话是否可评价 */
export function canEvaluate(status: ConversationStatus): boolean {
  return status === ConversationStatus.WaitingEvaluation
}

/** 判断会话是否已结束 */
export function isConversationEnded(status: ConversationStatus): boolean {
  return status === ConversationStatus.Archived || status === ConversationStatus.Expired
}

// ==================== 文件相关辅助函数 ====================

/**
 * 格式化文件大小
 * @param bytes 字节数
 * @returns 格式化后的文件大小字符串
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B'
  
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

/**
 * 根据文件扩展名获取文件图标类型
 * @param fileName 文件名
 * @returns 文件图标类型
 */
export function getFileIconType(fileName: string): 'image' | 'document' | 'archive' | 'media' | 'other' {
  const extension = fileName.split('.').pop()?.toLowerCase() || ''
  
  const imageExtensions = ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg']
  const documentExtensions = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv']
  const archiveExtensions = ['zip', 'rar', '7z', 'tar', 'gz']
  const mediaExtensions = ['mp3', 'wav', 'mp4', 'avi', 'mov', 'wmv']
  
  if (imageExtensions.includes(extension)) return 'image'
  if (documentExtensions.includes(extension)) return 'document'
  if (archiveExtensions.includes(extension)) return 'archive'
  if (mediaExtensions.includes(extension)) return 'media'
  return 'other'
}
