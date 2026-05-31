// 聊天相关 REST API 接口
import type {
  CreateConversationRequest,
  CreateConversationResponse,
  ConversationMessageResponse,
  ConversationEvaluationResponse,
  AssignConversationRequest,
  CloseConversationRequest,
  EvaluateConversationRequest,
  QueuePositionResponse,
  ConversationFileInfo,
  UploadFileResponse,
} from '../types/customer-chat-types'

const apiBaseUrl = 'https://localhost:44356/v3/Chat'
//const apiBaseUrl = 'http://localhost:5119/api/Chat'

// ========== 会话管理 ==========

/** 创建会话（用户首次发消息时调用） */
export async function createConversation(
  payload: CreateConversationRequest,
): Promise<CreateConversationResponse> {
  const response = await fetch(`${apiBaseUrl}/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new Error(`CreateConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 获取用户当前会话（排队中/活跃/待评价），无则返回 null */
export async function getCurrentConversation(
  customerAccount: string,
): Promise<CreateConversationResponse | null> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/current?customerAccount=${encodeURIComponent(customerAccount)}`,
    { method: 'GET' },
  )

  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`GetCurrentConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 获取会话列表（客服端用）。all=true 返回所有活跃会话，否则只返回排队中的 */
export async function getQueue(
  serviceAgentAccount?: string,
  all?: boolean,
): Promise<CreateConversationResponse[]> {
  const params = new URLSearchParams()
  if (serviceAgentAccount) params.set('serviceAgentAccount', serviceAgentAccount)
  if (all) params.set('all', 'true')
  const qs = params.toString()
  const suffix = qs ? `?${qs}` : ''
  const response = await fetch(`${apiBaseUrl}/conversations/queue${suffix}`, {
    method: 'GET',
  })

  if (!response.ok) {
    throw new Error(`GetQueue failed: ${response.status}`)
  }

  return response.json()
}

/** 分配会话给客服 */
export async function assignConversation(
  conversationId: string,
  serviceAgentAccount: string,
): Promise<CreateConversationResponse> {
  const payload: AssignConversationRequest = { serviceAgentAccount }
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/assign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new Error(`AssignConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 关闭会话 */
export async function closeConversation(
  conversationId: string,
  operatorAccount: string,
): Promise<CreateConversationResponse> {
  const payload: CloseConversationRequest = { operatorAccount }
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/close`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new Error(`CloseConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 评价会话 */
export async function evaluateConversation(
  conversationId: string,
  payload: EvaluateConversationRequest,
): Promise<ConversationEvaluationResponse> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/evaluation`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new Error(`EvaluateConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 跳过评价（用户不评价直接归档） */
export async function skipEvaluation(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/skip-evaluation`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operatorAccount: customerAccount }),
    },
  )

  if (!response.ok) {
    throw new Error(`SkipEvaluation failed: ${response.status}`)
  }

  return response.json()
}

/** 确认问题已解决（用户点击"问题已解决"，进入评价流程） */
export async function confirmClose(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/confirm-close`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operatorAccount: customerAccount }),
    },
  )

  if (!response.ok) {
    throw new Error(`ConfirmClose failed: ${response.status}`)
  }

  return response.json()
}

/** 重新打开会话（用户点击"继续"，会话恢复为进行中） */
export async function reopenConversation(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/reopen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operatorAccount: customerAccount }),
    },
  )

  if (!response.ok) {
    throw new Error(`ReopenConversation failed: ${response.status}`)
  }

  return response.json()
}

/** 获取会话排队位置（前面有多少个排队会话），返回 -1 表示不在排队状态 */
export async function getQueuePosition(
  conversationId: string,
): Promise<QueuePositionResponse> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/queue-position`,
    { method: 'GET' },
  )

  if (!response.ok) {
    throw new Error(`GetQueuePosition failed: ${response.status}`)
  }

  return response.json()
}

// ========== 消息管理 ==========

/** 通过 REST 发送消息 */
export async function sendMessage(
  conversationId: string,
  senderAccount: string,
  content: string,
): Promise<boolean> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderAccount, content }),
    },
  )

  if (!response.ok) {
    throw new Error(`SendMessage failed: ${response.status}`)
  }

  return true
}

/** 获取会话的历史消息列表 */
export async function getMessages(
  conversationId: string,
): Promise<ConversationMessageResponse[]> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    },
  )

  if (!response.ok) {
    throw new Error(`GetMessages failed: ${response.status}`)
  }

  return response.json()
}

// ========== 文件管理 ==========


/**
 * 获取会话的文件列表
 * @param conversationId 会话ID
 * @returns 文件信息列表
 */
export async function getConversationFiles(
  conversationId: string,
): Promise<ConversationFileInfo[]> {
  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/files`,
    {
      method: 'GET',
    },
  )

  if (!response.ok) {
    throw new Error(`GetConversationFiles failed: ${response.status}`)
  }

  return response.json()
}

/**
 * 获取文件下载URL（客服端点击文件时调用）
 * @param conversationId 会话ID
 * @param fileId 文件ID
 * @returns 下载URL
 */
export function getFileDownloadUrl(
  conversationId: string,
  fileId: string,
): string {
  return `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/files/${encodeURIComponent(fileId)}`
}

/**
 * 下载文件（在新窗口中打开下载链接）
 * @param conversationId 会话ID
 * @param fileId 文件ID
 * @param fileName 可选的文件名（用于显示）
 */
export function downloadFile(
  conversationId: string,
  fileId: string,
  //fileName?: string,
): void {
  const url = getFileDownloadUrl(conversationId, fileId)
  window.open(url, '_blank')
}

/**
 * 上传文件到会话
 * @param conversationId 会话ID
 * @param file 要上传的文件
 * @param uploaderAccount 上传者账号
 * @returns 上传结果
 */
export async function uploadFile(
  conversationId: string,
  file: File,
  uploaderAccount: string,
): Promise<UploadFileResponse> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('uploaderAccount', uploaderAccount)

  const response = await fetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/files`,
    {
      method: 'POST',
      body: formData,
    },
  )

  if (!response.ok) {
    throw new Error(`UploadFile failed: ${response.status}`)
  }

  return response.json()
}
