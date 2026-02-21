"""网页搜索工具 - API 优先 + 多浏览器兜底降级链。

降级顺序:
  1. Tavily Search API（专为 AI 设计，需 TAVILY_API_KEY）
  2. DuckDuckGo API（免费，无需 Key）
  3. Playwright 浏览器搜索（Google → Bing → Baidu 依次尝试）
"""

from __future__ import annotations

import logging
import time
from typing import Any

logger = logging.getLogger(__name__)


# ── 对外暴露的工具函数 ──────────────────────────────────────

def web_search(
    query: str,
    max_results: int = 8,
) -> str:
    """搜索网页，返回格式化结果。

    自动降级：Tavily API → DuckDuckGo → 浏览器搜 Google → Bing → Baidu。

    Args:
        query: 搜索关键词。
        max_results: 最大返回结果数，默认 8。

    Returns:
        格式化的搜索结果（标题 + 摘要 + 链接）。
    """
    # 1) Tavily API（质量最高）
    result = _search_tavily(query, max_results)
    if result:
        return result

    # 2) DuckDuckGo API
    result = _search_ddgs(query, max_results)
    if result:
        return result

    # 3) 浏览器兜底：Google → Bing → Baidu
    for search_fn in (_search_google_browser, _search_bing_browser, _search_baidu_browser):
        result = search_fn(query, max_results)
        if result:
            return result

    return f"未找到与 '{query}' 相关的结果（所有搜索引擎均失败）。"


def web_news(
    query: str,
    max_results: int = 5,
) -> str:
    """搜索最新新闻。

    自动降级：Tavily News → DuckDuckGo News。

    Args:
        query: 搜索关键词。
        max_results: 最大返回结果数。

    Returns:
        格式化的新闻结果。
    """
    # 1) Tavily News
    result = _search_tavily_news(query, max_results)
    if result:
        return result

    # 2) DuckDuckGo News
    result = _search_ddgs_news(query, max_results)
    if result:
        return result

    return f"未找到与 '{query}' 相关的新闻（所有新闻源均失败）。"


# ── Tavily 搜索 ─────────────────────────────────────────────

def _search_tavily(query: str, max_results: int) -> str | None:
    """使用 Tavily Search API。"""
    try:
        from config import settings
        if not settings.tavily_api_key:
            return None

        from langchain_tavily import TavilySearch
        tool = TavilySearch(
            max_results=max_results,
            search_depth="basic",
            api_key=settings.tavily_api_key,
        )
        raw = tool.invoke({"query": query})
        # TavilySearch 返回字符串或列表
        if isinstance(raw, str):
            if raw and "no results" not in raw.lower():
                return raw
            return None
        if isinstance(raw, list) and raw:
            results = []
            for i, r in enumerate(raw, 1):
                title = r.get("title", "") or r.get("name", "")
                content = r.get("content", "") or r.get("snippet", "")
                url = r.get("url", "")
                results.append(f"{i}. **{title}**\n   {content}\n   🔗 {url}")
            return "\n\n".join(results)
        return None
    except Exception as e:
        logger.debug("Tavily search failed: %s", e)
        return None


def _search_tavily_news(query: str, max_results: int) -> str | None:
    """使用 Tavily Search API 搜索新闻。"""
    try:
        from config import settings
        if not settings.tavily_api_key:
            return None

        from langchain_tavily import TavilySearch
        tool = TavilySearch(
            max_results=max_results,
            search_depth="basic",
            topic="news",
            api_key=settings.tavily_api_key,
        )
        raw = tool.invoke({"query": query})
        if isinstance(raw, str):
            if raw and "no results" not in raw.lower():
                return raw
            return None
        if isinstance(raw, list) and raw:
            results = []
            for i, r in enumerate(raw, 1):
                title = r.get("title", "") or r.get("name", "")
                content = r.get("content", "") or r.get("snippet", "")
                url = r.get("url", "")
                results.append(f"{i}. **{title}**\n   {content}\n   🔗 {url}")
            return "\n\n".join(results)
        return None
    except Exception as e:
        logger.debug("Tavily news search failed: %s", e)
        return None


# ── DuckDuckGo 搜索 ─────────────────────────────────────────

def _search_ddgs(query: str, max_results: int, retries: int = 2) -> str | None:
    """使用 ddgs 搜索，带重试。"""
    try:
        from ddgs import DDGS
    except ImportError:
        return None

    for attempt in range(retries + 1):
        try:
            ddgs = DDGS()
            results = ddgs.text(query, max_results=max_results)
            if results:
                return _format_results(results)
        except Exception:
            if attempt < retries:
                time.sleep(1 * (attempt + 1))
                continue
    return None


