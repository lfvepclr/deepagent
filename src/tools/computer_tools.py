"""电脑操作工具 - 像人一样操作电脑（屏幕截图、鼠标键盘、窗口管理）。

这些工具让 Agent 能够像人一样操作电脑：
- 截图查看屏幕内容
- 移动/点击鼠标
- 输入文本/按键
- 切换应用窗口
- 滚动页面

结合视觉模型（qwen-vl-max）实现"看-思考-操作"闭环。
"""

from __future__ import annotations

import base64
import io
import time
from typing import Optional

# 延迟导入，避免在无 GUI 环境下报错
_pyautogui = None
_pynput_keyboard = None
_pynput_mouse = None
_mss = None
_PIL_Image = None
_pygetwindow = None


def _init_gui_libs():
    """延迟初始化 GUI 库。"""
    global _pyautogui, _pynput_keyboard, _pynput_mouse, _mss, _PIL_Image, _pygetwindow
    
    if _pyautogui is None:
        import pyautogui
        _pyautogui = pyautogui
        # 设置安全措施：鼠标移到屏幕角落可中断
        _pyautogui.FAILSAFE = True
        _pyautogui.PAUSE = 0.1  # 每次操作间隔 0.1 秒
    
    if _pynput_keyboard is None:
        from pynput import keyboard
        _pynput_keyboard = keyboard
    
    if _pynput_mouse is None:
        from pynput import mouse
        _pynput_mouse = mouse
    
    if _mss is None:
        import mss
        _mss = mss
    
    if _PIL_Image is None:
        from PIL import Image
        _PIL_Image = Image
    
    if _pygetwindow is None:
        import pygetwindow as gw
        _pygetwindow = gw


# ── 屏幕截图 ────────────────────────────────────────────────

def screenshot(region: str = "") -> str:
    """截取屏幕截图，返回 base64 编码的图片。
    
    用于视觉模型分析屏幕内容。
    
    Args:
        region: 截图区域，格式 "x,y,width,height"，为空则截全屏。
            示例: "0,0,800,600" 截取左上角 800x600 区域
    
    Returns:
        base64 编码的 PNG 图片数据（可直接传给视觉模型）
    """
    _init_gui_libs()
    
    try:
        with _mss.mss() as sct:
            if region:
                # 解析区域参数
                parts = [int(p.strip()) for p in region.split(",")]
                if len(parts) != 4:
                    return "[错误] region 格式应为: x,y,width,height"
                monitor = {"left": parts[0], "top": parts[1], "width": parts[2], "height": parts[3]}
            else:
                # 全屏截图
                monitor = sct.monitors[1]  # 主显示器
            
            # 截图
            img = sct.grab(monitor)
            
            # 转换为 PIL Image
            pil_img = _PIL_Image.frombytes("RGB", img.size, img.bgra, "raw", "BGRX")
            
            # 转为 base64
            buffer = io.BytesIO()
            pil_img.save(buffer, format="PNG")
            img_base64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
            
            return f"data:image/png;base64,{img_base64}"
    
    except Exception as e:
        return f"[错误] 截图失败: {e}"


def get_screen_size() -> str:
    """获取屏幕尺寸。
    
    Returns:
        屏幕宽度和高度，格式: "width x height"
    """
    _init_gui_libs()
    
    try:
        width, height = _pyautogui.size()
        return f"{width} x {height}"
    except Exception as e:
        return f"[错误] 获取屏幕尺寸失败: {e}"


# ── 鼠标操作 ────────────────────────────────────────────────

