# DeepAgent

基于 [deepagents](https://github.com/deepagents/deepagents) + LangChain 的 AI 助手，提供 Web 界面进行对话，支持工具调用、文件操作、网页浏览、知识库管理和任务规划。

## 功能特性

- **对话聊天** — WebSocket 实时流式输出，支持思考过程展示
- **文件系统** — 读写、编辑、搜索文件（框架内置 FilesystemBackend）
- **Shell 命令** — 执行终端命令并返回结果
- **网页搜索** — DuckDuckGo 搜索 + Playwright 渲染
- **网页浏览** — Playwright 驱动，会话持久化，支持人工介入登录
- **知识库** — Qdrant 向量数据库 + Dashscope Embedding，长期记忆存储
- **智能记忆** — 三层记忆体系：短期对话上下文 → 自动归档摘要 → Qdrant 长期记忆
- **任务规划** — TodoListMiddleware 自动分解复杂任务
- **子代理** — SubAgentMiddleware 委派专项研究任务
- **技能系统** — SkillsMiddleware 渐进式披露专业知识
- **富文本渲染** — A2UI 工具输出 Mermaid 图表、代码块、结构化 UI

## 项目结构

```
deepagent/
├── main.py                  # 启动入口
├── pyproject.toml           # 项目配置 & 依赖
├── .env                     # 环境变量（API Key 等）
├── src/                     # 后端源码
│   ├── config.py            # 全局配置（Pydantic Settings）
│   ├── agent.py             # Agent 核心（模型 + 工具 + 提示词）
│   ├── server.py            # FastAPI + WebSocket 服务
│   ├── tools/               # 工具模块
│   │   ├── shell.py         # Shell 命令执行
│   │   ├── search.py        # 网页搜索（DuckDuckGo）
│   │   ├── browser.py       # 网页浏览（Playwright 会话持久化）
│   │   ├── knowledge.py     # 知识库 CRUD 工具
│   │   └── a2ui.py          # A2UI 富文本渲染
│   ├── knowledge/           # 知识存储
│   │   └── store.py         # Qdrant 向量知识库
│   ├── memory/              # 记忆管理
│   │   └── manager.py       # MemoryManager（A-Mem 智能归档）
│   └── skills/              # Agent 技能（SKILL.md）
│       ├── task-planning/   # 任务规划技能
│       ├── web-research/    # 网络调研技能
│       └── knowledge-management/  # 知识管理技能
├── static/                  # 前端文件
│   ├── index.html           # 页面结构
│   ├── app.js               # 前端交互逻辑
│   └── style.css            # 样式
└── data/                    # 运行时数据（自动创建）
    ├── chat_history.json    # 聊天记录持久化
    ├── browser_session.json # 浏览器会话
    └── knowledge/           # Qdrant 向量库文件
```

## 快速开始

### 环境要求

- Python >= 3.14
- [uv](https://docs.astral.sh/uv/) 包管理器

### 1. 安装依赖

```bash
uv sync
uv run playwright install chromium
```

### 2. 配置环境变量

编辑 `.env` 文件：

```env
DASHSCOPE_API_KEY=your-api-key-here
DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
DEFAULT_MODEL=MiniMax-M2.1
SERVER_PORT=8899
```

> 兼容所有 OpenAI API 格式的模型提供商，修改 `DASHSCOPE_BASE_URL` 和模型名即可。

### 3. 启动服务

```bash
uv run python main.py
```

打开浏览器访问 `http://localhost:8899`。

## 模块说明

### config.py — 配置中心

基于 Pydantic Settings，从 `.env` 自动读取配置。支持多模型切换，通过 `ModelConfig` 管理不同模型的 API 地址和密钥。

### agent.py — Agent 核心

- 使用 `deepagents.create_deep_agent()` 创建，自动注入框架中间件
- **FilesystemBackend**：提供 `ls`/`read_file`/`write_file`/`edit_file`/`glob`/`grep` 文件操作
- **TodoListMiddleware**：通过 `write_todos` 工具管理任务计划
- **SubAgentMiddleware**：通过 `task` 工具委派子代理执行专项任务
- **SkillsMiddleware**：按需加载 `src/skills/` 下的技能描述

### server.py — Web 服务

- FastAPI + WebSocket 双向通信
- 流式推送：文本 / 思考过程 / 工具调用 / 计划 / 记忆事件
- 自动注入长期记忆查询结果到对话上下文
- 聊天记录 JSON 持久化 + 重启恢复

### tools/ — 工具集

| 工具 | 文件 | 说明 |
|------|------|------|
| `run_shell` | shell.py | 执行 zsh 命令，超时保护 |
| `web_search` / `web_news` | search.py | DuckDuckGo 搜索，Playwright 渲染备用 |
| `browse_webpage` / `screenshot_webpage` | browser.py | 网页浏览，会话持久化，登录检测 |
| `browser_login` | browser.py | 打开可视浏览器让用户手动登录 |
| `save_knowledge` / `search_knowledge` | knowledge.py | Qdrant 向量知识库增删改查 |
| `render_ui` / `render_mermaid` / `render_code` | a2ui.py | 富文本 / 图表 / 代码渲染 |

### memory/manager.py — 智能记忆

采用 A-Mem（Agentic Memory）架构：

1. **短期记忆** — MemorySaver 保持当前对话上下文
2. **自动归档** — 每 N 轮对话自动提取摘要，存入 Qdrant 长期记忆
3. **智能回忆** — 每次对话前自动检索相关长期记忆，注入上下文
4. **记忆演化** — 新记忆与已有记忆自动去重、合并、更新

### skills/ — 技能系统

每个技能是一个包含 `SKILL.md` 的目录，Agent 在需要时自动加载对应技能的详细指引。

## 技术栈

| 组件 | 技术 |
|------|------|
| Agent 框架 | deepagents + LangChain + LangGraph |
| LLM | Dashscope API（MiniMax-M2.1 等） |
| 向量数据库 | Qdrant（本地模式） |
| Web 框架 | FastAPI + Uvicorn |
| 实时通信 | WebSocket |
| 浏览器自动化 | Playwright |
| 网页搜索 | DuckDuckGo (ddgs) |
| 包管理 | uv |
