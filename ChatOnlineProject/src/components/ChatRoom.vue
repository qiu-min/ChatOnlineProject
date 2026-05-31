// 用户聊天界面
<script setup lang="ts">
import { onMounted, ref, } from 'vue'
import ChatWindow, { type ChatMessage } from './ChatWindow.vue'
import { createConversation, getCurrentConversation, getMessages, evaluateConversation, skipEvaluation, confirmClose, reopenConversation, getQueuePosition, uploadFile } from '../api/chat'
import { useSignalR } from '../composables/useSignalR'

declare global {
  interface Window {
    chrome?: {
      webview?: {
        addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
        removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void
        postMessage: (message: unknown) => void
      }
    }
  }
}


const customerAccount = ref('123') // 由 WebView2 宿主通过 postMessage 设置
const hasCurrentConversation = ref(false)
const currentConversationId = ref('')
const isConnecting = ref(true)
const otherTyping = ref(false)
let typingTimer: ReturnType<typeof setTimeout> | null = null

const messages = ref<ChatMessage[]>([])

// 评价相关状态
const isWaitingEvaluation = ref(false)
const isClosingConfirmation = ref(false)
const isQueued = ref(false)
const queuePosition = ref(-1)
const isEvaluating = ref(false)
const evalScore = ref(0)
const evalHoverScore = ref(0)
const evalComment = ref('')
const isSubmittingEval = ref(false)
const evalResult = ref<'submitted' | 'skipped' | null>(null)

const {
  connectionState,
  connect,
  joinConversation,
  sendMessage,
  sendTyping,
  stopTyping,
  onReceiveMessage,
  onConversationAssigned,
  onConversationClosed,
  onConversationClosingConfirmation,
  onConversationReopened,
  onUserTyping,
  onUserStopTyping,
  onError,
} = useSignalR()

