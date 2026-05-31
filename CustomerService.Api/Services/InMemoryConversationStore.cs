using System.Collections.Concurrent;
using CustomerService.Api.Models;

namespace CustomerService.Api.Services;

public static class InMemoryConversationStore
{
    public const string ConversationNotFoundError = "会话不存在";

    private static readonly ConcurrentDictionary<string, CreateConversationResponse> Conversations = new(StringComparer.Ordinal);
    private static readonly ConcurrentDictionary<string, ConcurrentQueue<ConversationMessageResponse>> Messages = new(StringComparer.Ordinal);
    private static readonly ConcurrentDictionary<string, ConversationEvaluationResponse> Evaluations = new(StringComparer.Ordinal);

    public static CreateConversationResponse Create(string customerAccount, string? serviceAgentAccount, string initialMessage)
    {
        //创建会话，加到Conversations字典中，键为ConversationId，值为CreateConversationResponse对象
        var conversation = new CreateConversationResponse
        {
            ConversationId = Guid.NewGuid().ToString("N"),
            CustomerAccount = customerAccount,
            ServiceAgentAccount = string.IsNullOrWhiteSpace(serviceAgentAccount) ? null : serviceAgentAccount,
            Status = ConversationStatus.Queued,
            CreatedAtUtc = DateTimeOffset.UtcNow
        };

        Conversations[conversation.ConversationId] = conversation;
        Messages[conversation.ConversationId] = new ConcurrentQueue<ConversationMessageResponse>();
        // 将初始消息添加到会话的队列中，发送人为客户账号
        AddMessage(conversation.ConversationId, customerAccount, initialMessage, out _, out _);
        return conversation;
    }

    public static CreateConversationResponse? GetCurrent(string customerAccount)
    {
        return Conversations.Values
            .Where(x => string.Equals(x.CustomerAccount, customerAccount, StringComparison.OrdinalIgnoreCase))
            .Where(x => x.Status is ConversationStatus.Queued or ConversationStatus.Active or ConversationStatus.WaitingEvaluation)
            .OrderByDescending(x => x.CreatedAtUtc)
            .FirstOrDefault();
    }

    public static IReadOnlyList<CreateConversationResponse> GetQueue(string? serviceAgentAccount)
    {
        return Conversations.Values
            .Where(x => x.Status == ConversationStatus.Queued)
            .Where(x => string.IsNullOrWhiteSpace(serviceAgentAccount)
                || string.IsNullOrWhiteSpace(x.ServiceAgentAccount)
                || string.Equals(x.ServiceAgentAccount, serviceAgentAccount, StringComparison.OrdinalIgnoreCase))
           .OrderBy(x => x.CreatedAtUtc)
            .ToList();
    }

    /// <summary>
    /// 获取所有活跃会话（Queued/Active/WaitingEvaluation），供客服端加载完整列表
    /// </summary>
    public static IReadOnlyList<CreateConversationResponse> GetAll(string? serviceAgentAccount)
    {
        return Conversations.Values
            .Where(x => x.Status is ConversationStatus.Queued or ConversationStatus.Active or ConversationStatus.WaitingEvaluation)
            .Where(x => string.IsNullOrWhiteSpace(serviceAgentAccount)
                || string.IsNullOrWhiteSpace(x.ServiceAgentAccount)
                || string.Equals(x.ServiceAgentAccount, serviceAgentAccount, StringComparison.OrdinalIgnoreCase))
            .OrderBy(x => x.CreatedAtUtc)
            .ToList();
    }

    public static bool TryAssign(string conversationId, string serviceAgentAccount, out CreateConversationResponse? conversation, out string? error)
    {
        conversation = null;
        error = null;

        if (string.IsNullOrWhiteSpace(serviceAgentAccount))
        {
            error = "ServiceAgentAccount不能为空";
            return false;
        }

        if (!Conversations.TryGetValue(conversationId, out var currentConversation))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (currentConversation.Status != ConversationStatus.Queued)
        {
            error = "当前会话不可分配";
            return false;
        }

        currentConversation.ServiceAgentAccount = serviceAgentAccount;
        currentConversation.Status = ConversationStatus.Active;

        conversation = currentConversation;
        return true;
    }

