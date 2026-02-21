"""钉钉机器人模块 - Stream 模式接入，集成 DeepAgent。

使用钉钉 Stream SDK 接收消息，调用 Agent 处理后回复。

配置方式：
1. 在 .env 中设置 DINGTALK_APP_KEY 和 DINGTALK_APP_SECRET
2. 运行 `uv run python main.py dingtalk` 启动钉钉机器人

参考文档：
- https://github.com/open-dingtalk/dingtalk-stream-sdk-python
- https://open.dingtalk.com/document/resourcedownload/Introduction-to-stream-mode
"""

from __future__ import annotations

import logging
import asyncio
from typing import Optional

import dingtalk_stream
from dingtalk_stream import AckMessage, CallbackMessage, ChatbotMessage, ChatbotHandler

from config import settings
from agent import create_agent
from memory.manager import get_memory_manager

# ── 日志配置 ────────────────────────────────────────────────

logger = logging.getLogger("dingtalk_bot")


def setup_logger(level: int = logging.INFO) -> None:
    """配置钉钉机器人日志。"""
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter("%(asctime)s [%(name)s] %(levelname)s: %(message)s")
    )
    logger.addHandler(handler)
    logger.setLevel(level)


# ── 全局 Agent 实例 ─────────────────────────────────────────

_agent: Optional[object] = None
_THREAD_PREFIX = "dingtalk_"  # 钉钉对话使用独立的 thread 前缀


def _get_agent():
    """获取或创建 Agent 实例。"""
    global _agent
    if _agent is None:
        _agent = create_agent(settings.default_model)
        logger.info(f"Agent 已创建，使用模型: {settings.default_model}")
    return _agent


# ── 钉钉消息处理器 ──────────────────────────────────────────

class DeepAgentBotHandler(ChatbotHandler):
    """DeepAgent 钉钉机器人消息处理器。
    
    接收钉钉用户消息，调用 Agent 处理后回复。
    支持：
    - 单聊消息
    - 群聊 @机器人 消息
    - 自动注入长期记忆上下文
    """

    def __init__(self):
        super(ChatbotHandler, self).__init__()
        self.logger = logger

    async def process(self, callback: CallbackMessage) -> tuple[str, str]:
        """处理钉钉机器人消息。
        
        Args:
            callback: 钉钉回调消息
            
        Returns:
            (状态码, 状态消息) 元组
        """
        try:
            incoming = ChatbotMessage.from_dict(callback.data)
            user_msg = incoming.text.content.strip() if incoming.text else ""
            
            if not user_msg:
                self.logger.warning("收到空消息，忽略")
                return AckMessage.STATUS_OK, "OK"
            
            # 获取会话标识（用于区分不同用户/群的对话上下文）
            sender_id = incoming.sender_id or "unknown"
            conversation_id = incoming.conversation_id or sender_id
            thread_id = f"{_THREAD_PREFIX}{conversation_id}"
            
            self.logger.info(f"收到消息 [{sender_id}]: {user_msg[:50]}...")
            
            # 调用 Agent 处理消息
            response = await self._process_with_agent(user_msg, thread_id)
            
            # 回复消息
            self.reply_text(response, incoming)
            self.logger.info(f"已回复 [{sender_id}]: {response[:50]}...")
            
            return AckMessage.STATUS_OK, "OK"
            
        except Exception as e:
            self.logger.error(f"处理消息失败: {e}", exc_info=True)
            # 尝试回复错误信息
            try:
                self.reply_text(f"处理消息时出错: {e}", incoming)
            except Exception:
                pass
            return AckMessage.STATUS_SYSTEM_EXCEPTION, str(e)

    async def _process_with_agent(self, user_msg: str, thread_id: str) -> str:
        """使用 Agent 处理用户消息。
        
        Args:
            user_msg: 用户消息内容
            thread_id: 会话线程 ID
            
        Returns:
            Agent 的回复文本
        """
        agent = _get_agent()
        
        # 自动回忆：通过 MemoryManager 语义检索相关长期记忆
        memory_context = ""
        try:
            mgr = get_memory_manager()
            memory_context = mgr.recall(query=user_msg, top_k=3)
        except Exception as e:
            self.logger.warning(f"记忆检索失败: {e}")
        
        # 构建消息
        user_content = user_msg
        if memory_context:
            user_content = user_msg + memory_context
        
        messages = [{"role": "user", "content": user_content}]
        input_data = {"messages": messages}
        config = {
            "configurable": {"thread_id": thread_id},
            "recursion_limit": 100,  # 钉钉场景限制递归深度
        }
        
        # 流式调用 Agent，收集完整回复
        full_response = ""
        tool_records: list[dict] = []
        
        async for event in agent.astream_events(input_data, config=config, version="v2"):
            kind = event.get("event", "")
            
            if kind == "on_chat_model_stream":
                chunk = event.get("data", {}).get("chunk")
                if chunk and hasattr(chunk, "content") and chunk.content:
                    content = chunk.content
                    if isinstance(content, str):
                        full_response += content
                    elif isinstance(content, list):
                        for block in content:
                            if isinstance(block, dict) and block.get("type") == "text":
                                full_response += block.get("text", "")
            
            elif kind == "on_tool_start":
                tool_name = event.get("name", "unknown")
                tool_input = str(event.get("data", {}).get("input", {}))[:200]
                tool_records.append({
                    "name": tool_name,
                    "input": tool_input,
                    "output": "",
                })
            
            elif kind == "on_tool_end":
                tool_name = event.get("name", "unknown")
                raw_output = event.get("data", {}).get("output", "")
                if hasattr(raw_output, "content"):
                    tool_output = str(raw_output.content)[:500]
                else:
                    tool_output = str(raw_output)[:500]
                # 更新最后一个匹配的工具记录
                for i in range(len(tool_records) - 1, -1, -1):
                    if tool_records[i]["name"] == tool_name and not tool_records[i]["output"]:
                        tool_records[i]["output"] = tool_output
                        break
        
        # 智能归档到长期记忆
        try:
            mgr = get_memory_manager()
            mgr.add_turn(
                user_msg=user_msg,
                assistant_text=full_response,
                tools=tool_records,
            )
            if mgr.should_archive():
                asyncio.ensure_future(mgr.archive())
        except Exception as e:
            self.logger.warning(f"记忆归档失败: {e}")
        
        # 如果回复为空，返回默认消息
        if not full_response.strip():
            full_response = "抱歉，我暂时无法处理您的请求。"
        
        return full_response.strip()


