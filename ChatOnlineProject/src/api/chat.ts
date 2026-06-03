import type {
  AssignConversationRequest,
  CloseConversationRequest,
  ConversationEvaluationResponse,
  ConversationFileInfo,
  ConversationMessageResponse,
  CreateConversationRequest,
  CreateConversationResponse,
  EvaluateConversationRequest,
  QueuePositionResponse,
  UploadFileResponse,
} from '../types/customer-chat-types'
import { authFetch } from './auth'
import { CHAT_API_BASE_URL } from './chat-config'

const apiBaseUrl = CHAT_API_BASE_URL

export async function createConversation(
  payload: CreateConversationRequest,
): Promise<CreateConversationResponse> {
  const response = await authFetch(`${apiBaseUrl}/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new Error(`CreateConversation failed: ${response.status}`)
  }

  return response.json()
}

export async function getCurrentConversation(
  customerAccount: string,
): Promise<CreateConversationResponse | null> {
  const response = await authFetch(
    `${apiBaseUrl}/conversations/current?customerAccount=${encodeURIComponent(customerAccount)}`,
    { method: 'GET' },
  )

  if (response.status === 404) return null
  if (!response.ok) {
    throw new Error(`GetCurrentConversation failed: ${response.status}`)
  }

  return response.json()
}

export async function getQueue(
  serviceAgentAccount?: string,
  all?: boolean,
): Promise<CreateConversationResponse[]> {
  const params = new URLSearchParams()
  if (serviceAgentAccount) params.set('serviceAgentAccount', serviceAgentAccount)
  if (all) params.set('all', 'true')
  const qs = params.toString()
  const suffix = qs ? `?${qs}` : ''
  const response = await authFetch(`${apiBaseUrl}/conversations/queue${suffix}`, {
    method: 'GET',
  })

  if (!response.ok) {
    throw new Error(`GetQueue failed: ${response.status}`)
  }

  return response.json()
}

export async function assignConversation(
  conversationId: string,
  serviceAgentAccount: string,
): Promise<CreateConversationResponse> {
  const payload: AssignConversationRequest = { serviceAgentAccount }
  const response = await authFetch(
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

export async function closeConversation(
  conversationId: string,
  operatorAccount: string,
): Promise<CreateConversationResponse> {
  const payload: CloseConversationRequest = { operatorAccount }
  const response = await authFetch(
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

export async function evaluateConversation(
  conversationId: string,
  payload: EvaluateConversationRequest,
): Promise<ConversationEvaluationResponse> {
  const response = await authFetch(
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

export async function skipEvaluation(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await authFetch(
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

export async function confirmClose(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await authFetch(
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

export async function reopenConversation(
  conversationId: string,
  customerAccount: string,
): Promise<CreateConversationResponse> {
  const response = await authFetch(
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

export async function getQueuePosition(
  conversationId: string,
): Promise<QueuePositionResponse> {
  const response = await authFetch(
    `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/queue-position`,
    { method: 'GET' },
  )

  if (!response.ok) {
    throw new Error(`GetQueuePosition failed: ${response.status}`)
  }

  return response.json()
}

export async function sendMessage(
  conversationId: string,
  senderAccount: string,
  content: string,
): Promise<boolean> {
  const response = await authFetch(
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

export async function getMessages(
  conversationId: string,
): Promise<ConversationMessageResponse[]> {
  const response = await authFetch(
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

export async function getConversationFiles(
  conversationId: string,
): Promise<ConversationFileInfo[]> {
  const response = await authFetch(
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

export function getFileDownloadUrl(
  conversationId: string,
  fileId: string,
): string {
  return `${apiBaseUrl}/conversations/${encodeURIComponent(conversationId)}/files/${encodeURIComponent(fileId)}`
}

export async function downloadFile(
  conversationId: string,
  fileId: string,
): Promise<void> {
  const response = await authFetch(getFileDownloadUrl(conversationId, fileId), {
    method: 'GET',
  })

  if (!response.ok) {
    throw new Error(`DownloadFile failed: ${response.status}`)
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  window.open(objectUrl, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
}

export async function uploadFile(
  conversationId: string,
  file: File,
  uploaderAccount: string,
): Promise<UploadFileResponse> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('uploaderAccount', uploaderAccount)

  const response = await authFetch(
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
