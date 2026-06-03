// 客服工作台界面
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import ChatWindow, { type ChatMessage } from './ChatWindow.vue'
import { setChatAuthContext } from '../api/auth'
import {
  getQueue,
  assignConversation,
  closeConversation,
  getMessages,
  sendMessage,
} from '../api/chat'
import { useSignalR } from '../composables/useSignalR'
import type {
  ConversationMessageResponse,
  CreateConversationResponse,
} from '../types/customer-chat-types'

type SessionStatus = 'waiting' | 'assigned' | 'closed'

interface ChatSession {
  conversationId: string
  customerName: string
  status: SessionStatus
  unreadCount: number
  lastMessage: string
  updatedAt: string
  messages: ChatMessage[]
}

const agentAccount = 'admin' // 模拟客服账号，实际应从登录态获取

const sessions = ref<ChatSession[]>([])
const selectedConversationId = ref('')
const isLoading = ref(true)
const customerTyping = ref<Record<string, boolean>>({})
let refreshTimer: ReturnType<typeof setInterval> | null = null

const {
  connectionState,
  connect,
  joinConversation,
  sendTyping,
  stopTyping,
  onReceiveMessage,
  onConversationCreated,
  onConversationClosed,
  onConversationReopened,
  onConversationEvaluated,
  onFileUploaded,
  onUserTyping,
  onUserStopTyping,
  onError,
} = useSignalR()

function formatTime(date: Date) {
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function mapToChatMessages(messages: ConversationMessageResponse[]): ChatMessage[] {
  return messages.map((msg, index) => ({
    id: Date.parse(msg.createdAtUtc ?? '') + index || Date.now() + index,
    text: msg.content ?? '',
    role: msg.senderAccount === agentAccount ? 'agent' : 'customer',
    time: msg.createdAtUtc
      ? new Date(msg.createdAtUtc).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : formatTime(new Date()),
  }))
}

/** 将后端 ConversationStatus 数字映射为前端 SessionStatus */
function mapStatus(conv: CreateConversationResponse): SessionStatus {
  // 兼容多种状态格式：字符串枚举 / 数字枚举 / 数字字符串
  const raw = conv.status as unknown

  if (typeof raw === 'number') {
    if (raw === 0) return 'waiting'
    if (raw === 3 || raw === 4) return 'closed'
    return 'assigned'
  }

  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase()
    if (s === 'queued' || s === '0') return 'waiting'
    if (s === 'archived' || s === 'expired' || s === '3' || s === '4') return 'closed'
    if (s === 'active' || s === 'waitingevaluation' || s === 'closingconfirmation' || s === '1' || s === '2' || s === '5') return 'assigned'
  }

  // 状态缺失或未知时，默认按待分配处理，避免误显示为处理中
  return 'waiting'
}

function statusLabel(status: SessionStatus) {
  if (status === 'waiting') return '待接入'
  if (status === 'assigned') return '处理中'
  return '已结束'
}

// ========== 计算属性 ==========

const waitingSessions = computed(() => sessions.value.filter((s) => s.status === 'waiting'))
const activeSessions = computed(() => sessions.value.filter((s) => s.status === 'assigned'))
const closedSessions = computed(() => sessions.value.filter((s) => s.status === 'closed'))

const selectedSession = computed(() =>
  sessions.value.find((s) => s.conversationId === selectedConversationId.value) ?? null,
)

const totalUnread = computed(() => sessions.value.reduce((sum, s) => sum + s.unreadCount, 0))

// ========== 会话操作 ==========

async function loadSessionHistory(conversationId: string) {
  const target = sessions.value.find((s) => s.conversationId === conversationId)
  if (!target) return
  if (target.messages.length > 0) return

  try {
    const historyMessages = await getMessages(conversationId)
    target.messages = mapToChatMessages(historyMessages)

    const lastMessage = target.messages[target.messages.length - 1]
    if (lastMessage) {
      target.lastMessage = lastMessage.text
      target.updatedAt = lastMessage.time
    }
  } catch (error) {
    console.error('加载会话历史失败:', error)
  }
}

