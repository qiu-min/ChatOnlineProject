# ChatOnlineProject - 项目结构

## 技术栈

| 层 | 技术 |
|---|------|
| 前端框架 | Vue 3.5 + TypeScript 6 |
| 构建工具 | Vite 8 |
| 路由 | Vue Router 4 |
| 实时通信 | @microsoft/signalr 10 |
| 后端 (不在本仓库) | ASP.NET WebAPI + SignalR Hub |
| 数据库 (不在本仓库) | SQL Server (ChatDB) |
| 缓存 (不在本仓库) | Redis |

## 目录结构

```
ChatOnlineProject/
├── src/
│   ├── api/
│   │   └── chat.ts                  # REST API 封装 (会话/消息/文件 CRUD)
│   ├── components/
│   │   ├── ChatRoom.vue             # 用户端聊天页面
│   │   ├── AgentConsole.vue         # 客服端工作台页面
│   │   └── ChatWindow.vue           # 通用聊天窗口组件 (消息列表+输入框)
│   ├── composables/
│   │   └── useSignalR.ts            # SignalR 连接管理 (全局单例)
│   ├── types/
│   │   └── customer-chat-types.ts   # TypeScript 类型定义 (请求/响应/枚举/Hub事件)
│   ├── router/
│   │   └── index.ts                 # 路由配置
│   ├── assets/                      # 静态资源 (hero.png, vite.svg, vue.svg)
│   ├── App.vue                      # 根组件 (仅 RouterView)
│   ├── main.ts                      # 入口文件
│   └── style.css                    # 全局样式
├── dist/                            # 构建产物
├── README.md                        # 项目说明
├── PROJECT.md                       # 本文件
├── vite.config.ts                   # Vite 配置
├── tsconfig.json                    # TypeScript 总配置
├── tsconfig.app.json                # 应用 TS 配置
├── tsconfig.node.json               # Node 环境 TS 配置
└── package.json                     # 依赖与脚本
```

## 路由

| 路径 | 组件 | 说明 |
|------|------|------|
| `/` | ChatRoom.vue | 用户端，通过 `?customerAccount=xxx` 传入账号 |
| `/agent` | AgentConsole.vue | 客服端 |
| `/:pathMatch(.*)*` | redirect → `/` | 兜底重定向 |

## 后端 API 端点

**REST Base URL:** `https://localhost:44356/v3/Chat`

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/conversations` | 创建会话 |
| GET | `/conversations/current?customerAccount=` | 获取用户当前会话 |
| GET | `/conversations/queue` | 获取会话队列 (客服端) |
| POST | `/conversations/:id/assign` | 分配会话给客服 |
| POST | `/conversations/:id/close` | 关闭会话 |
| POST | `/conversations/:id/confirm-close` | 用户确认关闭 |
| POST | `/conversations/:id/reopen` | 重新打开会话 |
| POST | `/conversations/:id/evaluation` | 提交评价 |
| POST | `/conversations/:id/skip-evaluation` | 跳过评价 |
| GET | `/conversations/:id/queue-position` | 获取排队位置 |
| POST | `/conversations/:id/messages` | 发送消息 |
| GET | `/conversations/:id/messages` | 获取消息列表 |
| GET | `/conversations/:id/files` | 获取会话文件 |
| GET | `/conversations/:id/files/:fileId` | 下载文件 |

**SignalR Hub URL:** `https://localhost:44356/hubs/chat`

## 会话状态流转

```
Queued (排队中)
  ↓ 分配客服
Active (进行中)
  ↓ 客服发起结束
ClosingConfirmation (待确认关闭)
  ↓ 用户确认
WaitingEvaluation (待评价)
  ↓ 提交/跳过评价
Archived (已归档)

Queued/Active → Expired (超时1小时自动过期)
```

## 核心模块说明

### useSignalR.ts
全局单例 SignalR 连接，所有组件共享。功能：
- 自动重连 (间隔: 0, 2s, 5s, 10s, 30s)
- 断线重连后自动重新注册账号
- 提供连接状态 (`connecting` / `connected` / `disconnected` / `reconnecting`)
- 事件监听注册/清理机制

### ChatRoom.vue (用户端)
- 支持 URL 参数 `?customerAccount=xxx` 动态传入账号
- 支持 WebView2 宿主通过 `postMessage` 传入账号
- 未传入时回退到默认账号 `1234`
- 功能：创建会话、发送消息、排队提示、输入指示、确认关闭、评价、上传文件

### AgentConsole.vue (客服端)
- 左侧面板：会话队列 (待分配 / 处理中 / 已结束)
- 右侧面板：聊天窗口
- 功能：接入会话、发送消息、结束会话、未读计数、定时刷新队列 (10s)、接收文件

### ChatWindow.vue (通用组件)
- Props: `messages`, `currentRole` (user/agent), `placeholder`, `disabled`
- Events: `send(text)`, `input()`
- 用户端用 input，客服端用 textarea
- 消息气泡根据角色自动左右对齐

## 开发命令

```bash
npm run dev      # 启动开发服务器 (默认 http://localhost:5173)
npm run build    # TypeScript 类型检查 + Vite 构建
npm run preview  # 预览构建产物
```

## 已知问题

- 客服账号 `'admin'` 目前为硬编码