def mouse_move(x: int, y: int, duration: float = 0.3) -> str:
    """移动鼠标到指定位置。
    
    Args:
        x: 目标 X 坐标（像素）
        y: 目标 Y 坐标（像素）
        duration: 移动耗时（秒），默认 0.3
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.moveTo(x, y, duration=duration)
        return f"✓ 鼠标已移动到 ({x}, {y})"
    except Exception as e:
        return f"[错误] 鼠标移动失败: {e}"


def mouse_click(x: int = -1, y: int = -1, button: str = "left", clicks: int = 1) -> str:
    """点击鼠标。
    
    Args:
        x: 点击 X 坐标，-1 表示在当前位置点击
        y: 点击 Y 坐标，-1 表示在当前位置点击
        button: 鼠标键，可选 "left", "right", "middle"
        clicks: 点击次数，默认 1（双击填 2）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        if x >= 0 and y >= 0:
            _pyautogui.click(x, y, clicks=clicks, button=button)
            return f"✓ 在 ({x}, {y}) {button}键点击 {clicks} 次"
        else:
            _pyautogui.click(clicks=clicks, button=button)
            return f"✓ 在当前位置 {button}键点击 {clicks} 次"
    except Exception as e:
        return f"[错误] 鼠标点击失败: {e}"


def mouse_double_click(x: int = -1, y: int = -1) -> str:
    """双击鼠标（便捷函数）。
    
    Args:
        x: 点击 X 坐标，-1 表示在当前位置双击
        y: 点击 Y 坐标，-1 表示在当前位置双击
    
    Returns:
        操作结果
    """
    return mouse_click(x, y, button="left", clicks=2)


def mouse_right_click(x: int = -1, y: int = -1) -> str:
    """右键点击（便捷函数）。
    
    Args:
        x: 点击 X 坐标，-1 表示在当前位置右键
        y: 点击 Y 坐标，-1 表示在当前位置右键
    
    Returns:
        操作结果
    """
    return mouse_click(x, y, button="right", clicks=1)


def mouse_drag(start_x: int, start_y: int, end_x: int, end_y: int, duration: float = 0.5) -> str:
    """拖拽鼠标。
    
    Args:
        start_x: 起点 X 坐标
        start_y: 起点 Y 坐标
        end_x: 终点 X 坐标
        end_y: 终点 Y 坐标
        duration: 拖拽耗时（秒）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.moveTo(start_x, start_y)
        _pyautogui.drag(end_x - start_x, end_y - start_y, duration=duration, button="left")
        return f"✓ 从 ({start_x}, {start_y}) 拖拽到 ({end_x}, {end_y})"
    except Exception as e:
        return f"[错误] 拖拽失败: {e}"


def mouse_scroll(clicks: int, direction: str = "down") -> str:
    """滚动鼠标滚轮。
    
    Args:
        clicks: 滚动次数（正数）
        direction: 滚动方向，"up" 或 "down"
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        # pyautogui 的 scroll 正数向上，负数向下
        amount = clicks if direction == "up" else -clicks
        _pyautogui.scroll(amount)
        return f"✓ 滚轮向{direction}滚动 {clicks} 次"
    except Exception as e:
        return f"[错误] 滚动失败: {e}"


def get_mouse_position() -> str:
    """获取当前鼠标位置。
    
    Returns:
        鼠标坐标，格式: "x, y"
    """
    _init_gui_libs()
    
    try:
        x, y = _pyautogui.position()
        return f"{x}, {y}"
    except Exception as e:
        return f"[错误] 获取鼠标位置失败: {e}"


# ── 键盘操作 ────────────────────────────────────────────────

def keyboard_type(text: str, interval: float = 0.05) -> str:
    """输入文本。
    
    模拟键盘逐字符输入，适合输入可见字符。
    
    Args:
        text: 要输入的文本
        interval: 每个字符间隔（秒）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.write(text, interval=interval)
        return f"✓ 已输入文本: {text[:50]}{'...' if len(text) > 50 else ''}"
    except Exception as e:
        return f"[错误] 文本输入失败: {e}"


def keyboard_press(key: str) -> str:
    """按下并释放单个按键。
    
    用于按下特殊键（回车、Tab、ESC 等）或组合键中的单个键。
    
    Args:
        key: 按键名称，如 "enter", "tab", "escape", "space", "backspace",
             "delete", "up", "down", "left", "right", "home", "end",
             "shift", "ctrl", "alt", "cmd" (Mac) / "win" (Windows)
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.press(key)
        return f"✓ 已按下按键: {key}"
    except Exception as e:
        return f"[错误] 按键失败: {e}"


