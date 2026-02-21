"""电脑操作 Agent - 像人一样操作电脑的子代理。

使用视觉模型（qwen-vl-max）分析屏幕内容，
调用电脑操作工具（鼠标、键盘、窗口）执行任务。

工作流程：
1. 截图 → 2. 视觉分析 → 3. 执行操作 → 4. 验证结果 → 循环

主 Agent 负责任务规划和拆解，此 Agent 专注于电脑操作执行。
"""

from __future__ import annotations

from pathlib import Path
from typing import Optional

from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage

from config import settings
from tools.computer_tools import COMPUTER_TOOLS

# ── Prompt 配置 ────────────────────────────────────────────

_PROJECT_ROOT = Path(__file__).resolve().parents[1]
_PROMPTS_DIR = _PROJECT_ROOT / "prompts"


def _load_prompt(filename: str) -> str:
    """从 prompts/ 目录加载 prompt 文件。"""
    path = _PROMPTS_DIR / filename
    if not path.exists():
        raise FileNotFoundError(f"Prompt 文件不存在: {path}")
    return path.read_text(encoding="utf-8").strip()


COMPUTER_AGENT_PROMPT = _load_prompt("computer-agent.md")


# ── 视觉模型调用 ───────────────────────────────────────────

def create_vision_llm(model_name: str | None = None) -> ChatOpenAI:
    """创建视觉模型实例。
    
    Args:
        model_name: 模型名称，默认使用配置中的 vision_model
    
    Returns:
        ChatOpenAI 实例
    """
    model_cfg = settings.get_model(model_name or settings.vision_model)
    return ChatOpenAI(
        model=model_cfg.name,
        base_url=model_cfg.base_url,
        api_key=model_cfg.api_key,
        temperature=0.1,  # 操作任务需要低温度
        max_tokens=2048,
    )


def analyze_screen(image_base64: str, task: str, llm: Optional[ChatOpenAI] = None) -> str:
    """分析屏幕截图，理解当前界面状态。
    
    Args:
        image_base64: base64 编码的截图（含 data:image/png;base64, 前缀）
        task: 当前任务描述
        llm: 视觉模型实例
    
    Returns:
        视觉模型的分析结果
    """
    if llm is None:
        llm = create_vision_llm()
    
    messages = [
        SystemMessage(content=COMPUTER_AGENT_PROMPT),
        HumanMessage(content=[
            {
                "type": "text",
                "text": f"""当前任务: {task}

请分析这张屏幕截图：
1. 当前是什么应用/界面？
2. 界面上有哪些可操作的元素（按钮、输入框、链接等）？
3. 要完成当前任务，下一步应该做什么？
4. 具体的操作步骤（坐标、按键等）？

请用 JSON 格式输出：
{
  "current_app": "应用名称",
  "interface_description": "界面描述",
  "actionable_elements": [
    {"type": "按钮", "text": "按钮文字", "position": "大致位置描述"}
  ],
  "next_action": {
    "type": "click/type/hotkey/scroll",
    "params": {"x": 坐标, "y": 坐标, "text": "文本", "keys": ["按键"]},
    "reason": "操作原因"
  }
}"""
            },
            {
                "type": "image_url",
                "image_url": {"url": image_base64}
            }
        ])
    ]
    
    response = llm.invoke(messages)
    return response.content


# ── 电脑操作 Agent ────────────────────────────────────────

