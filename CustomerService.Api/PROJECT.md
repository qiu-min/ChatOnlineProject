# CustomerService.Api - 项目结构

## 技术栈

| 层 | 技术 |
|---|---|
| Web API | ASP.NET Core (`net10.0`) |
| 实时通信 | SignalR |
| 鉴权 | JWT Bearer |
| 文档 | OpenAPI |
| 数据存储 | 内存存储（`InMemoryConversationStore`） |

## 目录结构

```text
CustomerService.Api/
├── Controllers/
│   └── ChatController.cs        # 聊天 REST API、Token 签发入口
├── Hub/
│   └── ChatHub.cs               # SignalR Hub，处理注册、入组、消息、输入中提示
├── Models/
│   ├── ChatModel.cs             # 会话/消息/评价请求与响应模型
│   └── JwtAuthModels.cs         # JWT 配置、签发请求与响应模型
├── Services/
│   ├── InMemoryConversationStore.cs  # 内存会话仓储
│   └── JwtTokenService.cs            # JWT 签发服务
├── contracts/
│   └── customer-service-types/  # 前后端共享类型产物
├── Properties/
│   └── launchSettings.json      # 本地启动配置
├── Program.cs                   # 服务注册、中间件、CORS、认证授权、路由映射
├── appsettings.json             # 通用配置
├── appsettings.Development.json # 开发环境配置（含 JWT）
└── CustomerService.Api.csproj   # 项目文件
```

## 当前核心职责

- `ChatController.cs`
  - 会话创建、查询、分配、关闭、评价、消息查询与发送
  - 提供 JWT token 签发接口
- `ChatHub.cs`
  - 客户端注册账号
  - 加入/离开会话组
  - 实时消息广播
  - 输入中状态广播
- `InMemoryConversationStore.cs`
  - 用内存维护会话、消息、评价等状态
- `JwtTokenService.cs`
  - 根据账号和角色生成 JWT

## 请求入口概览

- REST API：由 `Program.cs` 中 `MapControllers()` 暴露
- SignalR Hub：由 `Program.cs` 中 `MapHub<ChatHub>("/hubs/chat")` 暴露
- JWT：通过 `ChatController` 中的 token 接口签发，并由认证中间件验证

## 说明

- 当前数据仍是内存态，服务重启后会丢失
- JWT 目前用于前端接入鉴权，签发逻辑为项目内自签名
- SignalR 认证走 `access_token` 查询参数，兼容浏览器 WebSocket 连接
