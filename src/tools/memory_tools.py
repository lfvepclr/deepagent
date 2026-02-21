"""记忆管理工具 — Agent 可调用的长期记忆操作。

使用 Topic Markdown 存储 + Qdrant 向量索引。
"""

from __future__ import annotations

from memory.manager import get_memory_manager


def _get_manager():
    return get_memory_manager()


def save_memory(text: str, tags: str = "") -> str:
    """将一段重要信息保存到长期记忆库（Markdown + 向量索引）。

    系统会自动为内容匹配或创建主题分类，无需手动指定。

    应主动保存：用户偏好、重要结论、学到的新知识、操作记录等。

    Args:
        text: 要保存的内容。
        tags: 可选标签（如 'user_pref', 'fact', 'task', 'learned'）。

    Returns:
        保存结果。
    """
    return _get_manager().save(content=text, tags=tags)


def search_memory(query: str, top_k: int = 5) -> str:
    """从长期记忆库中语义搜索相关记忆。

    应在每次对话开始时主动查询，以回忆相关背景。

    Args:
        query: 搜索查询文本（支持语义理解）。
        top_k: 返回最相关的前 N 条，默认 5。

    Returns:
        匹配的记忆列表。
    """
    mgr = _get_manager()
    stats = mgr.count()
    if stats["topics"] == 0:
        return "记忆库为空，暂无可搜索内容。"
    results = mgr.search(query=query, top_k=top_k)
    if not results:
        return f"未找到与 '{query}' 相关的记忆。"

    lines: list[str] = []
    for i, item in enumerate(results, 1):
        topic = item.get("topic_heading", "")
        score = item.get("score")
        content = item.get("content", "")[:200]
        keywords = item.get("keywords", [])

        topic_str = f"[{topic}] " if topic else ""
        kw_str = f" 关键词:{','.join(keywords)}" if keywords else ""
        score_str = f" (相关度: {score:.2f})" if score is not None else ""
        lines.append(f"{i}. {topic_str}{kw_str}{score_str}\n   {content}")

    return "\n\n".join(lines)


def list_memories(limit: int = 20) -> str:
    """列出长期记忆库中的所有主题。

    Args:
        limit: 最多返回条数，默认 20。

    Returns:
        主题列表。
    """
    mgr = _get_manager()
    stats = mgr.count()
    if stats["topics"] == 0:
        return "记忆库为空。"
    items = mgr.list_topics()
    lines: list[str] = []
    for i, item in enumerate(items[:limit], 1):
        heading = item.get("heading", "")
        date = item.get("date", "")
        keywords = item.get("keywords", [])
        preview = item.get("preview", "")
        kw_str = f" 关键词:{','.join(keywords)}" if keywords else ""
        date_str = f" ({date})" if date else ""
        lines.append(f"{i}. [{heading}]{date_str}{kw_str}\n   {preview}")
    return f"记忆库共 {stats['topics']} 个主题:\n\n" + "\n\n".join(lines)


def delete_memory(topic_heading: str) -> str:
    """从记忆库中删除指定主题。

    Args:
        topic_heading: 主题标题。

    Returns:
        删除结果。
    """
    return _get_manager().delete_topic(topic_heading)
