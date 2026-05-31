using System.Collections.Concurrent;

namespace CustomerService.Api.Services;

public static class InMemorySessionStore
{
    private static readonly ConcurrentDictionary<string, SessionState> AccessTokenIndex = new(StringComparer.Ordinal);
    private static readonly ConcurrentDictionary<string, SessionState> RefreshTokenIndex = new(StringComparer.Ordinal);

    public static SessionState CreateSession(string account)
    {
        var now = DateTimeOffset.UtcNow;
        var session = new SessionState
        {
            Account = account,
            AccessToken = $"atk_{Guid.NewGuid():N}",
            RefreshToken = $"rtk_{Guid.NewGuid():N}",
            CreatedAtUtc = now,
            AccessTokenExpiresAtUtc = now.AddMinutes(30),
            RefreshTokenExpiresAtUtc = now.AddDays(7)
        };

        AccessTokenIndex[session.AccessToken] = session;
        RefreshTokenIndex[session.RefreshToken] = session;
        return session;
    }

    public static bool TryGetByAccessToken(string accessToken, out SessionState session)
    {
        if (!AccessTokenIndex.TryGetValue(accessToken, out var state) || state.AccessTokenExpiresAtUtc <= DateTimeOffset.UtcNow)
        {
            session = default!;
            return false;
        }

        session = state;
        return true;
    }

    public static bool TryRefresh(string refreshToken, out SessionState session)
    {
        if (!RefreshTokenIndex.TryGetValue(refreshToken, out var oldSession) || oldSession.RefreshTokenExpiresAtUtc <= DateTimeOffset.UtcNow)
        {
            session = default!;
            return false;
        }

        Remove(oldSession);
        session = CreateSession(oldSession.Account);
        return true;
    }

    public static bool InvalidateByAccessToken(string accessToken)
    {
        if (!AccessTokenIndex.TryGetValue(accessToken, out var session))
        {
            return false;
        }

        return Remove(session);
    }

    public static int InvalidateAllByAccount(string account)
    {
        var sessions = AccessTokenIndex.Values
            .Where(x => string.Equals(x.Account, account, StringComparison.OrdinalIgnoreCase))
            .ToList();

        return sessions.Count(Remove);
    }

    private static bool Remove(SessionState session)
    {
        var accessRemoved = AccessTokenIndex.TryRemove(session.AccessToken, out _);
        var refreshRemoved = RefreshTokenIndex.TryRemove(session.RefreshToken, out _);
        return accessRemoved || refreshRemoved;
    }
}

public class SessionState
{
    public string Account { get; set; } = string.Empty;

    public string AccessToken { get; set; } = string.Empty;

    public string RefreshToken { get; set; } = string.Empty;

    public DateTimeOffset CreatedAtUtc { get; set; }

    public DateTimeOffset AccessTokenExpiresAtUtc { get; set; }

    public DateTimeOffset RefreshTokenExpiresAtUtc { get; set; }
}