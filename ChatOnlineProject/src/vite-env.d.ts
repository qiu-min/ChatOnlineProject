/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHAT_API_BASE_URL?: string
  readonly VITE_CHAT_HUB_URL?: string
  readonly VITE_CHAT_AUTH_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