function nowTime() {
  const d = new Date()
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function mapConversationMessagesToChatMessages(
  conversationMessages: Awaited<ReturnType<typeof getMessages>>,
): ChatMessage[] {
  return conversationMessages.map((message, index) => ({
    id: Date.parse(message.createdAtUtc ?? '') + index || Date.now() + index,
    text: message.content ?? '',
    role: message.senderAccount === customerAccount.value ? 'user' : 'agent',
    time: message.createdAtUtc
      ? new Date(message.createdAtUtc).toLocaleTimeString('zh-CN', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : nowTime(),
  }))
}

// ========== 排队位置 ==========

async function fetchQueuePosition() {
  if (!currentConversationId.value) return
  try {
    const data = await getQueuePosition(currentConversationId.value)
    queuePosition.value = data.positionAhead
    if (data.positionAhead === -1) {
      isQueued.value = false
    }
  } catch (error) {
    console.error('获取排队位置失败:', error)
  }
}

async function handleSend(text: string) {
  // 待确认关闭或待评价状态下不允许发送消息
  if (isWaitingEvaluation.value || isClosingConfirmation.value || !customerAccount.value) return

  if (hasCurrentConversation.value) {
    // 已有会话，通过 REST 发送（后端会自动 SignalR 广播）
    if (!currentConversationId.value) {
      console.error('当前会话 ID 不存在')
      return
    }
    await sendMessage(currentConversationId.value, customerAccount.value, text)
    // 不手动 push，等待 SignalR ReceiveMessage 事件
  } else {
    // 首次发消息，创建会话
    const conversation = await createConversation({
      customerAccount: customerAccount.value,
      initialMessage: text,
    })

    const conversationId = conversation.conversationId
    if (!conversationId) return

    currentConversationId.value = conversationId
    hasCurrentConversation.value = true
    
    // 检测排队状态，拉取排队位置
    const rawStatus = conversation.status as unknown
    if (rawStatus === 'Queued' || rawStatus === '0' || rawStatus === 0) {
      isQueued.value = true
      fetchQueuePosition()
    }

    // 加入 SignalR 会话组，开始接收实时消息
    await joinConversation(conversationId)
    
    // 加载会话消息（包含初始消息）
    const conversationMessages = await getMessages(conversationId)
    messages.value = mapConversationMessagesToChatMessages(conversationMessages)
  }
}

function handleTyping() {
  if (!currentConversationId.value || !customerAccount.value) return
  sendTyping(currentConversationId.value, customerAccount.value)

  // 3 秒后自动停止输入
  if (typingTimer) clearTimeout(typingTimer)
  typingTimer = setTimeout(() => {
    stopTyping(currentConversationId.value, customerAccount.value)
  }, 3000)
}

async function loadCurrentConversation() {
  try {
    const conversation = await getCurrentConversation(customerAccount.value)
    if (!conversation?.conversationId) {
      hasCurrentConversation.value = false
      return
    }

    currentConversationId.value = conversation.conversationId
    hasCurrentConversation.value = true

    // 检测会话状态（后端序列化枚举为数字，也可能序列化为字符串）
    const status = conversation.status as unknown
    if (status === 'Queued' || status === '0' || status === 0) {
      isQueued.value = true
    }
    if (status === 'WaitingEvaluation' || status === '2' || status === 2) {
      isWaitingEvaluation.value = true
    }
    // 检测是否处于待确认关闭状态
    if (status === 'ClosingConfirmation' || status === '5' || status === 5) {
      isClosingConfirmation.value = true
    }

    // 加载历史消息
    const conversationMessages = await getMessages(conversation.conversationId)
    messages.value = mapConversationMessagesToChatMessages(conversationMessages)

    // 加入 SignalR 会话组
    await joinConversation(conversation.conversationId)

    // 如果处于排队状态，拉取排队位置
    if (isQueued.value) {
      fetchQueuePosition()
    }
  } catch (error) {
    console.error('获取当前会话失败:', error)
  }
}

/** 由 WebView2 宿主调用，设置客户账号并启动会话 */
function setCustomerAccountFromWebView(account: string) {
  if (!account || account === customerAccount.value) return
  customerAccount.value = account
  bootstrapConversation()
}

/** 点击上传文件按钮：现在直接由 ChatWindow 组件的 file-input 触发 */
async function handleFileUpload(file: File) {
  if (!currentConversationId.value || !customerAccount.value) {
    console.error('无法上传文件：会话未建立')
    return
  }

  try {
    const result = await uploadFile(currentConversationId.value, file, customerAccount.value)
    
    // 上传成功，添加文件消息到本地列表
    messages.value.push({
      id: Date.now(),
      text: `发送了文件: ${result.fileName}`,
      role: 'user',
      time: nowTime(),
      file: {
        fileId: result.fileId,
        fileName: result.fileName,
        fileSize: result.fileSize,
        downloadUrl: result.downloadUrl,
      },
    })
  } catch (error) {
    console.error('文件上传失败:', error)
    messages.value.push({
      id: Date.now(),
      text: '文件上传失败，请重试',
      role: 'agent',
      time: nowTime(),
    })
  }
}

// 暴露给 WebView2 宿主的 postMessage 监听
function handleWebViewMessage(event: MessageEvent) {
  const data = event.data
  if (!data || typeof data !== 'object') return

  if (data.action === 'setCustomerAccount' && data.customerAccount) {
    console.log('[WebView2] 收到客户账号:', data.customerAccount)
    setCustomerAccountFromWebView(data.customerAccount)
  }
}

onMounted(async () => {
  // 注册 WebView2 消息监听（如果运行在 WebView2 中）
  if (window.chrome?.webview) {
    window.chrome.webview.addEventListener('message', handleWebViewMessage)
  }

  // 非 WebView2 环境（浏览器直接访问），直接用默认账号启动
  if (!window.chrome?.webview) {
    await bootstrapConversation()
  }
})

/** 初始化会话（连接 SignalR + 注册事件 + 加载当前会话） */
async function bootstrapConversation() {
  if (!customerAccount.value) return
  try {
    // 1. 先连接 SignalR（确保 sharedConnection 已创建）
    await connect(customerAccount.value)
  } catch (error) {
    console.error('SignalR 连接失败:', error)
  }

  isConnecting.value = false

  // 2. 连接成功后注册实时事件（此时 sharedConnection 已存在，handler 不会丢失）
  registerSignalREvents()

  // 3. 加载当前会话
  await loadCurrentConversation()
}

/** 注册所有 SignalR 事件监听（必须在 connect() 之后调用） */
function registerSignalREvents() {
  onReceiveMessage((msg) => {
    // 收到实时消息（包括自己发送的回显）
    const exists = messages.value.some(m => m.id === Date.parse(msg.createdAtUtc ?? ''))
    if (exists) return // 去重

    messages.value.push({
      id: Date.parse(msg.createdAtUtc ?? '') || Date.now(),
      text: msg.content ?? '',
      role: msg.senderAccount === customerAccount.value ? 'user' : 'agent',
      time: msg.createdAtUtc
        ? new Date(msg.createdAtUtc).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })
        : nowTime(),
    })
  })

  onConversationAssigned((data) => {
    if (data.conversationId === currentConversationId.value) {
      // 自己的会话被客服接入 → 清除排队状态
      isQueued.value = false
      queuePosition.value = -1
    } else if (isQueued.value && queuePosition.value > 0) {
      // 其他会话被接入，当前排队位置前移一位
      queuePosition.value--
    }

    messages.value.push({
      id: Date.now(),
      text: `客服 ${data.serviceAgentAccount ?? ''} 已接入会话`,
      role: 'agent',
      time: nowTime(),
    })
  })

  onConversationClosingConfirmation(() => {
    // 客服发起结束会话 → 进入待确认关闭状态
    isClosingConfirmation.value = true
    messages.value.push({
      id: Date.now(),
      text: '客服已发起结束会话，请确认问题是否已解决',
      role: 'agent',
      time: nowTime(),
    })
  })

  onConversationClosed(() => {
    // ConfirmClose 触发：已在 handleConfirmClose 中处理，跳过
    if (isEvaluating.value) return

    // SkipEvaluation 触发：归档完成
    isWaitingEvaluation.value = false
    isClosingConfirmation.value = false
    isQueued.value = false
    hasCurrentConversation.value = false
    currentConversationId.value = ''
  })

  onConversationReopened(() => {
    // 用户选择继续 → 会话重新打开
    isClosingConfirmation.value = false
    messages.value.push({
      id: Date.now(),
      text: '会话已继续，您可以继续咨询',
      role: 'agent',
      time: nowTime(),
    })
  })

  onUserTyping(() => {
    otherTyping.value = true
  })

  onUserStopTyping(() => {
    otherTyping.value = false
  })

  onError((err) => {
    console.error('服务端错误:', err.message)
  })
}

