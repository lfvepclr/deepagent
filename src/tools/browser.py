"""浏览器工具 - Playwright 驱动，支持会话持久化和人工登录介入。

核心特性：
- 所有浏览操作共享持久化 session（cookies/localStorage），保存在 data/browser_session.json
- 自动检测登录页面，返回提示让 Agent 调用 browser_login
- browser_login 打开非 headless 浏览器让用户手动登录，自动等待并保存会话
"""

from __future__ import annotations

import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright
from bs4 import BeautifulSoup


# ── 会话持久化路径 ──────────────────────────────────────────

_DATA_DIR = Path(__file__).resolve().parents[2] / "data"
_SESSION_FILE = _DATA_DIR / "browser_session.json"

# 登录页面 URL 关键词
_LOGIN_URL_KEYWORDS = [
    "/login", "/signin", "/sign-in", "/sign_in",
    "/auth/", "/sso/", "/cas/", "/oauth",
    "/passport", "/account/login", "/session/new",
]


# ── 会话管理内部函数 ────────────────────────────────────────

def _ensure_data_dir():
    _DATA_DIR.mkdir(parents=True, exist_ok=True)


def _load_context(browser, use_session: bool = True, **ctx_kwargs):
    """创建带持久化 session 的 browser context。
    
    Args:
        browser: Playwright browser 实例
        use_session: 是否尝试加载已保存的 session
        **ctx_kwargs: 传递给 new_context 的额外参数
    """
    if use_session and _SESSION_FILE.exists():
        try:
            ctx_kwargs["storage_state"] = str(_SESSION_FILE)
            return browser.new_context(**ctx_kwargs)
        except Exception:
            pass  # session 文件损坏，降级为无 session
    return browser.new_context(**ctx_kwargs)


def _persist_session(context):
    """保存当前 context 的 cookies/localStorage 到文件。"""
    _ensure_data_dir()
    context.storage_state(path=str(_SESSION_FILE))


def _is_login_page(page) -> bool:
    """启发式检测当前页面是否为登录页。"""
    url = page.url.lower()

    # 1. URL 路径匹配
    if any(kw in url for kw in _LOGIN_URL_KEYWORDS):
        return True

    # 2. 可见的密码输入框
    try:
        if page.locator('input[type="password"]:visible').count() > 0:
            return True
    except Exception:
        pass

    # 3. 常见登录表单选择器
    try:
        for sel in [
            'form[action*="login"]', 'form[action*="signin"]',
            'form[action*="auth"]', '#login-form', '.login-form',
            '[data-testid*="login"]', '[data-testid*="signin"]',
        ]:
            if page.locator(sel).count() > 0:
                return True
    except Exception:
        pass

    # 4. 页面标题包含登录关键词
    try:
        title = page.title().lower()
        if any(kw in title for kw in ["login", "sign in", "signin", "登录", "登入", "log in"]):
            return True
    except Exception:
        pass

    return False


def _extract_text(html: str, max_chars: int) -> str:
    """从 HTML 中提取纯文本。"""
    soup = BeautifulSoup(html, "lxml")
    for tag in soup(["script", "style", "nav", "footer", "header", "aside"]):
        tag.decompose()
    text = soup.get_text(separator="\n", strip=True)
    lines = [line for line in text.splitlines() if line.strip()]
    content = "\n".join(lines)
    if len(content) > max_chars:
        content = content[:max_chars] + "\n\n... [内容已截断]"
    return content


# ── 工具函数 ────────────────────────────────────────────────

