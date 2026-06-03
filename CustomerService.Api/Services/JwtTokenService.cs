using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using CustomerService.Api.Models;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CustomerService.Api.Services;

public interface IJwtTokenService
{
    IssueTokenResponse CreateToken(string account, string role);
}

public sealed class JwtTokenService : IJwtTokenService
{
    private readonly JwtOptions _options;

    public JwtTokenService(IOptions<JwtOptions> options)
    {
        _options = options.Value;
    }

    public IssueTokenResponse CreateToken(string account, string role)
    {
        var expiresAtUtc = DateTimeOffset.UtcNow.AddMinutes(_options.ExpiresInMinutes);
        var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.SigningKey));
        var credentials = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, account),
            new Claim(JwtRegisteredClaimNames.UniqueName, account),
            new Claim(ClaimTypes.Name, account),
            new Claim(ClaimTypes.Role, role),
        };

        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAtUtc.UtcDateTime,
            signingCredentials: credentials);

        return new IssueTokenResponse
        {
            Token = new JwtSecurityTokenHandler().WriteToken(token),
            Account = account,
            Role = role,
            ExpiresAtUtc = expiresAtUtc,
            ExpiresInSeconds = _options.ExpiresInMinutes * 60,
        };
    }
}