class ComputerAgent:
    """电脑操作 Agent - 执行具体的电脑操作任务。
    
    使用方式：
        agent = ComputerAgent()
        result = agent.execute("打开记事本，输入 Hello World")
    """
    
    def __init__(self, model_name: str | None = None, max_steps: int = 10):
        """初始化电脑操作 Agent。
        
        Args:
            model_name: 视觉模型名称
            max_steps: 最大操作步骤数（防止无限循环）
        """
        self.llm = create_vision_llm(model_name)
        self.max_steps = max_steps
        self.tools = {t.__name__: t for t in COMPUTER_TOOLS}
    
    def execute(self, task: str) -> str:
        """执行电脑操作任务。
        
        Args:
            task: 任务描述，如 "打开微信发送消息给张三"
        
        Returns:
            执行结果
        """
        from tools.computer_tools import screenshot, wait
        
        results = []
        current_task = task
        
        for step in range(self.max_steps):
            # 1. 截图
            img = screenshot()
            if img.startswith("[错误]"):
                return f"截图失败: {img}"
            
            # 2. 视觉分析
            analysis = analyze_screen(img, current_task, self.llm)
            results.append(f"Step {step + 1} 分析:\n{analysis}\n")
            
            # 3. 解析下一步操作
            try:
                import json
                # 尝试提取 JSON
                json_start = analysis.find("{")
                json_end = analysis.rfind("}") + 1
                if json_start >= 0 and json_end > json_start:
                    action_data = json.loads(analysis[json_start:json_end])
                    next_action = action_data.get("next_action", {})
                else:
                    # 没有找到 JSON，尝试解析文本
                    next_action = self._parse_text_action(analysis)
            except json.JSONDecodeError:
                next_action = self._parse_text_action(analysis)
            
            if not next_action:
                results.append("无法解析下一步操作，任务终止")
                break
            
            action_type = next_action.get("type", "")
            params = next_action.get("params", {})
            reason = next_action.get("reason", "")
            
            results.append(f"操作: {action_type} | 参数: {params} | 原因: {reason}")
            
            # 4. 执行操作
            if action_type == "done" or action_type == "complete":
                results.append("✓ 任务完成")
                break
            
            result = self._execute_action(action_type, params)
            results.append(f"结果: {result}")
            
            # 5. 等待界面响应
            wait(0.5)
            
            # 6. 检查是否需要人工介入
            if "错误" in result or "失败" in result:
                # 操作失败，继续尝试其他方案
                results.append("操作失败，尝试其他方案...")
        
        return "\n".join(results)
    
    def _execute_action(self, action_type: str, params: dict) -> str:
        """执行单个操作。
        
        Args:
            action_type: 操作类型
            params: 操作参数
        
        Returns:
            操作结果
        """
        try:
            if action_type == "click":
                return self.tools["mouse_click"](
                    params.get("x", -1),
                    params.get("y", -1),
                    params.get("button", "left"),
                    params.get("clicks", 1)
                )
            elif action_type == "double_click":
                return self.tools["mouse_double_click"](
                    params.get("x", -1),
                    params.get("y", -1)
                )
            elif action_type == "right_click":
                return self.tools["mouse_right_click"](
                    params.get("x", -1),
                    params.get("y", -1)
                )
            elif action_type == "type":
                return self.tools["keyboard_type"](params.get("text", ""))
            elif action_type == "press":
                return self.tools["keyboard_press"](params.get("key", ""))
            elif action_type == "hotkey":
                keys = params.get("keys", [])
                if isinstance(keys, str):
                    keys = [k.strip() for k in keys.split(",")]
                return self.tools["keyboard_hotkey"](*keys)
            elif action_type == "scroll":
                return self.tools["mouse_scroll"](
                    params.get("clicks", 3),
                    params.get("direction", "down")
                )
            elif action_type == "wait":
                return self.tools["wait"](params.get("seconds", 1))
            elif action_type == "activate_window":
                return self.tools["window_activate"](params.get("title", ""))
            elif action_type == "screenshot":
                return self.tools["screenshot"](params.get("region", ""))
            else:
                return f"[错误] 未知操作类型: {action_type}"
        except Exception as e:
            return f"[错误] 执行失败: {e}"
    
    def _parse_text_action(self, text: str) -> dict:
        """从文本中解析操作（当 JSON 解析失败时的备选方案）。"""
        text_lower = text.lower()
        
        if "点击" in text or "click" in text_lower:
            # 尝试提取坐标
            import re
            coords = re.findall(r'(\d+)\s*[,\s]\s*(\d+)', text)
            if coords:
                x, y = int(coords[0][0]), int(coords[0][1])
                return {"type": "click", "params": {"x": x, "y": y}}
        
        if "输入" in text or "type" in text_lower:
            # 尝试提取输入内容
            import re
            match = re.search(r'["\'](.+?)["\']', text)
            if match:
                return {"type": "type", "params": {"text": match.group(1)}}
        
        if "按" in text or "press" in text_lower:
            # 常见按键映射
            key_map = {
                "回车": "enter", "enter": "enter",
                "退出": "escape", "esc": "escape",
                "空格": "space", "space": "space",
                "删除": "backspace", "backspace": "backspace",
                "tab": "tab",
            }
            for cn_key, en_key in key_map.items():
                if cn_key in text or en_key in text_lower:
                    return {"type": "press", "params": {"key": en_key}}
        
        if "完成" in text or "done" in text_lower or "complete" in text_lower:
            return {"type": "done", "params": {}}
        
        return {}


# ── 子代理入口函数 ────────────────────────────────────────

def computer_operate(task: str) -> str:
    """执行电脑操作任务（子代理入口）。
    
    这是主 Agent 调用电脑操作功能的入口函数。
    主 Agent 负责任务规划和拆解，此函数专注于执行具体操作。
    
    Args:
        task: 操作任务描述。
            示例:
            - "打开记事本，输入 Hello World 并保存"
            - "切换到浏览器，滚动到页面底部"
            - "在微信中搜索联系人张三"
    
    Returns:
        执行结果，包含操作步骤和最终状态
    
    注意事项:
    - 操作会真实执行，请确保任务安全
    - 鼠标移到屏幕角落可中断操作（FAILSAFE）
    - 复杂任务建议拆分成多个小任务分别调用
    """
    try:
        agent = ComputerAgent()
        return agent.execute(task)
    except Exception as e:
        return f"[错误] 电脑操作失败: {e}"


# ── 直接运行测试 ────────────────────────────────────────

if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1:
        task = " ".join(sys.argv[1:])
    else:
        task = input("请输入任务: ")
    
    print(f"执行任务: {task}")
    print("-" * 50)
    result = computer_operate(task)
    print(result)