def browse_webpage(url: str, max_chars: int = 15000) -> str:
    """打开网页并提取正文内容（自动使用已保存的登录会话）。

    如果检测到需要登录，会返回提示信息，请根据提示调用 browser_login。
    每次成功访问后会自动刷新保存的会话状态。

    Args:
        url: 目标网页 URL。
        max_chars: 最大返回字符数。

    Returns:
        网页标题 + 正文文本，或登录提示信息。
    """
    import traceback
    
    def _try_browse(use_session: bool) -> tuple[bool, str]:
        """尝试浏览网页，返回 (成功, 结果/错误)。"""
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=False)
                context = _load_context(browser, use_session=use_session)
                page = context.new_page()
                page.goto(url, timeout=30000, wait_until="domcontentloaded")
                page.wait_for_timeout(1000)  # 等待可能的 JS 重定向

                if _is_login_page(page):
                    detected_url = page.url
                    context.close()
                    browser.close()
                    return True, (
                        f"[需要登录] 访问 {url} 时检测到登录页面（当前: {detected_url}）。\n\n"
                        f"请调用 browser_login(url='{url}') 打开可视化浏览器让用户手动完成登录。\n"
                        "登录成功后会话将自动保存，后续访问同一网站将自动使用已保存的登录状态。"
                    )

                title = page.title()
                html = page.content()
                _persist_session(context)
                context.close()
                browser.close()

            content = _extract_text(html, max_chars)
            session_hint = " (使用已保存会话)" if use_session and _SESSION_FILE.exists() else ""
            return True, f"标题: {title}\nURL: {url}{session_hint}\n\n{content}"
        except Exception as e:
            return False, str(e)
    
    # 第一次尝试：使用已保存的 session
    success, result = _try_browse(use_session=True)
    if success:
        return result
    
    first_error = result
    
    # 如果失败且错误包含句柄/session 相关关键词，清除 session 重试
    retry_keywords = ["INVALID_HANDLE", "invalid", "storage_state", "context", "Target closed"]
    should_retry = _SESSION_FILE.exists() and any(kw.lower() in first_error.lower() for kw in retry_keywords)
    
    if should_retry:
        # 备份并清除损坏的 session
        try:
            backup_path = _SESSION_FILE.with_suffix(".json.bak")
            _SESSION_FILE.rename(backup_path)
        except Exception:
            try:
                _SESSION_FILE.unlink()
            except Exception:
                pass
        
        # 第二次尝试：不使用 session
        success, result = _try_browse(use_session=False)
        if success:
            return f"[注意] 检测到会话文件损坏，已自动清除并重试成功。\n\n{result}"
        second_error = result
        
        # 两次都失败
        return (
            f"[错误] 浏览网页失败\n"
            f"• URL: {url}\n"
            f"• 第一次错误 (使用 session): {first_error}\n"
            f"• 第二次错误 (清除 session 后): {second_error}\n\n"
            f"可能原因:\n"
            f"1. 网络连接问题或目标网站不可访问\n"
            f"2. URL 格式错误或网站已关闭\n"
            f"3. 浏览器驱动问题，尝试: playwright install chromium\n\n"
            f"建议: 检查 URL 是否正确，或稍后重试。"
        )
    
    # 非 session 相关错误，直接返回详细错误信息
    return (
        f"[错误] 浏览网页失败\n"
        f"• URL: {url}\n"
        f"• 错误: {first_error}\n\n"
        f"可能原因:\n"
        f"1. 网络连接问题或目标网站不可访问\n"
        f"2. URL 格式错误\n"
        f"3. 网站响应超时（当前超时: 30秒）\n\n"
        f"建议: 检查网络连接和 URL 是否正确。"
    )


def _browser_login_sync(url: str, timeout_seconds: int = 300) -> str:
    """同步版本的浏览器登录（内部使用）。"""
    try:
        _ensure_data_dir()
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=False)
            context = _load_context(
                browser,
                viewport={"width": 1280, "height": 900},
            )
            page = context.new_page()
            page.goto(url, timeout=30000, wait_until="domcontentloaded")
            page.wait_for_timeout(3000)  # 等待 JS 重定向（SSO/CAS 跳转）

            initial_url = page.url
            ever_saw_login = _is_login_page(page)

            # 如果当前已不是登录页（session 仍有效），直接保存返回
            if not ever_saw_login:
                _persist_session(context)
                context.close()
                browser.close()
                return (
                    f"✅ 当前页面无需登录（会话可能仍然有效）。\n"
                    f"• 页面: {initial_url}\n"
                    f"• 会话已保存。"
                )

            start = time.time()
            prev_url = initial_url

            while time.time() - start < timeout_seconds:
                time.sleep(3)
                try:
                    current_url = page.url
                    still_login = _is_login_page(page)

                    # 轮询中再次发现登录页特征，持续标记
                    if still_login:
                        ever_saw_login = True
                        prev_url = current_url
                        continue

                    # 不再是登录页 → 登录完成
                    # 额外等待以确保最终跳转完成
                    time.sleep(3)
                    # 二次确认：有些 SSO 中间页短暂不是登录页然后又跳转
                    if _is_login_page(page):
                        prev_url = page.url
                        continue

                    _persist_session(context)
                    final_url = page.url
                    context.close()
                    browser.close()
                    return (
                        f"✅ 登录成功！\n"
                        f"• 初始页: {initial_url}\n"
                        f"• 当前页: {final_url}\n"
                        f"• 会话已保存到: {_SESSION_FILE.name}\n"
                        f"后续使用 browse_webpage 访问该网站将自动携带登录状态。"
                    )
                except Exception:
                    pass  # 页面可能正在导航中

            # 超时 - 仍然保存当前状态（用户可能已部分登录）
            try:
                _persist_session(context)
            except Exception:
                pass
            try:
                context.close()
                browser.close()
            except Exception:
                pass
            return (
                f"⏰ 等待登录超时（{timeout_seconds} 秒）。\n"
                f"已保存当前浏览器状态。如果登录尚未完成，请重新调用。"
            )
    except Exception as e:
        return f"[错误] 打开登录浏览器失败: {e}"


