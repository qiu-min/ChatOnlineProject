using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.Authorization;
using CustomerService.Api.Hubs;
using CustomerService.Api.Models;
using CustomerService.Api.Services;

namespace CustomerService.Api.Controllers;

//调用流程：用户打开聊天页，先调用GetCurrentConversation接口获取当前会话，如果没有会话则调用CreateConversation接口创建新会话，
//创建时需要提供初始消息内容。若有会话则调用GetMessages接口直接显示会话内容，用户输入消息后调用SendMessage接口发送消息。
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ChatController : ControllerBase
{
	private const string ConversationIdRequiredMessage = "conversationId不能为空";
	private const string CustomerAccountRequiredMessage = "CustomerAccount不能为空";
	private const string InitialMessageRequiredMessage = "InitialMessage不能为空";
	private const string SenderAccountRequiredMessage = "SenderAccount不能为空";
	private const string ContentRequiredMessage = "Content不能为空";
	private const string CustomerAccountQueryRequiredMessage = "customerAccount不能为空";
	private const string ScoreRangeMessage = "Score必须在1到5之间";
	private const string CommentRequiredMessage = "Comment不能为空";

	private readonly IHubContext<ChatHub> _hubContext;
	private readonly IJwtTokenService _jwtTokenService;

	public ChatController(IHubContext<ChatHub> hubContext, IJwtTokenService jwtTokenService)
	{
		_hubContext = hubContext;
		_jwtTokenService = jwtTokenService;
	}

	[AllowAnonymous]
	[HttpPost("auth/token")]
	public ActionResult<IssueTokenResponse> IssueToken([FromBody] IssueTokenRequest request)
	{
		var role = (request.Role ?? string.Empty).Trim().ToLowerInvariant();
		if (role != "customer" && role != "agent")
		{
			return BadRequest("Role must be customer or agent");
		}

		var account = string.IsNullOrWhiteSpace(request.Account)
			? role == "customer"
				? request.CustomerAccount
				: request.ServiceAgentAccount
			: request.Account;

		if (string.IsNullOrWhiteSpace(account))
		{
			return BadRequest("Account is required");
		}

		var response = _jwtTokenService.CreateToken(account.Trim(), role);
		return Ok(response);
	}

	/// <summary>
	/// 创建会话接口，提供客户账号、初始消息内容、可选的
	/// 服务代理账号和业务类型参数，返回创建的会话信息
	/// </summary>
	[HttpPost("conversations")]
	public async Task<ActionResult<CreateConversationResponse>> CreateConversation([FromBody] CreateConversationRequest request)
	{
		if (string.IsNullOrWhiteSpace(request.CustomerAccount))
		{
			return BadRequest(CustomerAccountRequiredMessage);
		}
		if (string.IsNullOrWhiteSpace(request.InitialMessage))
		{
			return BadRequest(InitialMessageRequiredMessage);
		}
		var conversation = InMemoryConversationStore.Create(
			request.CustomerAccount,
			request.ServiceAgentAccount,
			request.InitialMessage
		);

		// 实时通知：新会话创建，通知客服端有新的排队会话
		await _hubContext.Clients.All.SendAsync("ConversationCreated", conversation);

		return Created($"/api/chat/conversations/{conversation.ConversationId}", conversation);
	}

	/// <summary>
	/// 获取当前会话接口，查询条件为客户账号，返回当前正在排队、活跃或待评价的会话（如果有多个则返回最新的一个）
	/// </summary>
	[HttpGet("conversations/current")]
	public ActionResult<CreateConversationResponse> GetCurrentConversation([FromQuery] string customerAccount)
	{
		if (string.IsNullOrWhiteSpace(customerAccount))
		{
			return BadRequest(CustomerAccountQueryRequiredMessage);
		}

		var conversation = InMemoryConversationStore.GetCurrent(customerAccount);
		if (conversation is null)
		{
			return NotFound("当前没有可用会话");
		}

		return Ok(conversation);
	}

	/// <summary>
	/// 获取会话列表接口。all=true 时返回所有活跃会话（Queued/Active/WaitingEvaluation），
	/// 否则只返回排队中的会话。serviceAgentAccount 可选过滤。
	/// </summary>
	[HttpGet("conversations/queue")]
	public ActionResult<IReadOnlyList<CreateConversationResponse>> GetQueue([FromQuery] string? serviceAgentAccount, [FromQuery] bool all = false)
	{
		var conversations = all
			? InMemoryConversationStore.GetAll(serviceAgentAccount)
			: InMemoryConversationStore.GetQueue(serviceAgentAccount);
		return Ok(conversations);
	}

	/// 分配会话接口，提供会话ID和服务代理账号参数，将指定会话分配给指定服务代理，返回分配后的会话信息
	[HttpPost("conversations/{conversationId}/assign")]
	public async Task<ActionResult<CreateConversationResponse>> AssignConversation(string conversationId, [FromBody] AssignConversationRequest request)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (!InMemoryConversationStore.TryAssign(conversationId, request.ServiceAgentAccount ?? string.Empty, out var conversation, out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "分配会话失败");
		}

		// 实时通知：会话已分配，通知会话组中的所有连接
		await ChatHub.NotifyConversation(_hubContext, conversationId, "ConversationAssigned", conversation!);

		return Ok(conversation);
	}

	/// 关闭会话接口，提供会话ID和操作人账号参数，关闭指定会话，返回关闭后的会话信息
	[HttpPost("conversations/{conversationId}/close")]
	public async Task<ActionResult<CreateConversationResponse>> CloseConversation(string conversationId, [FromBody] CloseConversationRequest request)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (!InMemoryConversationStore.TryClose(conversationId, request.OperatorAccount ?? string.Empty, out var conversation, out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "关闭会话失败");
		}

		// 实时通知：会话已关闭
		await ChatHub.NotifyConversation(_hubContext, conversationId, "ConversationClosed", conversation!);

		return Ok(conversation);
	}

	/// <summary>
	/// 评价会话接口，提供会话ID、客户账号、评分和评价内容参数，对指定会话进行评价，返回评价结果
	/// </summary>
	[HttpPost("conversations/{conversationId}/evaluation")]
	public async Task<ActionResult<ConversationEvaluationResponse>> EvaluateConversation(string conversationId, [FromBody] EvaluateConversationRequest request)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (string.IsNullOrWhiteSpace(request.CustomerAccount))
		{
			return BadRequest(CustomerAccountRequiredMessage);
		}

		if (request.Score < 1 || request.Score > 5)
		{
			return BadRequest(ScoreRangeMessage);
		}

		if (string.IsNullOrWhiteSpace(request.Comment))
		{
			return BadRequest(CommentRequiredMessage);
		}

		if (!InMemoryConversationStore.TryEvaluate(
			conversationId,
			request.CustomerAccount,
			request.Score,
			request.Comment,
			out var evaluation,
			out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "评价失败");
		}

		// 实时通知：会话已评价
		await ChatHub.NotifyConversation(_hubContext, conversationId, "ConversationEvaluated", evaluation!);

		return Ok(evaluation);
	}

	/// 获取会话评价接口，查询条件为会话ID，返回指定会话的评价结果
	[HttpGet("conversations/{conversationId}/evaluation")]
	public ActionResult<ConversationEvaluationResponse> GetConversationEvaluation(string conversationId)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (!InMemoryConversationStore.TryGetEvaluation(conversationId, out var evaluation, out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "获取评价失败");
		}

		return Ok(evaluation);
	}

	/// <summary>
	/// 发送消息接口，提供会话ID、发送人账号和消息内容参数，在指定会话中发送消息，返回发送的消息信息
	/// 注意：通过此 REST 接口发送的消息也会通过 SignalR 实时广播
	/// </summary>
	[HttpPost("conversations/{conversationId}/messages")]
	public async Task<ActionResult<ConversationMessageResponse>> SendMessage([FromRoute] string conversationId, [FromBody] SendMessageRequest request)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (string.IsNullOrWhiteSpace(request.SenderAccount))
		{
			return BadRequest(SenderAccountRequiredMessage);
		}

		if (string.IsNullOrWhiteSpace(request.Content))
		{
			return BadRequest(ContentRequiredMessage);
		}

		if (!InMemoryConversationStore.AddMessage(conversationId, request.SenderAccount, request.Content, out var message, out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "发送消息失败");
		}

		// 实时广播消息到会话组
		await ChatHub.NotifyConversation(_hubContext, conversationId, "ReceiveMessage", message!);

		return Ok(message);
	}

	/// <summary>
	/// 获取消息列表接口，查询条件为会话ID，返回指定会话的
	/// 消息列表，按照消息创建时间升序排序
	/// </summary>
	[HttpGet("conversations/{conversationId}/messages")]
	public ActionResult<IReadOnlyList<ConversationMessageResponse>> GetMessages([FromRoute] string conversationId)
	{
		if (string.IsNullOrWhiteSpace(conversationId))
		{
			return BadRequest(ConversationIdRequiredMessage);
		}

		if (!InMemoryConversationStore.TryGetMessages(conversationId, out var messages, out var error))
		{
			if (string.Equals(error, InMemoryConversationStore.ConversationNotFoundError, StringComparison.Ordinal))
			{
				return NotFound(error);
			}

			return Conflict(error ?? "获取消息失败");
		}

		return Ok(messages);
	}

}
