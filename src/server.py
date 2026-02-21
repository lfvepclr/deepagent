"""FastAPI 服务 - WebSocket 流式聊天 + REST API + 聊天记录持久化。"""

from __future__ import annotations

import warnings
warnings.filterwarnings("ignore", message=".*iscoroutinefunction.*deprecated.*", category=DeprecationWarning)
warnings.filterwarnings("ignore", message=".*Pydantic V1.*isn't compatible.*", category=UserWarning)

import json
import asyncio
import logging
from datetime import datetime
from pathlib import Path
from contextlib import asynccontextmanager
from threading import Lock
from typing import Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel

from config import settings
from agent import create_agent, _checkpointer
from memory.manager import get_memory_manager

# ── 日志配置 ────────────────────────────────────────────────

_LOG_DIR = Path(__file__).resolve().parents[1] / "data"
_LOG_FILE = _LOG_DIR / "server.log"

def _setup_logger():
    """配置结构化日志记录器。"""
    _LOG_DIR.mkdir(parents=True, exist_ok=True)
    
    logger = logging.getLogger("deepagent")
    logger.setLevel(logging.DEBUG)
    
    # 文件处理器
    file_handler = logging.FileHandler(_LOG_FILE, encoding="utf-8")
    file_handler.setLevel(logging.DEBUG)
    
    # 控制台处理器
    console_handler = logging.StreamHandler()
    console_handler.setLevel(logging.INFO)
    
    # 格式化器
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-8s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S"
    )
    file_handler.setFormatter(formatter)
    console_handler.setFormatter(formatter)
    
    logger.addHandler(file_handler)
    logger.addHandler(console_handler)
    
    return logger

_logger = _setup_logger()

def _log(level: str, event: str, **kwargs):
    """结构化日志记录。"""
    extra = " | ".join(f"{k}={v}" for k, v in kwargs.items()) if kwargs else ""
    msg = f"{event}" + (f" | {extra}" if extra else "")
    getattr(_logger, level.lower(), _logger.info)(msg)

# ── 聊天记录持久化 ────────────────────────────────────────

_HISTORY_DIR = Path(__file__).resolve().parents[1] / "data"
_HISTORY_FILE = _HISTORY_DIR / "chat_history.json"
_history_lock = Lock()


def _load_history() -> list[dict]:
    """从文件加载聊天记录。"""
    try:
        if _HISTORY_FILE.exists():
            return json.loads(_HISTORY_FILE.read_text("utf-8"))
    except Exception:
        pass
    return []


def _save_history(history: list[dict]) -> None:
    """保存聊天记录到文件。"""
    _HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    with _history_lock:
        _HISTORY_FILE.write_text(json.dumps(history, ensure_ascii=False, indent=2), "utf-8")


def _append_message(entry: dict) -> None:
    """追加一条记录并写回文件。"""
    history = _load_history()
    history.append(entry)
    # 保留最近 500 条
    if len(history) > 500:
        history = history[-500:]
    _save_history(history)


# 记忆相关工具名称，用于前端特殊展示
_MEMORY_TOOLS = {"search_memory", "save_memory", "list_memories", "delete_memory"}
_A2UI_TOOLS = {"render_ui", "render_mermaid", "render_code", "render_plantuml"}
_LOGIN_TOOLS = {"browser_login"}  # 需要人工介入的工具
_PLAN_TOOLS = {"write_todos"}  # 计划工具，前端特殊展示
_SUBAGENT_TOOLS = {"task"}  # 子代理工具
_HUMAN_IN_LOOP_TOOLS = {"ask_user"}  # Human-in-the-loop 交互工具
# 框架内置工具（FilesystemMiddleware + TodoListMiddleware + SubAgentMiddleware）
_FRAMEWORK_TOOLS = {"ls", "read_file", "write_file", "edit_file", "glob", "grep", "execute", "write_todos", "task"}

# ── 全局状态 ──────────────────────────────────────────────

_current_model: str = settings.default_model
_agents: dict[str, object] = {}
_THREAD_ID = "main"  # 固定 thread_id，单用户应用保持对话连续性
_checkpoint_seeded = False  # 标记是否已尝试种子会话历史

