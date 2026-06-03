namespace CustomerService.Api.Models;

public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = "CustomerService.Api";

    public string Audience { get; set; } = "CustomerService.Client";

    public string SigningKey { get; set; } = "CustomerService.Api.SigningKey.ChangeMe.1234567890";

    public int ExpiresInMinutes { get; set; } = 120;
}

public sealed class IssueTokenRequest
{
    public string? Account { get; set; }

    public string? Role { get; set; }

    public string? CustomerAccount { get; set; }

    public string? ServiceAgentAccount { get; set; }
}

public sealed class IssueTokenResponse
{
    public string Token { get; set; } = string.Empty;

    public string TokenType { get; set; } = "Bearer";

    public string Account { get; set; } = string.Empty;

    public string Role { get; set; } = string.Empty;

    public DateTimeOffset ExpiresAtUtc { get; set; }

    public int ExpiresInSeconds { get; set; }
}
