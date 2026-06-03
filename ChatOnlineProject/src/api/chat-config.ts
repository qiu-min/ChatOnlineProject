const DEFAULT_API_BASE_URL = 'http://localhost:5119/api/Chat'
const DEFAULT_HUB_URL = 'http://localhost:5119/hubs/chat'

export const CHAT_API_BASE_URL = import.meta.env.VITE_CHAT_API_BASE_URL || DEFAULT_API_BASE_URL
export const CHAT_HUB_URL = import.meta.env.VITE_CHAT_HUB_URL || DEFAULT_HUB_URL