// 排队位置采用事件驱动，无需 onUnmounted 清理

/** 确认问题已解决，进入评价流程 */
async function handleConfirmClose() {
  if (!currentConversationId.value || !customerAccount.value) return

  isEvaluating.value = true
  isSubmittingEval.value = true
  try {
    await confirmClose(currentConversationId.value, customerAccount.value)
    isClosingConfirmation.value = false
    isWaitingEvaluation.value = true
    messages.value.push({
      id: Date.now(),
      text: '感谢您的确认，请对本次服务进行评价',
      role: 'agent',
      time: nowTime(),
    })
  } catch (error) {
    console.error('确认关闭失败:', error)
    isEvaluating.value = false
  } finally {
    isSubmittingEval.value = false
  }
}

/** 继续咨询，重新打开会话 */
async function handleReopen() {
  if (!currentConversationId.value || !customerAccount.value) return

  isSubmittingEval.value = true
  try {
    await reopenConversation(currentConversationId.value, customerAccount.value)
    isClosingConfirmation.value = false
    messages.value.push({
      id: Date.now(),
      text: '会话已继续，您可以继续咨询',
      role: 'agent',
      time: nowTime(),
    })
  } catch (error) {
    console.error('重新打开会话失败:', error)
  } finally {
    isSubmittingEval.value = false
  }
}

/** 提交评价 */
async function handleSubmitEval() {
  if (evalScore.value < 1 || evalScore.value > 5) return
  if (!evalComment.value.trim()) return
  if (!currentConversationId.value || !customerAccount.value) return

  isSubmittingEval.value = true
  try {
    await evaluateConversation(currentConversationId.value, {
      customerAccount: customerAccount.value,
      score: evalScore.value,
      comment: evalComment.value.trim(),
    })
    // 成功后重置状态，允许创建新会话
    isWaitingEvaluation.value = false
    isEvaluating.value = false
    isQueued.value = false
    hasCurrentConversation.value = false
    currentConversationId.value = ''
    evalResult.value = 'submitted'
    messages.value.push({
      id: Date.now(),
      text: '感谢您的评价！您可以发起新的会话',
      role: 'agent',
      time: nowTime(),
    })
  } catch (error) {
    console.error('提交评价失败:', error)
    isEvaluating.value = false
  } finally {
    isSubmittingEval.value = false
  }
}