# ── 启动函数 ────────────────────────────────────────────────

def start_dingtalk_bot() -> None:
    """启动钉钉机器人（Stream 模式）。
    
    从配置读取 app_key 和 app_secret，注册消息处理器后持续运行。
    """
    setup_logger()
    
    app_key = settings.dingtalk_app_key
    app_secret = settings.dingtalk_app_secret
    
    if not app_key or not app_secret:
        logger.error(
            "钉钉配置缺失！请在 .env 中设置 DINGTALK_APP_KEY 和 DINGTALK_APP_SECRET\n"
            "获取方式：https://open-dev.dingtalk.com 创建应用"
        )
        return
    
    logger.info("正在启动钉钉机器人...")
    logger.info(f"App Key: {app_key[:8]}***")
    
    # 创建凭证
    credential = dingtalk_stream.Credential(app_key, app_secret)
    
    # 创建 Stream 客户端
    client = dingtalk_stream.DingTalkStreamClient(credential)
    
    # 注册消息处理器
    client.register_callback_handler(
        ChatbotMessage.TOPIC,
        DeepAgentBotHandler()
    )
    
    logger.info("钉钉机器人已启动，等待消息...")
    
    # 持续运行
    client.start_forever()


async def start_dingtalk_bot_async() -> None:
    """异步启动钉钉机器人（可与其他服务并行）。
    
    使用 client.start() 而非 start_forever()，便于集成到现有 asyncio 事件循环。
    """
    setup_logger()
    
    app_key = settings.dingtalk_app_key
    app_secret = settings.dingtalk_app_secret
    
    if not app_key or not app_secret:
        logger.error("钉钉配置缺失！")
        return
    
    logger.info("正在启动钉钉机器人（异步模式）...")
    
    credential = dingtalk_stream.Credential(app_key, app_secret)
    client = dingtalk_stream.DingTalkStreamClient(credential)
    client.register_callback_handler(
        ChatbotMessage.TOPIC,
        DeepAgentBotHandler()
    )
    
    logger.info("钉钉机器人已启动")
    
    # 异步启动，需要外部处理重连
    while True:
        try:
            await client.start()
        except Exception as e:
            logger.warning(f"连接断开，5秒后重试: {e}")
            await asyncio.sleep(5)


if __name__ == "__main__":
    start_dingtalk_bot()
