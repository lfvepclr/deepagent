"""A2UI 渲染工具 - 让模型在对话窗口中生成富交互 UI。

基于 Google A2UI 协议 v0.9 的简化实现，支持标准组件和自定义组件。
模型调用此工具后，前端会将 JSON 渲染为原生 HTML 组件。

新增 Human-in-the-loop 交互能力：
- ask_user: 向用户提问（单选/多选/文本输入）
- render_plantuml: PlantUML 图表渲染
"""

from __future__ import annotations

import json
import uuid


# ── 标准组件白名单 ──────────────────────────────────────────

STANDARD_COMPONENTS = {
    # 布局
    "Row", "Column",
    # 展示
    "Text", "Image", "Icon", "Divider",
    # 交互
    "Button", "TextField", "CheckBox", "RadioGroup", "CheckBoxGroup",
    # 容器
    "Card", "Tabs", "Modal",
    # 自定义扩展（我们的特殊支持）
    "Mermaid",     # Mermaid 图表
    "PlantUML",    # PlantUML 图表
    "Markdown",    # Markdown 富文本
    "CodeBlock",   # 语法高亮代码块
    "Chart",       # 简单图表（基于 Mermaid pie/xychart）
    "UserInput",   # Human-in-the-loop 交互组件
}


def render_ui(components: str, title: str = "") -> str:
    """在对话窗口中渲染富交互 UI（A2UI 协议）。

    当需要展示架构图、流程图、表单、卡片、图表等丰富内容时调用此工具。

    Args:
        components: A2UI 组件定义的 JSON 字符串。格式为组件数组，每个组件包含 id 和 component。
            支持的组件类型：
            - Text: 文本，属性 text(字符串), usageHint(h1/h2/h3/body/caption)
            - Row/Column: 水平/垂直布局，属性 children(id数组)
            - Card: 卡片容器，属性 child(子组件id), title(可选标题)
            - Button: 按钮，属性 label(文本), primary(是否主按钮)
            - Image: 图片，属性 url(图片地址), alt(替代文本)
            - Divider: 分隔线
            - Tabs: 标签页，属性 tabs(数组，每项含 title 和 child)
            - Mermaid: Mermaid 图表，属性 code(Mermaid 语法字符串)
            - PlantUML: PlantUML 图表，属性 code(PlantUML 语法字符串)
            - Markdown: Markdown 内容，属性 content(Markdown 字符串)
            - CodeBlock: 代码块，属性 code(代码字符串), language(语言)
            - Chart: 图表，属性 code(Mermaid pie/xychart 语法)

            示例 - 架构图：
            [
              {"id": "root", "component": {"Card": {"child": "col", "title": "系统架构"}}},
              {"id": "col", "component": {"Column": {"children": ["diagram"]}}},
              {"id": "diagram", "component": {"Mermaid": {"code": "graph TD\\n  A[用户] --> B[前端]\\n  B --> C[后端]\\n  C --> D[数据库]"}}}
            ]

            示例 - 信息卡片：
            [
              {"id": "root", "component": {"Card": {"child": "col"}}},
              {"id": "col", "component": {"Column": {"children": ["title", "divider", "desc"]}}},
              {"id": "title", "component": {"Text": {"text": "项目概览", "usageHint": "h2"}}},
              {"id": "divider", "component": {"Divider": {}}},
              {"id": "desc", "component": {"Text": {"text": "这是一个 AI 工具项目。"}}}
            ]

        title: 可选的 UI 区域标题。

    Returns:
        渲染确认信息。
    """
    try:
        parsed = json.loads(components)
    except json.JSONDecodeError as e:
        return f"[错误] 组件 JSON 解析失败: {e}"

    if not isinstance(parsed, list):
        return "[错误] components 必须是一个 JSON 数组"

    # 验证组件
    valid_count = 0
    for comp in parsed:
        if not isinstance(comp, dict) or "id" not in comp or "component" not in comp:
            continue
        comp_def = comp["component"]
        if isinstance(comp_def, dict):
            comp_type = next(iter(comp_def.keys()), None)
            if comp_type in STANDARD_COMPONENTS:
                valid_count += 1

    if valid_count == 0:
        return "[错误] 未找到有效的 A2UI 组件。请确保每个组件包含 id 和 component 字段。"

    # 返回 JSON（server.py 会拦截并推送到前端）
    result = {"__a2ui__": True, "title": title, "components": parsed}
    return json.dumps(result, ensure_ascii=False)


