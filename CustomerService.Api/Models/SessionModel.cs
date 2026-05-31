namespace CustomerService.Api.Models;

public class RefreshSessionRequest
{
    public string RefreshToken { get; set; } = string.Empty;
}

public class SessionTokenResponse
{
    public string Account { get; set; } = string.Empty;

    public string AccessToken { get; set; } = string.Empty;

    public string RefreshToken { get; set; } = string.Empty;

    public DateTimeOffset AccessTokenExpiresAtUtc { get; set; }

    public DateTimeOffset RefreshTokenExpiresAtUtc { get; set; }
}

public class SessionMeResponse
{
    public string Account { get; set; } = string.Empty;

    public DateTimeOffset LoginAtUtc { get; set; }

    public DateTimeOffset AccessTokenExpiresAtUtc { get; set; }
}

public class ValidateSessionResponse
{
    public bool IsValid { get; set; }

    public string? Account { get; set; }

    public DateTimeOffset? AccessTokenExpiresAtUtc { get; set; }
}

public class LogoutAllResponse
{
    public int RevokedCount { get; set; }
}