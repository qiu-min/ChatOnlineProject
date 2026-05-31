using Microsoft.AspNetCore.Mvc;
using CustomerService.Api.Models;
using CustomerService.Api.Services;

namespace CustomerService.Api.Controllers;
/// <summary>
/// 会话管理控制器，提供刷新令牌、注销、查询当前会话等功能
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class SessionController:ControllerBase
{
	[HttpPost("refresh")]
	public ActionResult<SessionTokenResponse> Refresh([FromBody] RefreshSessionRequest request)
	{
		if (string.IsNullOrWhiteSpace(request.RefreshToken))
		{
			return BadRequest("RefreshToken不能为空");
		}

		if (!InMemorySessionStore.TryRefresh(request.RefreshToken, out var session))
		{
			return Unauthorized("RefreshToken无效或已过期");
		}

		return Ok(ToTokenResponse(session));
	}

	[HttpPost("logout")]
	public ActionResult Logout()
	{
		if (!TryGetBearerToken(out var accessToken))
		{
			return Unauthorized("缺少访问令牌");
		}

		InMemorySessionStore.InvalidateByAccessToken(accessToken);
		return NoContent();
	}

	[HttpPost("logout-all")]
	public ActionResult<LogoutAllResponse> LogoutAll()
	{
		if (!TryGetBearerToken(out var accessToken))
		{
			return Unauthorized("缺少访问令牌");
		}

		if (!InMemorySessionStore.TryGetByAccessToken(accessToken, out var session))
		{
			return Unauthorized("访问令牌无效或已过期");
		}

		var count = InMemorySessionStore.InvalidateAllByAccount(session.Account);
		return Ok(new LogoutAllResponse { RevokedCount = count });
	}

	[HttpGet("me")]
	public ActionResult<SessionMeResponse> Me()
	{
		if (!TryGetBearerToken(out var accessToken))
		{
			return Unauthorized("缺少访问令牌");
		}

		if (!InMemorySessionStore.TryGetByAccessToken(accessToken, out var session))
		{
			return Unauthorized("访问令牌无效或已过期");
		}

		return Ok(new SessionMeResponse
		{
			Account = session.Account,
			LoginAtUtc = session.CreatedAtUtc,
			AccessTokenExpiresAtUtc = session.AccessTokenExpiresAtUtc
		});
	}

	[HttpGet("validate")]
	public ActionResult<ValidateSessionResponse> Validate()
	{
		if (!TryGetBearerToken(out var accessToken))
		{
			return Ok(new ValidateSessionResponse { IsValid = false });
		}

		if (!InMemorySessionStore.TryGetByAccessToken(accessToken, out var session))
		{
			return Ok(new ValidateSessionResponse { IsValid = false });
		}

		return Ok(new ValidateSessionResponse
		{
			IsValid = true,
			Account = session.Account,
			AccessTokenExpiresAtUtc = session.AccessTokenExpiresAtUtc
		});
	}

	private bool TryGetBearerToken(out string accessToken)
	{
		accessToken = string.Empty;
		var header = Request.Headers.Authorization.ToString();
		const string prefix = "Bearer ";

		if (!header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
		{
			return false;
		}

		accessToken = header[prefix.Length..].Trim();
		return !string.IsNullOrWhiteSpace(accessToken);
	}

	private static SessionTokenResponse ToTokenResponse(SessionState session)
	{
		return new SessionTokenResponse
		{
			Account = session.Account,
			AccessToken = session.AccessToken,
			RefreshToken = session.RefreshToken,
			AccessTokenExpiresAtUtc = session.AccessTokenExpiresAtUtc,
			RefreshTokenExpiresAtUtc = session.RefreshTokenExpiresAtUtc
		};
	}

}