# Human-in-the-loop 等待状态
_pending_user_input: dict[str, asyncio.Future] = {}  # request_id -> Future

# ── 智能记忆管理器（Topic Markdown + Qdrant 向量）────────


def _get_memory_manager():
    """获取全局 MemoryManager 单例。"""
    return get_memory_manager()


def _get_agent(model_name: str | None = None):
    name = model_name or _current_model
    if name not in _agents:
        _agents[name] = create_agent(name)
    return _agents[name]


# ── FastAPI ───────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    _get_agent()
    yield

app = FastAPI(title="DeepAgent", version="0.1.0", lifespan=lifespan)

_static_dir = Path(__file__).resolve().parents[1] / "static"

if _static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(_static_dir)), name="static")


@app.get("/")
async def index():
    return FileResponse(str(_static_dir / "index.html"))


# ── REST API ──────────────────────────────────────────────

class ModelSwitchRequest(BaseModel):
    model: str


@app.get("/api/models")
async def list_models():
    return {
        "current": _current_model,
        "models": [
            {"name": m.name, "display_name": m.display_name}
            for m in settings.models
        ],
    }


@app.get("/api/models/dynamic")
async def list_models_dynamic():
    """从 Dashscope API 动态获取模型列表，并按前缀分组。"""
    import httpx
    
    base_url = settings.dashscope_base_url
    api_key = settings.dashscope_api_key
    
    if not api_key:
        return {"error": "未配置 DASHSCOPE_API_KEY", "models": []}
    
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.get(
                f"{base_url}/models",
                headers={"Authorization": f"Bearer {api_key}"}
            )
            resp.raise_for_status()
            data = resp.json()
        
        model_list = data.get("data", [])
        
        # 提取模型 ID 列表
        model_ids = [m.get("id", "") for m in model_list if m.get("id")]
        
        # 按前缀分组
        groups = {}
        for model_id in model_ids:
            # 提取前缀（第一个 - 或 / 之前的部分）
            if "/" in model_id:
                prefix = model_id.split("/")[0]
            elif "-" in model_id:
                prefix = model_id.split("-")[0]
            else:
                prefix = "other"
            
            if prefix not in groups:
                groups[prefix] = []
            groups[prefix].append(model_id)
        
        # 转换为列表格式
        result = []
        for prefix, models in sorted(groups.items()):
            # 去除 models 中每个元素的 / 及前面的部分
            cleaned_models = []
            seen = set()  # 去重
            for model_id in sorted(models):
                # 去除 / 及前面的部分
                if '/' in model_id:
                    cleaned_name = model_id.split('/', 1)[1]
                else:
                    cleaned_name = model_id
                # 去重
                if cleaned_name not in seen:
                    seen.add(cleaned_name)
                    cleaned_models.append(cleaned_name)
            
            result.append({
                "prefix": prefix,
                "models": cleaned_models
            })
        
        return {
            "current": _current_model,
            "groups": result,
            "total": len(model_ids)
        }
    
    except Exception as e:
        return {"error": str(e), "models": []}


@app.post("/api/models/switch")
async def switch_model(req: ModelSwitchRequest):
    global _current_model
    settings.get_model(req.model)
    _current_model = req.model
    return {"current": _current_model, "message": f"已切换到 {req.model}"}


@app.get("/api/memory")
async def memory_stats():
    mgr = _get_memory_manager()
    return mgr.count()


# ── 聊天记录 API ─────────────────────────────────────────

@app.get("/api/history")
async def get_history():
    """获取聊天记录。"""
    return {"messages": _load_history()}


@app.delete("/api/history")
async def clear_history():
    """清空聊天记录并重置会话上下文。"""
    # 先将未归档的对话写入 Qdrant 长期记忆
    try:
        import asyncio
        mgr = _get_memory_manager()
        # 在同步上下文中调用异步 flush
        loop = asyncio.get_event_loop()
        if loop.is_running():
            asyncio.ensure_future(mgr.flush())
        else:
            loop.run_until_complete(mgr.flush())
    except Exception:
        pass
    _save_history([])
    # 清除 checkpoint 内存状态
    global _checkpoint_seeded
    _checkpoint_seeded = False
    try:
        _checkpointer.storage.clear()
    except Exception:
        pass
    # 重置记忆管理器
    try:
        _get_memory_manager().clear()
    except Exception:
        pass
    # 重建 agent（清空缓存）
    _agents.clear()
    return {"message": "已清空"}


