namespace CustomerService.Api.Models;

public class CreateConversationRequest
{
    public string? CustomerAccount { get; set; }

    public string? InitialMessage { get; set; }

    public string? ServiceAgentAccount { get; set; }

    public string? BusinessType { get; set; }
}

public class SendMessageRequest
{
    public string? SenderAccount { get; set; }

    public string? Content { get; set; }
}

public class AssignConversationRequest
{
    public string? ServiceAgentAccount { get; set; }
}

public class CloseConversationRequest
{
    public string? OperatorAccount { get; set; }
}

public class EvaluateConversationRequest
{
    public string? CustomerAccount { get; set; }

    public int Score { get; set; }

    public string? Comment { get; set; }
}

public class CreateConversationResponse
{
    public string ConversationId { get; set; } = string.Empty;

    public string? CustomerAccount { get; set; }

    public string? ServiceAgentAccount { get; set; }

    public ConversationStatus Status { get; set; } = ConversationStatus.Queued;

    public DateTimeOffset CreatedAtUtc { get; set; }

    public DateTimeOffset ExpiresAtUtc => CreatedAtUtc.AddHours(7);
}

public class ConversationMessageResponse
{
    public string MessageId { get; set; } = string.Empty;

    public string ConversationId { get; set; } = string.Empty;

    public string SenderAccount { get; set; } = string.Empty;

    public string Content { get; set; } = string.Empty;

    public DateTimeOffset CreatedAtUtc { get; set; }
}

public class ConversationEvaluationResponse
{
    public string ConversationId { get; set; } = string.Empty;

    public string CustomerAccount { get; set; } = string.Empty;

    public string ServiceAgentAccount { get; set; } = string.Empty;

    public DateTimeOffset EvaluatedAtUtc { get; set; }

    public int Score { get; set; }

    public string Comment { get; set; } = string.Empty;
}

public enum ConversationStatus
{
    Queued,
    Active,
    WaitingEvaluation,
    Archived,
    Expired
}