def render_mermaid(code: str, title: str = "") -> str:
    """快速渲染 Mermaid 图表（架构图、流程图、时序图、类图等）。

    这是 render_ui 的快捷版本，专门用于图表。

    Args:
        code: Mermaid 图表语法。例如：
            graph TD
              A[用户请求] --> B[API网关]
              B --> C[认证服务]
              B --> D[业务服务]
              D --> E[数据库]

        title: 可选的图表标题。

    Returns:
        渲染确认信息。
    """
    components = [
        {"id": "root", "component": {"Card": {"child": "content", "title": title or "图表"}}},
        {"id": "content", "component": {"Mermaid": {"code": code}}},
    ]
    result = {"__a2ui__": True, "title": title, "components": components}
    return json.dumps(result, ensure_ascii=False)


def render_code(code: str, language: str = "", title: str = "") -> str:
    """在对话中渲染语法高亮的代码块。

    Args:
        code: 代码内容。
        language: 编程语言（如 python, javascript, go 等）。
        title: 可选的标题。

    Returns:
        渲染确认信息。
    """
    components = [
        {"id": "root", "component": {"Card": {"child": "content", "title": title or f"{language} 代码"}}},
        {"id": "content", "component": {"CodeBlock": {"code": code, "language": language}}},
    ]
    result = {"__a2ui__": True, "title": title, "components": components}
    return json.dumps(result, ensure_ascii=False)


# ── Human-in-the-loop 交互工具 ────────────────────────────────

def ask_user(
    question: str,
    options: str = "",
    multi_select: bool = False,
    allow_custom: bool = True,
    context: str = ""
) -> str:
    """向用户提问并等待回答（Human-in-the-loop）。
    
    当需要澄清任务目标、确认方案选择、或者判断任务如何进行时，使用此工具。
    用户的回答会作为工具返回结果，你可以根据回答继续执行。
    
    重要：复杂任务应先澄清再规划，避免盲目执行。
    
    Args:
        question: 要问用户的问题。
        options: 选项列表的 JSON 字符串，每个选项包含:
            - label: 选项标签（必填）
            - description: 选项说明（可选）
            - recommended: 是否推荐（可选，布尔值）
            示例: '[{"label": "选项A", "description": "说明...", "recommended": true}]'
            如果为空，则显示文本输入框。
        multi_select: 是否允许多选，默认 False（单选）。
        allow_custom: 是否允许用户输入自定义答案，默认 True。
        context: 问题的背景信息，帮助用户理解问题。
    
    Returns:
        用户的回答（单选返回字符串，多选返回 JSON 数组）。
    
    使用场景:
    1. 任务目标不清晰时："请问你希望实现哪种方案？"
    2. 多种实现路径时："以下是几种实现方案，请选择："
    3. 需要确认操作时："这将修改 X 个文件，确认继续？"
    4. 需要具体信息时："请提供项目的技术栈偏好"
    """
    # 解析选项
    parsed_options = []
    if options:
        try:
            parsed_options = json.loads(options)
            if not isinstance(parsed_options, list):
                parsed_options = []
        except json.JSONDecodeError:
            parsed_options = []
    
    # 生成唯一请求 ID
    request_id = str(uuid.uuid4())[:8]
    
    # 返回特殊格式，server.py 会识别并处理
    result = {
        "__user_input__": True,
        "request_id": request_id,
        "question": question,
        "options": parsed_options,
        "multi_select": multi_select,
        "allow_custom": allow_custom,
        "context": context,
    }
    return json.dumps(result, ensure_ascii=False)


def render_plantuml(code: str, title: str = "") -> str:
    """渲染 PlantUML 图表（类图、时序图、用例图、状态图等）。
    
    PlantUML 支持比 Mermaid 更丰富的图表类型和更详细的样式控制。
    
    Args:
        code: PlantUML 图表语法。示例:
            @startuml
            Alice -> Bob: 请求
            Bob --> Alice: 响应
            @enduml
            
        title: 可选的图表标题。
    
    Returns:
        渲染确认信息。
    
    支持的图表类型:
    - 时序图 (@startuml ... @enduml)
    - 类图
    - 用例图
    - 状态图
    - 活动图
    - 组件图
    - 部署图
    - 思维导图 (@startmindmap)
    - 甘特图 (@startgantt)
    """
    components = [
        {"id": "root", "component": {"Card": {"child": "content", "title": title or "PlantUML 图表"}}},
        {"id": "content", "component": {"PlantUML": {"code": code}}},
    ]
    result = {"__a2ui__": True, "title": title, "components": components}
    return json.dumps(result, ensure_ascii=False)