    public static bool TryClose(string conversationId, string operatorAccount, out CreateConversationResponse? conversation, out string? error)
    {
        conversation = null;
        error = null;

        if (string.IsNullOrWhiteSpace(operatorAccount))
        {
            error = "OperatorAccount不能为空";
            return false;
        }

        if (!Conversations.TryGetValue(conversationId, out var currentConversation))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (currentConversation.Status is ConversationStatus.Archived or ConversationStatus.Expired or ConversationStatus.WaitingEvaluation)
        {
            error = "当前会话已关闭";
            return false;
        }

        currentConversation.Status = ConversationStatus.WaitingEvaluation;
        conversation = currentConversation;
        return true;
    }

    public static bool AddMessage(string conversationId, string senderAccount, string content, out ConversationMessageResponse? message, out string? error)
    {
        message = null;
        error = null;

        if (!Conversations.TryGetValue(conversationId, out var conversation))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (conversation.Status is ConversationStatus.Archived or ConversationStatus.Expired)
        {
            error = "当前会话已结束，无法继续发送消息";
            return false;
        }

        var messageItem = new ConversationMessageResponse
        {
            MessageId = Guid.NewGuid().ToString("N"),
            ConversationId = conversationId,
            SenderAccount = senderAccount,
            Content = content,
            CreatedAtUtc = DateTimeOffset.UtcNow
        };

        var queue = Messages.GetOrAdd(conversationId, _ => new ConcurrentQueue<ConversationMessageResponse>());
        queue.Enqueue(messageItem);

        if (conversation.Status == ConversationStatus.Queued)
        {
            conversation.Status = ConversationStatus.Active;
        }

        message = messageItem;
        return true;
    }

    public static bool TryGetMessages(string conversationId, out IReadOnlyList<ConversationMessageResponse> messages, out string? error)
    {
        messages = Array.Empty<ConversationMessageResponse>();
        error = null;

        if (!Conversations.ContainsKey(conversationId))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (!Messages.TryGetValue(conversationId, out var queue))
        {
            messages = Array.Empty<ConversationMessageResponse>();
            return true;
        }

        messages = queue.ToArray()
            .OrderBy(x => x.CreatedAtUtc)
            .ToList();

        return true;
    }

    public static bool TryEvaluate(
        string conversationId,
        string customerAccount,
        int score,
        string comment,
        out ConversationEvaluationResponse? evaluation,
        out string? error)
    {
        evaluation = null;
        error = null;

        if (!Conversations.TryGetValue(conversationId, out var conversation))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (conversation.Status != ConversationStatus.WaitingEvaluation)
        {
            error = "当前会话不可评价";
            return false;
        }

        if (!string.Equals(conversation.CustomerAccount, customerAccount, StringComparison.OrdinalIgnoreCase))
        {
            error = "仅会话发起用户可评价";
            return false;
        }

        if (string.IsNullOrWhiteSpace(conversation.ServiceAgentAccount))
        {
            error = "当前会话未分配客服，无法评价";
            return false;
        }

        if (Evaluations.ContainsKey(conversationId))
        {
            error = "该会话已评价";
            return false;
        }

        var evaluationItem = new ConversationEvaluationResponse
        {
            ConversationId = conversationId,
            CustomerAccount = conversation.CustomerAccount ?? customerAccount,
            ServiceAgentAccount = conversation.ServiceAgentAccount,
            EvaluatedAtUtc = DateTimeOffset.UtcNow,
            Score = score,
            Comment = comment
        };

        Evaluations[conversationId] = evaluationItem;
        conversation.Status = ConversationStatus.Archived;

        evaluation = evaluationItem;
        return true;
    }

    public static bool TryGetEvaluation(string conversationId, out ConversationEvaluationResponse? evaluation, out string? error)
    {
        evaluation = null;
        error = null;

        if (!Conversations.ContainsKey(conversationId))
        {
            error = ConversationNotFoundError;
            return false;
        }

        if (!Evaluations.TryGetValue(conversationId, out var evaluationItem))
        {
            error = "当前会话暂无评价";
            return false;
        }

        evaluation = evaluationItem;
        return true;
    }
}