/** 跳过评价 */
async function handleSkipEval() {
  if (!currentConversationId.value || !customerAccount.value) return

  isEvaluating.value = true
  isSubmittingEval.value = true
  try {
    await skipEvaluation(currentConversationId.value, customerAccount.value)
    // 成功后重置状态，允许创建新会话
    isWaitingEvaluation.value = false
    isClosingConfirmation.value = false
    isEvaluating.value = false
    isQueued.value = false
    hasCurrentConversation.value = false
    currentConversationId.value = ''
    evalResult.value = 'skipped'
    messages.value.push({
      id: Date.now(),
      text: '已跳过评价，您可以发起新的会话',
      role: 'agent',
      time: nowTime(),
    })
  } catch (error) {
    console.error('跳过评价失败:', error)
    isEvaluating.value = false
  } finally {
    isSubmittingEval.value = false
  }
}
</script>

<template>
  <section class="chat-room">
    <header class="chat-header">
      <h1>在线客服</h1>
      <p>
        工作时间 08:30 - 18:00
        <span v-if="isConnecting" class="connection-status">
          · {{ connectionState === 'connecting' || connectionState === 'reconnecting' ? '连接中...' : '未连接' }}
        </span>
      </p>
    </header>

    <!-- 排队等待提示 -->
    <div v-if="isQueued && queuePosition >= 0" class="queue-banner">
      <div class="queue-spinner"></div>
      <span>当前排队中，前方有 <strong>{{ queuePosition }}</strong> 人等待，请耐心等候...</span>
    </div>
    <div v-else-if="isQueued" class="queue-banner">
      <div class="queue-spinner"></div>
      <span>正在排队中，请稍候...</span>
    </div>

    <div class="chat-window-slot">
      <ChatWindow
        :messages="messages"
        current-role="user"
        placeholder="请输入消息..."
        :disabled="isConnecting || !customerAccount || isWaitingEvaluation || isClosingConfirmation"
        :show-upload-button="true"
        :upload-disabled="isConnecting || !customerAccount || isWaitingEvaluation || isClosingConfirmation"
        :conversation-id="currentConversationId"
        @send="handleSend"
        @input="handleTyping"
        @file-upload="handleFileUpload"
      />
    </div>

    <div v-if="otherTyping" class="typing-indicator">
      客服正在输入...
    </div>

    <!-- 待确认关闭弹窗 -->
    <Teleport to="body">
      <div v-if="isClosingConfirmation" class="eval-overlay">
        <div class="eval-panel confirm-panel">
          <div class="eval-header">问题是否已解决？</div>
          <p class="confirm-desc">客服已发起结束会话，请确认您的问题是否已解决</p>
          <div class="eval-actions">
            <button
              class="eval-btn eval-btn-submit"
              :disabled="isSubmittingEval"
              @click="handleConfirmClose"
            >
              {{ isSubmittingEval ? '处理中...' : '✓ 问题已解决' }}
            </button>
            <button
              class="eval-btn eval-btn-continue"
              :disabled="isSubmittingEval"
              @click="handleReopen"
            >
              继续咨询
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 评价弹窗（模态层） -->
    <Teleport to="body">
      <div v-if="isWaitingEvaluation" class="eval-overlay">
        <div class="eval-panel">
          <div class="eval-header">请对本次服务进行评价</div>
          <div class="eval-stars">
            <span
              v-for="star in 5"
              :key="star"
              class="eval-star"
              :class="{ active: star <= (evalHoverScore || evalScore) }"
              @click="evalScore = star"
              @mouseenter="evalHoverScore = star"
              @mouseleave="evalHoverScore = 0"
            >★</span>
            <span class="eval-score-text" v-if="evalScore > 0">{{ evalScore }} 分</span>
          </div>
          <textarea
            v-model="evalComment"
            class="eval-comment"
            placeholder="请输入您的评价（必填）..."
            rows="3"
          ></textarea>
          <div class="eval-actions">
            <button
              class="eval-btn eval-btn-submit"
              :disabled="isSubmittingEval || evalScore < 1 || !evalComment.trim()"
              @click="handleSubmitEval"
            >
              {{ isSubmittingEval ? '提交中...' : '提交评价' }}
            </button>
            <button
              class="eval-btn eval-btn-skip"
              :disabled="isSubmittingEval"
              @click="handleSkipEval"
            >
              跳过评价
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.chat-room {
  width: min(900px, 100%);
  height: min(86vh, 760px);
  margin: 24px auto;
  background: linear-gradient(180deg, #fffdf8 0%, #fffaf0 100%);
  border: 1px solid #f2e8d9;
  border-radius: 16px;
  box-shadow: 0 10px 35px rgba(51, 38, 14, 0.08);
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  overflow: hidden;
}

.chat-header {
  grid-row: 1;
  padding: 16px 18px;
  border-bottom: 1px solid #f3e9d8;
  background: linear-gradient(90deg, #f9f2e4 0%, #fff9ef 100%);
}

.chat-header h1 {
  margin: 0;
  font-size: 18px;
  line-height: 1.2;
  color: #4f3b1d;
}

.chat-header p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #8d7651;
}

.connection-status {
  color: #c0392b;
  font-weight: 500;
}

/* 排队等待提示 */
.queue-banner {
  grid-row: 2;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 5px;
  font-size: 13px;
  color: #8d6e2a;
  background: linear-gradient(90deg, #fff8e8 0%, #fff3d6 100%);
  border-bottom: 1px solid #f0deb8;
  animation: queue-pulse 2s ease-in-out infinite;
}

.chat-window-slot {
  grid-row: 3;
  min-height: 0;
}

.chat-window-slot :deep(.chat-window) {
  height: 100%;
}

.queue-banner strong {
  color: #d48806;
  font-size: 13px;
}

.queue-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid #f0deb8;
  border-top-color: #d48806;
  border-radius: 50%;
  animation: spin 1s linear infinite;
  flex-shrink: 0;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes queue-pulse {
  0%, 100% { background-position: 0% 50%; }
  50% { background-position: 100% 50%; }
}

.typing-indicator {
  grid-row: 4;
  padding: 6px 18px;
  font-size: 12px;
  color: #8d7651;
  background: #fffdf8;
  border-top: 1px solid #f3e9d8;
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

@media (max-width: 720px) {
  .chat-room {
    height: 100vh;
    margin: 0;
    border-radius: 0;
    border-left: 0;
    border-right: 0;
  }
}
</style>

<!-- 不使用 scoped，因为 Teleport 会将内容渲染到 body 下，scoped 样式无法生效 -->
<style>
/* 评价弹窗（模态层） */
.eval-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
}

.eval-panel {
  width: min(440px, 90vw);
  padding: 28px 24px;
  border-radius: 16px;
  background: linear-gradient(180deg, #fffdf8 0%, #fffaf0 100%);
  border: 1px solid #f2e8d9;
  box-shadow: 0 20px 60px rgba(51, 38, 14, 0.2);
}

.eval-header {
  font-size: 15px;
  font-weight: 600;
  color: #4f3b1d;
  margin-bottom: 12px;
}

.eval-stars {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}

.eval-star {
  font-size: 28px;
  color: #ddd;
  cursor: pointer;
  transition: color 0.15s, transform 0.15s;
  user-select: none;
}

.eval-star:hover,
.eval-star.active {
  color: #f5a623;
  transform: scale(1.15);
}

.eval-score-text {
  font-size: 14px;
  color: #8d7651;
  margin-left: 8px;
}

.eval-comment {
  width: 100%;
  border: 1px solid #e3cfb3;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  background: #fffdf8;
  resize: none;
  margin-bottom: 12px;
}

.eval-comment:focus {
  border-color: #d9a868;
  box-shadow: 0 0 0 3px rgba(230, 177, 102, 0.1);
}

.eval-actions {
  display: flex;
  gap: 10px;
}

.eval-btn {
  flex: 1;
  padding: 10px 16px;
  border: none;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.eval-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.eval-btn-submit {
  color: #fff;
  background: linear-gradient(180deg, #f5a623 0%, #e8941a 100%);
}

.eval-btn-submit:not(:disabled):hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(245, 166, 35, 0.3);
}

.eval-btn-skip {
  color: #8d7651;
  background: #f0e6d6;
}

.eval-btn-skip:not(:disabled):hover {
  background: #e6d9c5;
}

.confirm-panel {
  text-align: center;
}

.confirm-desc {
  font-size: 14px;
  color: #8d7651;
  margin: 0 0 20px;
  line-height: 1.5;
}

.eval-btn-continue {
  color: #4f3b1d;
  background: #e8ddd0;
}

.eval-btn-continue:not(:disabled):hover {
  background: #ddd0bf;
}
</style>