# ── WebSocket 聊天 ────────────────────────────────────────

@app.websocket("/ws/chat")
async def ws_chat(ws: WebSocket):
    await ws.accept()
    _log("info", "WS_CONNECT", path="/ws/chat")

    try:
        while True:
            data = await ws.receive_text()
            payload = json.loads(data)
            _log("debug", "WS_RECV", type=payload.get("type", "message"), data=str(payload)[:200])
            
            # 处理 Human-in-the-loop 用户回答
            if payload.get("type") == "user_input_response":
                request_id = payload.get("request_id", "")
                answer = payload.get("answer", "")
                _log("info", "USER_INPUT_RESPONSE", request_id=request_id, answer=answer[:100] if answer else "")
                if request_id in _pending_user_input:
                    future = _pending_user_input.pop(request_id)
                    if not future.done():
                        future.set_result(answer)
                continue
            
            user_msg = payload.get("message", "")
            model_name = payload.get("model") or _current_model
            _log("info", "CHAT_REQUEST", model=model_name, msg_len=len(user_msg), msg_preview=user_msg[:100])

            if not user_msg:
                await ws.send_text(json.dumps({"type": "error", "content": "消息不能为空"}))
                continue

            agent = _get_agent(model_name)

            # 保存用户消息
            _append_message({"role": "user", "text": user_msg})

            await ws.send_text(json.dumps({"type": "start", "thread_id": _THREAD_ID}))

            # 自动回忆：通过 MemoryManager 语义检索相关长期记忆
            memory_context = ""
            try:
                mgr = _get_memory_manager()
                memory_context = mgr.recall(query=user_msg, top_k=3)
            except Exception:
                pass

            try:
                full_response = ""
                full_thinking = ""
                tool_records: list[dict] = []
                segments: list[dict] = []   # 有序段落：text / tool / a2ui
                _seg_text = ""              # 当前文本累加器
                
                # Subagent 事件收集：跟踪当前活跃的 subagent 及其内部事件
                _active_subagent_idx: int = -1  # 当前活跃 subagent 在 tool_records 中的索引
                _subagent_run_ids: set[str] = set()  # subagent 相关的 run_id 集合
                
                # 构建消息：用户消息 + 可选的记忆上下文
                user_content = user_msg
                if memory_context:
                    user_content = user_msg + memory_context

                # 检查 checkpoint 是否为空（首次启动/迁移），若空则从 chat_history.json 注入近期对话
                global _checkpoint_seeded
                history_messages = []
                if not _checkpoint_seeded:
                    _checkpoint_seeded = True
                    try:
                        existing = _checkpointer.get({"configurable": {"thread_id": _THREAD_ID}})
                        if existing is None:
                            # Checkpoint 为空，注入近期对话作为上下文
                            recent = _load_history()[-20:]  # 最近 20 条
                            for entry in recent:
                                if entry.get("role") == "user" and entry.get("text"):
                                    history_messages.append({"role": "user", "content": entry["text"]})
                                elif entry.get("role") == "assistant" and entry.get("text"):
                                    # 只注入纯文本回复（不含工具调用细节）
                                    text = entry["text"].strip()
                                    if text and not text.startswith("Agent 执行出错"):
                                        history_messages.append({"role": "assistant", "content": text})
                    except Exception:
                        pass

                messages = history_messages + [{"role": "user", "content": user_content}]
                input_data = {"messages": messages}
                config = {
                    "configurable": {"thread_id": _THREAD_ID},
                    "recursion_limit": 1000,
                }

                async for event in agent.astream_events(
                    input_data, config=config, version="v2"
                ):
                    kind = event.get("event", "")

                    if kind == "on_chat_model_stream":
                        run_id = event.get("run_id", "")
                        parent_run_id = event.get("parent_run_id", "")
                        # 检查是否是 subagent 内部的流式输出
                        is_inside_subagent = parent_run_id in _subagent_run_ids or run_id in _subagent_run_ids
                        
                        chunk = event.get("data", {}).get("chunk")
                        if chunk and hasattr(chunk, "content") and chunk.content:
                            content = chunk.content
                            if isinstance(content, str):
                                if is_inside_subagent and _active_subagent_idx >= 0:
                                    # subagent 的文本输出，暂不累加到主响应
                                    pass
                                else:
                                    full_response += content
                                    _seg_text += content
                                    await ws.send_text(json.dumps({
                                        "type": "stream",
                                        "content": content,
                                    }))
                            elif isinstance(content, list):
                                for block in content:
                                    if isinstance(block, dict):
                                        if block.get("type") == "thinking":
                                            t = block.get("thinking", "")
                                            if is_inside_subagent and _active_subagent_idx >= 0:
                                                # subagent 的思考过程，收集到 subagent 记录中
                                                tool_records[_active_subagent_idx]["subagent_thinking"] = tool_records[_active_subagent_idx].get("subagent_thinking", "") + t
                                                await ws.send_text(json.dumps({
                                                    "type": "subagent_thinking",
                                                    "content": t,
                                                    "subagent_idx": _active_subagent_idx,
                                                }))
                                            else:
                                                full_thinking += t
                                                await ws.send_text(json.dumps({
                                                    "type": "thinking",
                                                    "content": t,
                                                }))
                                        elif block.get("type") == "text":
                                            t = block.get("text", "")
                                            if t:
                                                if is_inside_subagent and _active_subagent_idx >= 0:
                                                    # subagent 的文本输出，暂不累加到主响应
                                                    pass
                                                else:
                                                    full_response += t
                                                    _seg_text += t
                                                    await ws.send_text(json.dumps({
                                                        "type": "stream",
                                                        "content": t,
                                                    }))

                        if chunk and hasattr(chunk, "additional_kwargs"):
                            t = chunk.additional_kwargs.get("thinking", "")
                            if t:
                                if is_inside_subagent and _active_subagent_idx >= 0:
                                    # subagent 的思考过程
                                    tool_records[_active_subagent_idx]["subagent_thinking"] = tool_records[_active_subagent_idx].get("subagent_thinking", "") + t
                                    await ws.send_text(json.dumps({
                                        "type": "subagent_thinking",
                                        "content": t,
                                        "subagent_idx": _active_subagent_idx,
                                    }))
                                else:
                                    full_thinking += t
                                    await ws.send_text(json.dumps({
                                        "type": "thinking",
                                        "content": t,
                                    }))

                    elif kind == "on_tool_start":
                        tool_name = event.get("name", "unknown")
                        tool_input = str(event.get("data", {}).get("input", {}))[:500]
                        run_id = event.get("run_id", "")
                        parent_run_id = event.get("parent_run_id", "")
                        is_memory = tool_name in _MEMORY_TOOLS
                        is_a2ui = tool_name in _A2UI_TOOLS
                        is_plan = tool_name in _PLAN_TOOLS
                        is_subagent = tool_name in _SUBAGENT_TOOLS
                        
                        # 检查是否是 subagent 内部的工具调用
                        is_inside_subagent = parent_run_id in _subagent_run_ids or run_id in _subagent_run_ids
                        
                        _log("info", "TOOL_START", tool=tool_name, input_len=len(tool_input), input_preview=tool_input[:150], is_inside_subagent=is_inside_subagent)
                        
                        if is_inside_subagent and _active_subagent_idx >= 0:
                            # 这是 subagent 内部的工具调用，添加到 subagent 的 tools 列表
                            subagent_tool = {
                                "name": tool_name,
                                "input": tool_input,
                                "output": "",
                                "run_id": run_id,
                            }
                            if "subagent_tools" not in tool_records[_active_subagent_idx]:
                                tool_records[_active_subagent_idx]["subagent_tools"] = []
                            tool_records[_active_subagent_idx]["subagent_tools"].append(subagent_tool)
                            # 发送 subagent 内部工具开始事件
                            await ws.send_text(json.dumps({
                                "type": "subagent_tool_start",
                                "tool": tool_name,
                                "input": tool_input,
                                "subagent_idx": _active_subagent_idx,
                            }))
                        else:
                            # 主 agent 的工具调用
                            tool_records.append({
                                "name": tool_name,
                                "input": tool_input,
                                "output": "",
                                "is_memory": is_memory,
                                "is_a2ui": is_a2ui,
                                "is_subagent": is_subagent,
                                "run_id": run_id,
                            })
                            
                            # 如果是 subagent 工具，记录其 run_id 并初始化内部事件收集
                            if is_subagent:
                                _active_subagent_idx = len(tool_records) - 1
                                _subagent_run_ids.add(run_id)
                                tool_records[_active_subagent_idx]["subagent_tools"] = []
                                tool_records[_active_subagent_idx]["subagent_thinking"] = ""
                        # 所有非 A2UI 工具都截断文本段落（包括 memory/subagent）
                        if not is_a2ui and _seg_text:
                            segments.append({"t": "text", "c": _seg_text})
                            _seg_text = ""
                        if not is_a2ui:
                            if is_memory:
                                event_type = "memory_start"
                            elif is_subagent:
                                event_type = "subagent_start"
                            elif is_plan:
                                event_type = "plan_start"
                            else:
                                event_type = "tool_start"
                            await ws.send_text(json.dumps({
                                "type": event_type,
                                "tool": tool_name,
                                "input": tool_input,
                            }))
                            # 人工登录工具：额外发送前端提示事件
                            if tool_name in _LOGIN_TOOLS:
                                await ws.send_text(json.dumps({
                                    "type": "login_prompt",
                                    "tool": tool_name,
                                    "message": "🔑 已打开浏览器窗口，请在弹出的浏览器中完成登录操作…",
                                }))

                    elif kind == "on_tool_end":
                        tool_name = event.get("name", "unknown")
                        run_id = event.get("run_id", "")
                        parent_run_id = event.get("parent_run_id", "")
                        raw_output = event.get("data", {}).get("output", "")
                        # 正确提取 ToolMessage 的 content（而非 str(ToolMessage)）
                        if hasattr(raw_output, "content"):
                            tool_output = str(raw_output.content)[:8000]
                        else:
                            tool_output = str(raw_output)[:8000]
                        
                        is_memory = tool_name in _MEMORY_TOOLS
                        is_a2ui = tool_name in _A2UI_TOOLS
                        is_subagent = tool_name in _SUBAGENT_TOOLS
                        is_human_in_loop = tool_name in _HUMAN_IN_LOOP_TOOLS
                        
                        # 检查是否是 subagent 内部的工具调用结束
                        is_inside_subagent = (parent_run_id in _subagent_run_ids or run_id in _subagent_run_ids) and not is_subagent
                        
                        _log("info", "TOOL_END", tool=tool_name, output_len=len(tool_output), output_preview=tool_output[:150], is_inside_subagent=is_inside_subagent)
                        
                        if is_inside_subagent and _active_subagent_idx >= 0:
                            # 这是 subagent 内部的工具调用结束，更新 subagent 的 tools 列表
                            subagent_tools = tool_records[_active_subagent_idx].get("subagent_tools", [])
                            for st in reversed(subagent_tools):
                                if st["name"] == tool_name and not st.get("output"):
                                    st["output"] = tool_output[:2000]
                                    break
                            # 发送 subagent 内部工具结束事件
                            await ws.send_text(json.dumps({
                                "type": "subagent_tool_end",
                                "tool": tool_name,
                                "output": tool_output[:500],
                                "subagent_idx": _active_subagent_idx,
                            }))
                            continue  # 跳过主 agent 的处理逻辑
                        
                        tool_idx = -1
                        for i in range(len(tool_records) - 1, -1, -1):
                            if tool_records[i]["name"] == tool_name and not tool_records[i]["output"]:
                                tool_records[i]["output"] = tool_output
                                tool_idx = i
                                break
                        
                        # 如果是 subagent 工具结束，清理状态
                        if is_subagent and tool_idx >= 0:
                            # 检查是否是当前活跃的 subagent
                            if tool_idx == _active_subagent_idx:
                                _active_subagent_idx = -1
                                # 从 run_ids 中移除（可选，保留也可以）
                        
                        # Human-in-the-loop 交互工具特殊处理
                        if is_human_in_loop:
                            try:
                                input_data = json.loads(tool_output)
                                if isinstance(input_data, dict) and input_data.get("__user_input__"):
                                    if tool_idx >= 0:
                                        segments.append({"t": "user_input", "i": tool_idx})
                                    # 发送交互请求到前端
                                    await ws.send_text(json.dumps({
                                        "type": "user_input_request",
                                        "request_id": input_data.get("request_id", ""),
                                        "question": input_data.get("question", ""),
                                        "options": input_data.get("options", []),
                                        "multi_select": input_data.get("multi_select", False),
                                        "allow_custom": input_data.get("allow_custom", True),
                                        "context": input_data.get("context", ""),
                                    }))
                            except (json.JSONDecodeError, TypeError):
                                pass
                        elif is_a2ui:
                            if tool_idx >= 0:
                                segments.append({"t": "a2ui", "i": tool_idx})
                            try:
                                a2ui_data = json.loads(tool_output)
                                if isinstance(a2ui_data, dict) and a2ui_data.get("__a2ui__"):
                                    await ws.send_text(json.dumps({
                                        "type": "a2ui_render",
                                        "title": a2ui_data.get("title", ""),
                                        "components": a2ui_data.get("components", []),
                                    }))
                            except (json.JSONDecodeError, TypeError):
                                pass
                        elif is_memory:
                            # memory 工具也参与 segments 混排
                            if tool_idx >= 0:
                                segments.append({"t": "memory", "i": tool_idx})
                            await ws.send_text(json.dumps({
                                "type": "memory_end",
                                "tool": tool_name,
                                "output": tool_output[:1000],
                            }))
                        elif is_subagent:
                            # subagent 工具参与 segments 混排
                            if tool_idx >= 0:
                                segments.append({"t": "subagent", "i": tool_idx})
                            await ws.send_text(json.dumps({
                                "type": "subagent_end",
                                "tool": tool_name,
                                "output": tool_output[:1000],
                            }))
                        else:
                            is_plan = tool_name in _PLAN_TOOLS
                            if tool_idx >= 0:
                                segments.append({"t": "tool", "i": tool_idx})
                            event_type = "plan_end" if is_plan else "tool_end"
                            await ws.send_text(json.dumps({
                                "type": event_type,
                                "tool": tool_name,
                                "output": tool_output[:1000],
                            }))

                # 收尾：剩余文本写入段落
                if _seg_text:
                    segments.append({"t": "text", "c": _seg_text})

                _log("info", "CHAT_COMPLETE", response_len=len(full_response), tools_count=len(tool_records), segments_count=len(segments))

                # 保存 assistant 消息（只在有实际内容时保存，避免空消息）
                has_content = bool(full_response.strip()) or bool(tool_records) or bool(full_thinking.strip())
                if has_content:
                    _append_message({
                        "role": "assistant",
                        "text": full_response,
                        "thinking": full_thinking,
                        "tools": tool_records,
                        "segments": segments,
                    })
                else:
                    _log("warning", "SKIP_EMPTY_MESSAGE", reason="no content, tools, or thinking")

                # 智能归档到长期记忆（LLM 摘要 + 主题分类 + 记忆演化）
                try:
                    mgr = _get_memory_manager()
                    mgr.add_turn(
                        user_msg=user_msg,
                        assistant_text=full_response,
                        tools=tool_records,
                    )
                    if mgr.should_archive():
                        import asyncio
                        asyncio.ensure_future(mgr.archive())
                except Exception:
                    pass

                await ws.send_text(json.dumps({
                    "type": "done",
                    "content": full_response,
                }))
                _log("info", "WS_SEND", type="done", content_len=len(full_response))

            except Exception as e:
                _log("error", "AGENT_ERROR", error=str(e))
                _append_message({
                    "role": "assistant",
                    "text": f"Agent 执行出错: {e}",
                    "thinking": "",
                    "tools": [],
                })
                await ws.send_text(json.dumps({
                    "type": "error",
                    "content": f"Agent 执行出错: {e}",
                }))

    except WebSocketDisconnect:
        _log("info", "WS_DISCONNECT", path="/ws/chat")
    except Exception as e:
        _log("error", "WS_ERROR", error=str(e))


# ── 启动入口 ──────────────────────────────────────────────

def main():
    import uvicorn
    uvicorn.run(
        "server:app",
        host=settings.server_host,
        port=settings.server_port,
        reload=False,
    )