function selectSession(conversationId: string) {
  selectedConversationId.value = conversationId
  const target = sessions.value.find((s) => s.conversationId === conversationId)
  if (target) {
    target.unreadCount = 0
  }

  // 选择会话时按需拉取历史，避免初次打开聊天窗口为空。
  void loadSessionHistory(conversationId)
}

async function acceptSession(conversationId: string) {
  const target = sessions.value.find((s) => s.conversationId === conversationId)
  if (!target) return

  try {
    await assignConversation(conversationId, agentAccount)

    target.status = 'assigned'
    target.lastMessage = '客服已接入'
    target.updatedAt = formatTime(new Date())
    selectedConversationId.value = conversationId

    await joinConversation(conversationId)

    const historyMessages = await getMessages(conversationId)
    target.messages = mapToChatMessages(historyMessages)
  } catch (error) {
    console.error('接入会话失败:', error)
  }
}

async function handleSend(text: string) {
  if (!selectedSession.value) return
  const conversationId = selectedSession.value.conversationId

  try {
    await sendMessage(conversationId, agentAccount, text)
  } catch (error) {
    console.error('发送消息失败:', error)
  }
}

async function handleCloseSession(conversationId: string) {
  try {
    await closeConversation(conversationId, agentAccount)

    const target = sessions.value.find((s) => s.conversationId === conversationId)
    if (target) {
      target.status = 'closed'
      target.lastMessage = '会话已结束'
      target.updatedAt = formatTime(new Date())
    }

    // 不要离开 SignalR 会话组，因为用户可能选择"继续咨询"重新打开会话
    // 会话组会在会话真正归档（Archived/Expired）后由后端清理
  } catch (error) {
    console.error('关闭会话失败:', error)
  }
}

let typingTimer: ReturnType<typeof setTimeout> | null = null

function handleTyping() {
  if (!selectedSession.value) return
  sendTyping(selectedSession.value.conversationId, agentAccount)

  if (typingTimer) clearTimeout(typingTimer)
  typingTimer = setTimeout(() => {
    if (selectedSession.value) {
      stopTyping(selectedSession.value.conversationId, agentAccount)
    }
  }, 3000)
}

// ========== 数据加载（合并式，不覆盖已有会话） ==========