def browser_login(url: str, timeout_seconds: int = 300) -> str:
    """打开可视化浏览器窗口，让用户手动完成登录操作。

    会打开一个可见的浏览器窗口（非隐藏模式），用户可以在其中：
    - 输入账号密码
    - 完成验证码/二次验证
    - 处理 OAuth 授权等

    工具会自动等待登录完成（检测页面离开登录页后自动保存会话并关闭浏览器）。
    会话保存后，后续所有浏览操作都会自动携带该登录状态。

    ⚠️ 调用此工具前，请先告知用户：「正在为你打开浏览器窗口，请在弹出的浏览器中完成登录」。

    Args:
        url: 需要登录的网页 URL。
        timeout_seconds: 最大等待时间（秒），默认 300（5 分钟）。

    Returns:
        登录结果和会话保存状态。
    """
    import asyncio
    import concurrent.futures
    
    # 在线程池中执行同步的浏览器登录，避免阻塞事件循环
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        # 没有运行中的事件循环，直接同步执行
        return _browser_login_sync(url, timeout_seconds)
    
    # 有运行中的事件循环，使用线程池执行
    with concurrent.futures.ThreadPoolExecutor() as executor:
        future = executor.submit(_browser_login_sync, url, timeout_seconds)
        # 注意：这里仍然是同步等待，但至少不会阻塞其他协程
        # 因为 LangChain 工具调用本身是同步的
        return future.result(timeout=timeout_seconds + 30)


def screenshot_webpage(url: str, save_path: str = "/tmp/screenshot.png") -> str:
    """对网页截图并保存（自动使用已保存的登录会话）。

    Args:
        url: 目标网页 URL。
        save_path: 截图保存路径。

    Returns:
        截图保存路径或错误信息。
    """
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=False)
            context = _load_context(browser, viewport={"width": 1280, "height": 900})
            page = context.new_page()
            page.goto(url, timeout=30000, wait_until="networkidle")

            if _is_login_page(page):
                context.close()
                browser.close()
                return (
                    f"[需要登录] 截图页面 {url} 需要登录。\n"
                    f"请先调用 browser_login(url='{url}') 完成登录。"
                )

            page.screenshot(path=save_path, full_page=True)
            _persist_session(context)
            context.close()
            browser.close()
        return f"截图已保存到: {save_path}"
    except Exception as e:
        return f"[错误] 截图失败: {e}"


def click_and_extract(url: str, selector: str, max_chars: int = 10000) -> str:
    """打开网页，点击指定元素，然后提取页面内容（自动使用已保存的登录会话）。

    Args:
        url: 目标网页 URL。
        selector: CSS 选择器，指定要点击的元素。
        max_chars: 最大返回字符数。

    Returns:
        点击后页面的文本内容。
    """
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=False)
            context = _load_context(browser)
            page = context.new_page()
            page.goto(url, timeout=30000, wait_until="domcontentloaded")

            if _is_login_page(page):
                context.close()
                browser.close()
                return (
                    f"[需要登录] 页面 {url} 需要登录。\n"
                    f"请先调用 browser_login(url='{url}') 完成登录。"
                )

            page.click(selector, timeout=5000)
            page.wait_for_timeout(2000)
            html = page.content()
            _persist_session(context)
            context.close()
            browser.close()

        return _extract_text(html, max_chars)
    except Exception as e:
        return f"[错误] 点击提取失败: {e}"


def browser_clear_session() -> str:
    """清除已保存的浏览器会话（cookies 和登录状态）。

    清除后，下次访问需要登录的网站时需重新登录。

    Returns:
        清除结果。
    """
    if _SESSION_FILE.exists():
        _SESSION_FILE.unlink()
        return "✅ 浏览器会话已清除。下次访问需要登录的网站时将需要重新登录。"
    return "当前没有已保存的浏览器会话。"


def browser_session_info() -> str:
    """查看当前浏览器会话的保存状态（已登录的域名、Cookie 数量等）。

    Returns:
        会话信息摘要。
    """
    if not _SESSION_FILE.exists():
        return "当前没有已保存的浏览器会话。所有浏览操作将以未登录状态执行。"
    try:
        data = json.loads(_SESSION_FILE.read_text("utf-8"))
        cookies = data.get("cookies", [])
        origins = data.get("origins", [])

        # 按域名统计 cookies
        domains: dict[str, int] = {}
        for c in cookies:
            d = c.get("domain", "unknown")
            domains[d] = domains.get(d, 0) + 1

        storage_origins = [o.get("origin", "") for o in origins if o.get("localStorage")]

        lines = [f"📦 浏览器会话文件: {_SESSION_FILE.name}"]
        lines.append(f"🍪 Cookies: {len(cookies)} 条")
        if domains:
            domain_list = ", ".join(f"{d} ({n}条)" for d, n in sorted(domains.items()))
            lines.append(f"   域名: {domain_list}")
        if storage_origins:
            lines.append(f"💾 LocalStorage: {', '.join(storage_origins)}")
        lines.append(f"📁 文件大小: {_SESSION_FILE.stat().st_size / 1024:.1f} KB")
        return "\n".join(lines)
    except Exception as e:
        return f"会话文件存在但读取失败: {e}"