def keyboard_hotkey(*keys: str) -> str:
    """按下组合键。
    
    同时按下多个键，然后释放。用于快捷键操作。
    
    Args:
        keys: 组合键序列，如 "ctrl", "c" 表示 Ctrl+C
    
    Returns:
        操作结果
    
    示例:
        keyboard_hotkey("ctrl", "c")  # 复制
        keyboard_hotkey("ctrl", "v")  # 粘贴
        keyboard_hotkey("cmd", "tab")  # Mac 切换应用
        keyboard_hotkey("alt", "f4")  # Windows 关闭窗口
    """
    _init_gui_libs()
    
    try:
        _pyautogui.hotkey(*keys)
        return f"✓ 已按下组合键: {'+'.join(keys)}"
    except Exception as e:
        return f"[错误] 组合键失败: {e}"


def keyboard_key_down(key: str) -> str:
    """按下按键（不释放）。
    
    用于需要按住键的场景（如游戏、绘图）。
    注意：必须配合 key_up 释放。
    
    Args:
        key: 按键名称
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.keyDown(key)
        return f"✓ 已按下（保持）: {key}"
    except Exception as e:
        return f"[错误] 按下按键失败: {e}"


def keyboard_key_up(key: str) -> str:
    """释放按键。
    
    配合 key_down 使用。
    
    Args:
        key: 按键名称
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        _pyautogui.keyUp(key)
        return f"✓ 已释放按键: {key}"
    except Exception as e:
        return f"[错误] 释放按键失败: {e}"


# ── 窗口管理 ────────────────────────────────────────────────

def window_list() -> str:
    """列出所有窗口。
    
    Returns:
        窗口列表，每行一个窗口标题
    """
    _init_gui_libs()
    
    try:
        windows = _pygetwindow.getAllWindows()
        result = []
        for i, win in enumerate(windows):
            if win.title:  # 只显示有标题的窗口
                result.append(f"{i}: {win.title}")
        return "\n".join(result) if result else "未找到窗口"
    except Exception as e:
        return f"[错误] 获取窗口列表失败: {e}"


def window_activate(title: str) -> str:
    """激活（切换到）指定窗口。
    
    Args:
        title: 窗口标题（支持模糊匹配）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        # 尝试精确匹配
        windows = _pygetwindow.getWindowsWithTitle(title)
        if not windows:
            # 尝试模糊匹配
            all_windows = _pygetwindow.getAllWindows()
            windows = [w for w in all_windows if title.lower() in w.title.lower()]
        
        if not windows:
            return f"[错误] 未找到标题包含 '{title}' 的窗口"
        
        win = windows[0]
        win.activate()
        return f"✓ 已切换到窗口: {win.title}"
    except Exception as e:
        return f"[错误] 切换窗口失败: {e}"


def window_close(title: str = "") -> str:
    """关闭窗口。
    
    Args:
        title: 窗口标题（为空则关闭当前活动窗口）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        if title:
            windows = _pygetwindow.getWindowsWithTitle(title)
            if not windows:
                all_windows = _pygetwindow.getAllWindows()
                windows = [w for w in all_windows if title.lower() in w.title.lower()]
            if not windows:
                return f"[错误] 未找到标题包含 '{title}' 的窗口"
            win = windows[0]
        else:
            win = _pygetwindow.getActiveWindow()
            if not win:
                return "[错误] 没有活动窗口"
        
        win.close()
        return f"✓ 已关闭窗口: {win.title}"
    except Exception as e:
        return f"[错误] 关闭窗口失败: {e}"