async function loadQueue() {
  try {
    const queue = await getQueue(undefined, true)

    // 合并：只添加不存在的新会话，不覆盖已有的
    for (const conv of queue) {
      const id = conv.conversationId ?? ''
      if (!id) continue

      const existing = sessions.value.find(s => s.conversationId === id)
      if (existing) {
        // 已存在，跳过（保留已加载的消息和状态）
        continue
      }

      // 新会话，添加到列表
      sessions.value.push({
        conversationId: id,
        customerName: conv.customerAccount ?? '未知用户',
        status: mapStatus(conv),
        unreadCount: 1,
        lastMessage: '等待接入...',
        updatedAt: conv.createdAtUtc
          ? new Date(conv.createdAtUtc).toLocaleTimeString('zh-CN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })
          : formatTime(new Date()),
        messages: [],
      })

      // 加入 SignalR 会话组，以便接收实时消息（包括文件上传通知）
      try {
        await joinConversation(id)
      } catch (err) {
        console.error(`加入会话组失败 ${id}:`, err)
      }
    }

    // 默认选中第一个
    if (sessions.value.length > 0 && !selectedConversationId.value) {
      const firstConversationId = sessions.value[0].conversationId
      selectedConversationId.value = firstConversationId
      await loadSessionHistory(firstConversationId)
    }
  } catch (error) {
    console.error('加载会话队列失败:', error)
  }
}

// ========== 手动刷新按钮 ==========

async function handleRefresh() {
  await loadQueue()
}

// ========== 生命周期 ==========

onMounted(async () => {
  setChatAuthContext(agentAccount, 'agent')
  // 1. 先加载队列（REST，不依赖 SignalR）
  await loadQueue()
  isLoading.value = false

  // 2. 连接 SignalR
  try {
    await connect(agentAccount, 'agent')
    console.log('[AgentConsole] SignalR 已连接，账号:', agentAccount)
  } catch (error) {
    console.error('[AgentConsole] SignalR 连接失败:', error)
  }

  // 3. 注册实时事件
  onReceiveMessage((msg) => {
    console.log('[AgentConsole] 收到消息:', msg)
    const conversationId = msg.conversationId ?? ''
    const target = sessions.value.find((s) => s.conversationId === conversationId)
    if (!target) return

    const chatMsg: ChatMessage = {
      id: Date.parse(msg.createdAtUtc ?? '') || Date.now(),
      text: msg.content ?? '',
      role: msg.senderAccount === agentAccount ? 'agent' : 'customer',
      time: msg.createdAtUtc
        ? new Date(msg.createdAtUtc).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
        : formatTime(new Date()),
    }

    if (target.messages.some(m => m.id === chatMsg.id)) return

    target.messages.push(chatMsg)
    target.lastMessage = chatMsg.text
    target.updatedAt = chatMsg.time

    if (selectedConversationId.value !== conversationId) {
      target.unreadCount++
    }
  })

  onConversationCreated((conv) => {
    console.log('[AgentConsole] 新会话创建:', conv)
    const id = conv.conversationId ?? ''
    if (!id) return
    if (sessions.value.some(s => s.conversationId === id)) return

    const mappedStatus = mapStatus(conv)
    sessions.value.push({
      conversationId: id,
      customerName: conv.customerAccount ?? '未知用户',
      status: mappedStatus,
      unreadCount: 1,
      lastMessage: mappedStatus === 'waiting' ? '等待接入...' : '进行中',
      updatedAt: formatTime(new Date()),
      messages: [],
    })

    // 加入 SignalR 会话组，以便接收实时消息（包括文件上传通知）
    joinConversation(id).catch(err => {
      console.error(`加入会话组失败 ${id}:`, err)
    })
  })

  onConversationClosed((conv) => {
    const target = sessions.value.find(s => s.conversationId === conv.conversationId)
    if (target) {
      target.status = 'closed'
      target.lastMessage = '会话已结束'
      target.updatedAt = formatTime(new Date())
    }
  })

  onConversationReopened((conv) => {
    // 用户选择继续咨询，会话重新激活
    const target = sessions.value.find(s => s.conversationId === conv.conversationId)
    if (target) {
      target.status = 'assigned'
      target.lastMessage = '用户选择继续咨询'
      target.updatedAt = formatTime(new Date())
    }
  })

  onConversationEvaluated((evalData) => {
    // 用户完成评价，会话归档
    const target = sessions.value.find(s => s.conversationId === evalData.conversationId)
    if (target) {
      target.status = 'closed'
      target.lastMessage = `用户评价: ${evalData.score}分`
      target.updatedAt = formatTime(new Date())
    }
  })

  onFileUploaded((fileInfo) => {
    // 用户上传了文件
    console.log('[AgentConsole] 收到文件上传通知:', fileInfo)
    const conversationId = fileInfo.conversationId ?? ''
    const target = sessions.value.find((s) => s.conversationId === conversationId)
    if (!target) return

    const chatMsg: ChatMessage = {
      id: Date.now(),
      text: `发送了文件: ${fileInfo.fileName}`,
      role: 'customer',
      time: formatTime(new Date()),
      file: {
        fileId: fileInfo.fileId,
        fileName: fileInfo.fileName,
        fileSize: fileInfo.fileSize,
        downloadUrl: fileInfo.downloadUrl,
      },
    }

    target.messages.push(chatMsg)
    target.lastMessage = chatMsg.text
    target.updatedAt = chatMsg.time

    if (selectedConversationId.value !== conversationId) {
      target.unreadCount++
    }
  })

  onUserTyping((data) => {
    customerTyping.value[data.conversationId] = true
  })

  onUserStopTyping((data) => {
    customerTyping.value[data.conversationId] = false
  })

  onError((err) => {
    console.error('[AgentConsole] 服务端错误:', err.message)
  })

  // 4. 定时刷新队列（每 10 秒），兜底防止漏事件
  refreshTimer = setInterval(() => {
    loadQueue()
  }, 10000)
})

onUnmounted(() => {
  if (refreshTimer) clearInterval(refreshTimer)
})
</script>

<template>
  <section class="agent-console">
    <aside class="queue-panel">
      <div class="panel-header">
        <div>
          <h1>会话队列</h1>
          <p class="subtitle">
            当前登录：{{ agentAccount }}
            <span v-if="connectionState !== 'connected'" class="conn-status">
              · {{ connectionState === 'connecting' || connectionState === 'reconnecting' ? '连接中...' : '未连接' }}
            </span>
            <span v-else class="conn-ok">· 已连接</span>
          </p>
        </div>
        <div class="header-right">
          <button class="refresh-btn" @click="handleRefresh" title="刷新队列">↻ 刷新</button>
          <span class="badge">未读 {{ totalUnread }}</span>
        </div>
      </div>

      <div v-if="isLoading" class="loading">加载中...</div>

      <template v-else>
        <div class="queue-group">
          <h2>待分配 ({{ waitingSessions.length }})</h2>
          <button
            v-for="session in waitingSessions"
            :key="session.conversationId"
            class="queue-item"
            :class="{ active: selectedConversationId === session.conversationId }"
            @click="selectSession(session.conversationId)"
          >
            <div class="queue-item-top">
              <strong>{{ session.customerName }}</strong>
              <span class="chip chip-waiting">待接入</span>
            </div>
            <p class="last-msg">{{ session.lastMessage }}</p>
            <div class="queue-item-meta">
              <span>{{ session.updatedAt }}</span>
              <span v-if="session.unreadCount" class="unread-badge">{{ session.unreadCount }}</span>
            </div>
          </button>
          <p v-if="waitingSessions.length === 0" class="empty-hint">暂无排队会话</p>
        </div>

        <div class="queue-group">
          <h2>处理中 ({{ activeSessions.length }})</h2>
          <button
            v-for="session in activeSessions"
            :key="session.conversationId"
            class="queue-item"
            :class="{ active: selectedConversationId === session.conversationId }"
            @click="selectSession(session.conversationId)"
          >
            <div class="queue-item-top">
              <strong>{{ session.customerName }}</strong>
              <span class="chip chip-active">处理中</span>
            </div>
            <p class="last-msg">{{ session.lastMessage }}</p>
            <div class="queue-item-meta">
              <span>{{ session.updatedAt }}</span>
              <span v-if="session.unreadCount" class="unread-badge">{{ session.unreadCount }}</span>
            </div>
          </button>
        </div>

        <div class="queue-group">
          <h2>已结束 ({{ closedSessions.length }})</h2>
          <button
            v-for="session in closedSessions"
            :key="session.conversationId"
            class="queue-item"
            :class="{ active: selectedConversationId === session.conversationId }"
            @click="selectSession(session.conversationId)"
          >
            <div class="queue-item-top">
              <strong>{{ session.customerName }}</strong>
              <span class="chip chip-closed">已结束</span>
            </div>
            <p class="last-msg">{{ session.lastMessage }}</p>
            <div class="queue-item-meta">
              <span>{{ session.updatedAt }}</span>
            </div>
          </button>
        </div>
      </template>
    </aside>

    <main class="chat-panel" v-if="selectedSession">
      <header class="chat-panel-header">
        <div>
          <h2>{{ selectedSession.customerName }}</h2>
          <p class="session-id">
            会话 {{ selectedSession.conversationId.slice(0, 8) }}...
            <span v-if="customerTyping[selectedSession.conversationId]" class="typing-tag">正在输入...</span>
          </p>
        </div>

        <div class="panel-actions">
          <span class="chip" :class="`chip-${selectedSession.status}`">
            {{ statusLabel(selectedSession.status) }}
          </span>
          <button
            v-if="selectedSession.status === 'waiting'"
            type="button"
            class="action-btn primary"
            @click="acceptSession(selectedSession.conversationId)"
          >
            接入会话
          </button>
          <button
            v-if="selectedSession.status === 'assigned'"
            type="button"
            class="action-btn danger"
            @click="handleCloseSession(selectedSession.conversationId)"
          >
            结束会话
          </button>
        </div>
      </header>

      <ChatWindow
        :messages="selectedSession.messages"
        current-role="agent"
        placeholder="输入回复内容..."
        :disabled="selectedSession.status !== 'assigned'"
        :conversation-id="selectedSession.conversationId"
        @send="handleSend"
        @input="handleTyping"
      />
    </main>

    <main class="chat-panel empty-state" v-else>
      <p>请从左侧选择一个会话</p>
    </main>
  </section>
</template>

<style scoped>
.agent-console {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 360px 1fr;
  background: linear-gradient(180deg, #fffaf3 0%, #f9f4eb 100%);
}

.queue-panel {
  padding: 20px;
  border-right: 1px solid #e8d9c0;
  background: #fff;
  overflow: auto;
}

.panel-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
}

.panel-header h1 {
  margin: 0 0 6px;
  font-size: 22px;
  line-height: 1.2;
  color: #3f2f18;
}

.subtitle {
  margin: 0;
  font-size: 13px;
  color: #8d7651;
}

.conn-status {
  color: #c0392b;
  font-weight: 500;
}

.conn-ok {
  color: #23724c;
  font-weight: 500;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.refresh-btn {
  padding: 4px 10px;
  border: 1px solid #e8d9c0;
  border-radius: 8px;
  background: #fffdf8;
  color: #6f5839;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}

.refresh-btn:hover {
  background: #fff;
  border-color: #d9b07c;
}

.badge {
  display: inline-flex;
  align-items: center;
  min-height: 26px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  background: #ffb347;
  color: #2f220f;
}

.queue-group {
  margin-bottom: 24px;
}

.queue-group h2 {
  margin: 0 0 10px;
  font-size: 13px;
  color: #8e6840;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.queue-item {
  width: 100%;
  text-align: left;
  padding: 12px;
  margin-bottom: 8px;
  border: 1px solid #e8d9c0;
  border-radius: 12px;
  background: #fffdf8;
  color: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
}

.queue-item:hover,
.queue-item.active {
  transform: translateY(-1px);
  border-color: #d9b07c;
  box-shadow: 0 8px 20px rgba(115, 76, 31, 0.08);
  background: #fff;
}

.queue-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.queue-item-top strong {
  font-size: 14px;
  color: #3f2f18;
}

.last-msg {
  margin: 0 0 8px;
  color: #6f5839;
  font-size: 13px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-item-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: #9b8669;
}

.unread-badge {
  padding: 2px 6px;
  border-radius: 999px;
  background: #ffb347;
  color: #2f220f;
  font-weight: 700;
}

.chip {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.chip-waiting {
  background: #fff7e9;
  color: #b67a2a;
}

.chip-active {
  background: #ecfff2;
  color: #23724c;
}

.chip-closed {
  background: #f4f4f4;
  color: #7d7d7d;
}

.chat-panel {
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-height: 100vh;
  padding: 20px;
  gap: 16px;
}

.chat-panel.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9b8669;
  font-size: 16px;
}

.chat-panel-header {
  padding: 16px 20px;
  border: 1px solid #e8d9c0;
  border-radius: 16px;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.chat-panel-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
  color: #3f2f18;
}

.session-id {
  margin: 0;
  font-size: 13px;
  color: #8d7651;
}

.typing-tag {
  color: #23724c;
  font-style: italic;
  margin-left: 8px;
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.action-btn {
  padding: 10px 16px;
  border: none;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.action-btn.primary {
  background: linear-gradient(180deg, #ffd089 0%, #ffb347 100%);
  color: #2f220f;
}

.action-btn.danger {
  background: #fff;
  border: 1px solid #e8d9c0;
  color: #b04a3f;
}

.action-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.1);
}

.loading {
  color: #9b8669;
  font-size: 14px;
  padding: 20px 0;
}

.empty-hint {
  color: #b5a08a;
  font-size: 13px;
  margin: 8px 0;
}

@media (max-width: 1024px) {
  .agent-console {
    grid-template-columns: 300px 1fr;
  }
}

@media (max-width: 768px) {
  .agent-console {
    grid-template-columns: 1fr;
  }

  .queue-panel {
    border-right: none;
    border-bottom: 1px solid #e8d9c0;
  }

  .chat-panel {
    min-height: auto;
  }
}
</style>
