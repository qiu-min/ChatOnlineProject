<script setup lang="ts">
import { ref } from 'vue'

export interface ChatMessage {
  id: number
  role: 'user' | 'agent' | 'customer'
  text: string
  time: string
  file?: {
    fileId: string
    fileName: string
    fileSize: number
    downloadUrl?: string
  }
}

interface Props {
  messages: ChatMessage[]
  currentRole: 'user' | 'agent'
  placeholder?: string
  disabled?: boolean
  showUploadButton?: boolean
  uploadDisabled?: boolean
  conversationId?: string
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: '请输入消息...',
  disabled: false,
  showUploadButton: false,
  uploadDisabled: false,
})

const emit = defineEmits<{
  send: [text: string]
  input: []
  upload: []
  'file-upload': [file: File]
}>()

const fileInputRef = ref<HTMLInputElement | null>(null)

const inputText = ref('')

function sendMessage() {
  const text = inputText.value.trim()
  if (!text || props.disabled) return

  emit('send', text)
  inputText.value = ''
}

function handleInput() {
  emit('input')
}

function handleUpload() {
  if (props.uploadDisabled) return
  // 触发隐藏的文件输入框
  fileInputRef.value?.click()
}

function handleFileSelected(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (file) {
    emit('file-upload', file)
    // 重置 input 以便再次选择同一文件
    target.value = ''
  }
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

function handleFileClick(file: NonNullable<ChatMessage['file']>) {
  if (!props.conversationId || !file.fileId) return
  const baseUrl = 'https://localhost:44356/v3/Chat'
  const url = `${baseUrl}/conversations/${encodeURIComponent(props.conversationId)}/files/${encodeURIComponent(file.fileId)}`
  window.open(url, '_blank')
}
</script>

<template>
  <div class="chat-window">
    <main class="chat-history">
      <div
        v-for="msg in messages"
        :key="msg.id"
        class="chat-row"
        :class="{
          'is-right': currentRole === 'user' ? msg.role === 'user' : msg.role === 'agent',
          'is-left': currentRole === 'user' ? msg.role === 'agent' || msg.role === 'customer' : msg.role === 'customer' || msg.role === 'user'
        }"
      >
        <div class="chat-content">
          <div class="chat-bubble">
          <p>{{ msg.text }}</p>
          <div v-if="msg.file" class="file-attachment" @click="handleFileClick(msg.file)">
            <span class="file-icon">📎</span>
            <span class="file-name">{{ msg.file.fileName }}</span>
            <span class="file-size">{{ formatFileSize(msg.file.fileSize) }}</span>
          </div>
          </div>
          <span class="chat-time">{{ msg.time }}</span>
        </div>
      </div>
    </main>

    <footer class="chat-input">
      <div v-if="showUploadButton && currentRole === 'user'" class="chat-tools">
        <button type="button" class="upload-btn" :disabled="uploadDisabled" @click="handleUpload">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          上传文件
        </button>
        <input
          ref="fileInputRef"
          type="file"
          style="display: none"
          @change="handleFileSelected"
        />
      </div>

      <div class="chat-input-main">
        <input
          v-if="currentRole === 'user'"
          v-model="inputText"
          type="text"
          :placeholder="placeholder"
          :disabled="disabled"
          @keydown.enter="sendMessage"
          @input="handleInput"
        />
        <textarea
          v-else
          v-model="inputText"
          rows="3"
          :placeholder="placeholder"
          :disabled="disabled"
          @keydown.enter.exact.prevent="sendMessage"
          @input="handleInput"
        ></textarea>
        <button type="button" :disabled="disabled || !inputText.trim()" @click="sendMessage">
          发送
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.chat-window {
  display: grid;
  grid-template-rows: 1fr auto;
  height: 100%;
  overflow: hidden;
}

.chat-tools {
  display: flex;
  justify-content: flex-start;
  padding: 2px 0 6px;
}

.upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: 1px solid #e3cfb3;
  border-radius: 6px;
  background: transparent;
  color: #6b5031;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s ease;
}

.upload-btn:not(:disabled):hover {
  background: rgba(245, 234, 216, 0.7);
  border-color: #d9a868;
  color: #4f3b1d;
}

.upload-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.chat-history {
  padding: 16px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-row {
  display: flex;
}

.chat-row.is-left {
  justify-content: flex-start;
}

.chat-row.is-right {
  justify-content: flex-end;
}

.chat-content {
max-width: 70%;
display: flex;
flex-direction: column;
gap: 4px;
}

.chat-bubble {
  padding: 10px 12px;
  border-radius: 12px;
}

.chat-row.is-left .chat-bubble {
  background: #fff;
  border: 1px solid #f0e3ce;
  color: #3f2f18;
}

.chat-row.is-right .chat-bubble {
  background: linear-gradient(180deg, #ffd089 0%, #ffb347 100%);
  border: 1px solid #f6a63f;
  color: #2f220f;
}

.chat-row.is-left .chat-time {
text-align: left;
}

.chat-row.is-right .chat-time {
text-align: right;
}

.chat-bubble p {
  margin: 0 0 6px;
  white-space: pre-wrap;
  line-height: 1.5;
  word-break: break-word;
  font-size: 14px;
}

.file-attachment {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  margin-top: 6px;
  background: rgba(0, 0, 0, 0.04);
  border-radius: 8px;
  font-size: 13px;
  cursor: pointer;
  transition: background 0.2s;
}

.file-attachment:hover {
  background: rgba(0, 0, 0, 0.08);
}

.file-icon {
  font-size: 16px;
}

.file-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.file-size {
  color: #9a876c;
  font-size: 12px;
}

.chat-time {
  display: block;
  font-size: 11px;
  color: #9a876c;
}

.chat-input {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px 12px;
  background: transparent;
}

.chat-input-main {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid #e8d9c0;
}

.chat-input input,
.chat-input textarea {
  width: 100%;
  border: 1px solid #e3cfb3;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  background: #fffdf8;
  resize: none;
}

.chat-input input {
  height: 40px;
}

.chat-input input:focus,
.chat-input textarea:focus {
  border-color: #d9a868;
  box-shadow: 0 0 0 3px rgba(230, 177, 102, 0.1);
}

.chat-input-main > button {
  min-width: 84px;
  height: auto;
  border: none;
  border-radius: 10px;
  font-size: 14px;
  font-weight: 600;
  color: #2f220f;
  background: linear-gradient(180deg, #ffd089 0%, #ffb347 100%);
  cursor: pointer;
  transition: all 0.2s ease;
}

.chat-input-main > button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.chat-input-main > button:not(:disabled):hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(255, 179, 71, 0.3);
}

@media (max-width: 720px) {
  .chat-content {
    max-width: 85%;
  }
}
</style>
