"""Agent 核心 - 使用 deepagents 创建 AI Agent，集成所有工具。"""

from __future__ import annotations

from pathlib import Path

from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import MemorySaver
from deepagents import create_deep_agent
from deepagents.backends import FilesystemBackend

from config import settings, ModelConfig
from tools.shell import run_shell
from tools.search import web_search, web_news
from tools.browser import (
    browse_webpage, screenshot_webpage, click_and_extract,
    browser_login, browser_clear_session, browser_session_info,
)
from tools.memory_tools import save_memory, search_memory, list_memories, delete_memory
from tools.a2ui import render_ui, render_mermaid, render_code, ask_user, render_plantuml
from tools.computer_tools import COMPUTER_TOOLS


# ── Prompt 配置文件（根目录 prompts/）───────────────────────
_PROJECT_ROOT = Path(__file__).resolve().parents[1]
_PROMPTS_DIR = _PROJECT_ROOT / "prompts"

def _load_prompt(filename: str) -> str:
    """从 prompts/ 目录加载 prompt 文件。"""
    path = _PROMPTS_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Prompt 文件不存在: {path}")
    return path.read_text(encoding="utf-8").strip()

SYSTEM_PROMPT = _load_prompt("agent.md")


# ── Skills 目录 ─────────────────────────────────────────────
_SKILLS_DIR = str(Path(__file__).resolve().parent / "skills")


# ── 研究子代理 ───────────────────────────────────────────────
_research_subagent = {
    "name": "research-agent",
    "description": "用于深度网络搜索和信息收集。当需要搜索多个网页、对比信息、或进行深度调研时使用此代理。它会自动隔离搜索上下文，只返回精炼的结论。",
    "system_prompt": _load_prompt("subagent-research.md"),
    "tools": [web_search, web_news, browse_webpage, screenshot_webpage, click_and_extract],
}

# ── 电脑操作子代理 ───────────────────────────────────────────
_computer_subagent = {
    "name": "computer-operate",
    "description": "像人一样操作电脑（鼠标、键盘、窗口）。用于需要多应用联动的任务，如：运维操作、工单处理、表单填写、文件操作等。它能看到屏幕、理解界面、执行操作。",
    "system_prompt": _load_prompt("computer-agent.md"),
    "tools": COMPUTER_TOOLS,
}

# ── 自定义工具（文件操作由框架 FilesystemBackend 提供）────────
ALL_TOOLS = [
    run_shell,
    web_search,
    web_news,
    browse_webpage,
    browser_login,
    screenshot_webpage,
    click_and_extract,
    browser_clear_session,
    browser_session_info,
    save_memory,
    search_memory,
    list_memories,
    delete_memory,
    render_ui,
    render_mermaid,
    render_code,
    render_plantuml,
    ask_user,
]

# ── FilesystemBackend：完整文件系统访问 ──────────────────────
_BACKEND = FilesystemBackend(root_dir="/")


def build_llm(model_cfg: ModelConfig) -> ChatOpenAI:
    """根据模型配置构建 ChatOpenAI 实例。"""
    return ChatOpenAI(
        model=model_cfg.name,
        base_url=model_cfg.base_url,
        api_key=model_cfg.api_key,
        temperature=model_cfg.temperature,
        max_tokens=model_cfg.max_tokens,
        streaming=True,
    )


# ── 内存 Checkpointer（支持 async，会话内保持上下文）────────
_checkpointer = MemorySaver()


def create_agent(model_name: str | None = None):
    """创建一个 deep agent。

    Args:
        model_name: 模型名称，为 None 时使用默认模型。

    Returns:
        编译好的 agent (CompiledStateGraph)。
    """
    model_cfg = settings.get_model(model_name)
    llm = build_llm(model_cfg)
    agent = create_deep_agent(
        model=llm,
        tools=ALL_TOOLS,
        system_prompt=SYSTEM_PROMPT,
        checkpointer=_checkpointer,
        backend=_BACKEND,
        skills=[_SKILLS_DIR],
        subagents=[_research_subagent, _computer_subagent],
        name="deepagent",
    )
    return agent
