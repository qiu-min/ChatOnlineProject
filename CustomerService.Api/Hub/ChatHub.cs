using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.Authorization;
using CustomerService.Api.Models;
using CustomerService.Api.Services;

namespace CustomerService.Api.Hubs;

/// <summary>
/// 聊天Hub，提供实时消息通信功能
/// </summary>
[Authorize]
public class ChatHub : Hub
{
    // 用户连接映射：Account -> ConnectionId
    private static readonly Dictionary<string, HashSet<string>> UserConnections = new(StringComparer.OrdinalIgnoreCase);
    private static readonly object LockObject = new();

    /// <summary>
    /// 客户端连接时调用，注册用户账号与连接ID的映射
    /// </summary>
    /// <param name="account">用户账号</param>
    public async Task Register(string account)
    {
        if (string.IsNullOrWhiteSpace(account))
        {
            return;
        }

        lock (LockObject)
        {
            if (!UserConnections.ContainsKey(account))
            {
                UserConnections[account] = new HashSet<string>(StringComparer.Ordinal);
            }
            UserConnections[account].Add(Context.ConnectionId);
        }

        await Clients.Caller.SendAsync("Registered", new { Account = account, ConnectionId = Context.ConnectionId });
    }

    /// <summary>
    /// 加入会话组，接收该会话的实时消息
    /// </summary>
    /// <param name="conversationId">会话ID</param>
    public async Task JoinConversation(string conversationId)
    {
        if (string.IsNullOrWhiteSpace(conversationId))
        {
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, GetConversationGroupName(conversationId));
        await Clients.Caller.SendAsync("JoinedConversation", new { ConversationId = conversationId });
    }

    /// <summary>
    /// 离开会话组
    /// </summary>
    /// <param name="conversationId">会话ID</param>
    public async Task LeaveConversation(string conversationId)
    {
        if (string.IsNullOrWhiteSpace(conversationId))
        {
            return;
        }

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GetConversationGroupName(conversationId));
        await Clients.Caller.SendAsync("LeftConversation", new { ConversationId = conversationId });
    }

    /// <summary>
    /// 发送消息到指定会话（通过 Hub 调用，实时广播）
    /// </summary>
    /// <param name="conversationId">会话ID</param>
    /// <param name="senderAccount">发送人账号</param>
    /// <param name="content">消息内容</param>
    public async Task SendMessage(string conversationId, string senderAccount, string content)
    {
        if (string.IsNullOrWhiteSpace(conversationId) ||
            string.IsNullOrWhiteSpace(senderAccount) ||
            string.IsNullOrWhiteSpace(content))
        {
            await Clients.Caller.SendAsync("Error", new { Message = "参数不完整" });
            return;
        }

        // 存储消息
        if (!InMemoryConversationStore.AddMessage(conversationId, senderAccount, content, out var message, out var error))
        {
            await Clients.Caller.SendAsync("Error", new { Message = error ?? "发送消息失败" });
            return;
        }

        // 广播到会话组（所有在该会话中的连接都会收到）
        await Clients.Group(GetConversationGroupName(conversationId))
            .SendAsync("ReceiveMessage", message);
    }

    /// <summary>
    /// 发送正在输入指示器
    /// </summary>
    /// <param name="conversationId">会话ID</param>
    /// <param name="senderAccount">输入人账号</param>
    public async Task SendTyping(string conversationId, string senderAccount)
    {
        if (string.IsNullOrWhiteSpace(conversationId) || string.IsNullOrWhiteSpace(senderAccount))
        {
            return;
        }

        // 广播给会话组中除发送者外的所有人
        await Clients.OthersInGroup(GetConversationGroupName(conversationId))
            .SendAsync("UserTyping", new { ConversationId = conversationId, Account = senderAccount });
    }

    /// <summary>
    /// 停止输入指示器
    /// </summary>
    /// <param name="conversationId">会话ID</param>
    /// <param name="senderAccount">输入人账号</param>
    public async Task StopTyping(string conversationId, string senderAccount)
    {
        if (string.IsNullOrWhiteSpace(conversationId) || string.IsNullOrWhiteSpace(senderAccount))
        {
            return;
        }

        await Clients.OthersInGroup(GetConversationGroupName(conversationId))
            .SendAsync("UserStopTyping", new { ConversationId = conversationId, Account = senderAccount });
    }

    /// <summary>
    /// 客户端断开连接时自动调用
    /// </summary>
    public override Task OnDisconnectedAsync(Exception? exception)
    {
        lock (LockObject)
        {
            // 从所有用户映射中移除此连接
            foreach (var kvp in UserConnections.ToList())
            {
                kvp.Value.Remove(Context.ConnectionId);
                if (kvp.Value.Count == 0)
                {
                    UserConnections.Remove(kvp.Key);
                }
            }
        }

        return base.OnDisconnectedAsync(exception);
    }

    // ========== 静态辅助方法，供 ChatController 等外部调用 ==========

    /// <summary>
    /// 获取指定账号的所有连接ID
    /// </summary>
    public static List<string> GetConnectionIds(string account)
    {
        lock (LockObject)
        {
            return UserConnections.TryGetValue(account, out var connections)
                ? connections.ToList()
                : new List<string>();
        }
    }

    /// <summary>
    /// 向指定账号的所有连接发送消息
    /// </summary>
    public static async Task SendToAccount(IHubContext<ChatHub> hubContext, string account, string method, object data)
    {
        var connectionIds = GetConnectionIds(account);
        if (connectionIds.Count == 0)
        {
            return;
        }

        await hubContext.Clients.Clients(connectionIds).SendAsync(method, data);
    }

    /// <summary>
    /// 向多个账号发送消息
    /// </summary>
    public static async Task SendToAccounts(IHubContext<ChatHub> hubContext, IEnumerable<string> accounts, string method, object data)
    {
        var allConnectionIds = new HashSet<string>();

        lock (LockObject)
        {
            foreach (var account in accounts)
            {
                if (UserConnections.TryGetValue(account, out var connections))
                {
                    foreach (var connectionId in connections)
                    {
                        allConnectionIds.Add(connectionId);
                    }
                }
            }
        }

        if (allConnectionIds.Count == 0)
        {
            return;
        }

        await hubContext.Clients.Clients(allConnectionIds).SendAsync(method, data);
    }

    /// <summary>
    /// 通知会话组中的所有连接（广播事件，如会话分配、关闭、评价等）
    /// </summary>
    public static async Task NotifyConversation(IHubContext<ChatHub> hubContext, string conversationId, string method, object data)
    {
        await hubContext.Clients.Group(GetConversationGroupName(conversationId)).SendAsync(method, data);
    }

    /// <summary>
    /// 获取会话组名称
    /// </summary>
    private static string GetConversationGroupName(string conversationId)
    {
        return $"conversation:{conversationId}";
    }
}