def _search_ddgs_news(query: str, max_results: int) -> str | None:
    """使用 DuckDuckGo 搜索新闻。"""
    try:
        from ddgs import DDGS
        ddgs = DDGS()
        results = ddgs.news(query, max_results=max_results)
        if not results:
            return None
        lines: list[str] = []
        for i, r in enumerate(results, 1):
            title = r.get("title", "无标题")
            body = r.get("body", "")
            source = r.get("source", "")
            url = r.get("url", "")
            date = r.get("date", "")
            lines.append(f"{i}. **{title}** ({source}, {date})\n   {body}\n   🔗 {url}")
        return "\n\n".join(lines)
    except Exception as e:
        logger.debug("DuckDuckGo news search failed: %s", e)
        return None


# ── 浏览器搜索（Playwright）──────────────────────────────────

def _search_google_browser(query: str, max_results: int) -> str | None:
    """使用 Playwright 抓取 Google 搜索结果。"""
    try:
        from playwright.sync_api import sync_playwright
        from bs4 import BeautifulSoup

        url = f"https://www.google.com/search?q={query}&num={max_results}"
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.goto(url, timeout=15000, wait_until="domcontentloaded")
            page.wait_for_timeout(2000)
            html = page.content()
            browser.close()

        soup = BeautifulSoup(html, "lxml")
        results: list[dict[str, Any]] = []

        # Google 搜索结果
        for item in soup.select("div.g")[:max_results]:
            title_el = item.select_one("h3")
            link_el = item.select_one("a[href]")
            body_el = item.select_one("div[data-sncf]") or item.select_one(".VwiC3b")
            if title_el and link_el:
                href = link_el.get("href", "")
                if href.startswith("/url?q="):
                    href = href.split("/url?q=")[1].split("&")[0]
                results.append({
                    "title": title_el.get_text(strip=True),
                    "href": href,
                    "body": body_el.get_text(strip=True) if body_el else "",
                })

        if results:
            return _format_results(results)
    except Exception as e:
        logger.debug("Google browser search failed: %s", e)
    return None


def _search_bing_browser(query: str, max_results: int) -> str | None:
    """使用 Playwright 抓取 Bing 搜索结果。"""
    try:
        from playwright.sync_api import sync_playwright
        from bs4 import BeautifulSoup

        url = f"https://www.bing.com/search?q={query}&ensearch=0"
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.goto(url, timeout=15000, wait_until="domcontentloaded")
            page.wait_for_timeout(2000)
            html = page.content()
            browser.close()

        soup = BeautifulSoup(html, "lxml")
        results: list[dict[str, Any]] = []

        for item in soup.select("li.b_algo")[:max_results]:
            title_el = item.select_one("h2 a")
            body_el = item.select_one(".b_caption p") or item.select_one("p")
            if title_el:
                results.append({
                    "title": title_el.get_text(strip=True),
                    "href": title_el.get("href", ""),
                    "body": body_el.get_text(strip=True) if body_el else "",
                })

        if results:
            return _format_results(results)
    except Exception as e:
        logger.debug("Bing browser search failed: %s", e)
    return None


def _search_baidu_browser(query: str, max_results: int) -> str | None:
    """使用 Playwright 抓取 Baidu 搜索结果。"""
    try:
        from playwright.sync_api import sync_playwright
        from bs4 import BeautifulSoup

        url = f"https://www.baidu.com/s?wd={query}"
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()
            page.goto(url, timeout=15000, wait_until="domcontentloaded")
            page.wait_for_timeout(2000)
            html = page.content()
            browser.close()

        soup = BeautifulSoup(html, "lxml")
        results: list[dict[str, Any]] = []

        for item in soup.select("div.result, div.c-container")[:max_results]:
            title_el = item.select_one("h3 a")
            body_el = item.select_one(".c-abstract") or item.select_one("span.content-right_8Zs40")
            if title_el:
                results.append({
                    "title": title_el.get_text(strip=True),
                    "href": title_el.get("href", ""),
                    "body": body_el.get_text(strip=True) if body_el else "",
                })

        if results:
            return _format_results(results)
    except Exception as e:
        logger.debug("Baidu browser search failed: %s", e)
    return None


# ── 通用格式化 ───────────────────────────────────────────────

def _format_results(results: list[dict]) -> str:
    """统一格式化搜索结果。"""
    lines: list[str] = []
    for i, r in enumerate(results, 1):
        title = r.get("title", "无标题")
        body = r.get("body", "")
        href = r.get("href", r.get("url", ""))
        lines.append(f"{i}. **{title}**\n   {body}\n   🔗 {href}")
    return "\n\n".join(lines)
