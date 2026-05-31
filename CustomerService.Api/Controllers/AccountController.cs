using Microsoft.AspNetCore.Mvc;
using CustomerService.Api.Models;
using CustomerService.Api.Services;

namespace CustomerService.Api.Controllers;
/// <summary>
/// 账号管理控制器，提供登录、注册等功能
/// </summary>
[ApiController]
[Route("api/[controller]")]
public class AccountController : ControllerBase
{
	private static readonly Dictionary<string, string> Accounts = new(StringComparer.OrdinalIgnoreCase)
	{
		["admin"] = "123456"
	};

	[HttpPost("login")]
	public ActionResult<LoginResponse> Login([FromBody] LoginRequest request)
	{
		if (string.IsNullOrWhiteSpace(request.Account) || string.IsNullOrWhiteSpace(request.Password))
		{
			return BadRequest("账号和密码不能为空");
		}

		if (!Accounts.TryGetValue(request.Account, out var savedPassword) || savedPassword != request.Password)
		{
			return Unauthorized("账号或密码错误");
		}

		var session = InMemorySessionStore.CreateSession(request.Account);

		return Ok(new LoginResponse
		{
			Account = request.Account,
			AccessToken = session.AccessToken,
			RefreshToken = session.RefreshToken,
			AccessTokenExpiresAtUtc = session.AccessTokenExpiresAtUtc,
			RefreshTokenExpiresAtUtc = session.RefreshTokenExpiresAtUtc
		});
	}

	[HttpPost("register")]
	public ActionResult<RegisterResponse> Register([FromBody] RegisterRequest request)
	{
		if (string.IsNullOrWhiteSpace(request.Account) || string.IsNullOrWhiteSpace(request.Password))
		{
			return BadRequest("账号和密码不能为空");
		}

		if (request.Password.Length < 6)
		{
			return BadRequest("密码长度不能小于6位");
		}

		if (Accounts.ContainsKey(request.Account))
		{
			return Conflict("账号已存在");
		}

		Accounts[request.Account] = request.Password;

		return Created($"/api/account/{request.Account}", new RegisterResponse
		{
			Account = request.Account,
			Message = "注册成功"
		});
	}
    
}