def window_minimize(title: str = "") -> str:
    """最小化窗口。
    
    Args:
        title: 窗口标题（为空则最小化当前活动窗口）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        if title:
            windows = _pygetwindow.getWindowsWithTitle(title)
            if not windows:
                all_windows = _pygetwindow.getAllWindows()
                windows = [w for w in all_windows if title.lower() in w.title.lower()]
            if not windows:
                return f"[错误] 未找到标题包含 '{title}' 的窗口"
            win = windows[0]
        else:
            win = _pygetwindow.getActiveWindow()
            if not win:
                return "[错误] 没有活动窗口"
        
        win.minimize()
        return f"✓ 已最小化窗口: {win.title}"
    except Exception as e:
        return f"[错误] 最小化窗口失败: {e}"


def window_maximize(title: str = "") -> str:
    """最大化窗口。
    
    Args:
        title: 窗口标题（为空则最大化当前活动窗口）
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        if title:
            windows = _pygetwindow.getWindowsWithTitle(title)
            if not windows:
                all_windows = _pygetwindow.getAllWindows()
                windows = [w for w in all_windows if title.lower() in w.title.lower()]
            if not windows:
                return f"[错误] 未找到标题包含 '{title}' 的窗口"
            win = windows[0]
        else:
            win = _pygetwindow.getActiveWindow()
            if not win:
                return "[错误] 没有活动窗口"
        
        win.maximize()
        return f"✓ 已最大化窗口: {win.title}"
    except Exception as e:
        return f"[错误] 最大化窗口失败: {e}"


# ── 剪贴板 ──────────────────────────────────────────────────

def clipboard_copy() -> str:
    """复制选中内容到剪贴板（Ctrl/Cmd + C）。
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        # macOS 用 cmd，Windows/Linux 用 ctrl
        import platform
        modifier = "cmd" if platform.system() == "Darwin" else "ctrl"
        _pyautogui.hotkey(modifier, "c")
        time.sleep(0.1)  # 等待剪贴板更新
        return "✓ 已执行复制操作"
    except Exception as e:
        return f"[错误] 复制失败: {e}"


def clipboard_paste() -> str:
    """粘贴剪贴板内容（Ctrl/Cmd + V）。
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        import platform
        modifier = "cmd" if platform.system() == "Darwin" else "ctrl"
        _pyautogui.hotkey(modifier, "v")
        return "✓ 已执行粘贴操作"
    except Exception as e:
        return f"[错误] 粘贴失败: {e}"


def clipboard_cut() -> str:
    """剪切选中内容（Ctrl/Cmd + X）。
    
    Returns:
        操作结果
    """
    _init_gui_libs()
    
    try:
        import platform
        modifier = "cmd" if platform.system() == "Darwin" else "ctrl"
        _pyautogui.hotkey(modifier, "x")
        return "✓ 已执行剪切操作"
    except Exception as e:
        return f"[错误] 剪切失败: {e}"


# ── 等待 ────────────────────────────────────────────────────

def wait(seconds: float) -> str:
    """等待指定时间。
    
    用于让界面加载完成或给用户反应时间。
    
    Args:
        seconds: 等待秒数
    
    Returns:
        操作结果
    """
    time.sleep(seconds)
    return f"✓ 已等待 {seconds} 秒"


# ── 工具汇总 ────────────────────────────────────────────────

COMPUTER_TOOLS = [
    # 屏幕
    screenshot,
    get_screen_size,
    # 鼠标
    mouse_move,
    mouse_click,
    mouse_double_click,
    mouse_right_click,
    mouse_drag,
    mouse_scroll,
    get_mouse_position,
    # 键盘
    keyboard_type,
    keyboard_press,
    keyboard_hotkey,
    keyboard_key_down,
    keyboard_key_up,
    # 窗口
    window_list,
    window_activate,
    window_close,
    window_minimize,
    window_maximize,
    # 剪贴板
    clipboard_copy,
    clipboard_paste,
    clipboard_cut,
    # 等待
    wait,
]
