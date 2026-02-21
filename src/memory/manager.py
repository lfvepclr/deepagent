"""MemoryManager — Topic Markdown 存储 + Qdrant 向量索引。

核心流程：
  存入: content --> Qdrant 向量搜索匹配已有 topic --> 匹配到则追加, 否则 LLM 生成新 topic
        --> "topic: content" 拼接 embedding 存入 Qdrant
        --> 追加到 topics.md 文件
  检索: query --> Qdrant 向量搜索 top_k --> 返回 topic 内容
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime
from dataclasses import dataclass, field
from pathlib import Path
from threading import Lock

from openai import OpenAI

from config import settings
from memory.vector_store import VectorMemoryStore

logger = logging.getLogger(__name__)

# ── LLM Prompts ──────────────────────────────────────────────

_TOPIC_PROMPT = """\
你是一个记忆分类助手。请为以下内容生成一个简短的主题标签。

内容：{content}

要求：
- 主题标签 2-6 个中文字（如 "Python环境配置"、"用户偏好设置"）
- 只输出主题标签，不要输出其他内容"""

_SUMMARIZE_PROMPT = """\
你是一个对话记忆归档助手。请分析以下对话片段，生成结构化摘要。

对话内容：
{conversation}

请严格以 JSON 格式输出（不要输出其他内容）：
{{
  "topic": "一个简短的主题标签（2-6个字，如'Python环境配置'、'网页爬虫讨论'）",
  "keywords": ["关键词1", "关键词2", "关键词3"],
  "summary": "一句话概括对话核心内容（不超过100字）",
  "detail": "保留重要细节和结论的摘要（不超过300字，包含关键信息、操作步骤、结论等）",
  "worth_saving": true或false（判断这段对话是否值得保存：纯问候、简单查询、闲聊等不值得保存）
}}"""

_MERGE_PROMPT = """\
你是一个对话记忆归档助手。以下有一条已有记忆和一段新对话，两者主题高度相关。
请将新对话的信息合并到已有记忆中，生成更新后的结构化摘要。

已有记忆：
主题：{old_topic}
内容：{old_content}

新增对话：
{conversation}

请严格以 JSON 格式输出（不要输出其他内容）：
{{
  "topic": "更新后的主题标签（2-6个字）",
  "keywords": ["关键词1", "关键词2", "关键词3"],
  "summary": "合并后的一句话概括（不超过100字）",
  "detail": "合并后保留全部重要细节的摘要（不超过500字）"
}}"""


# ── 数据结构 ──────────────────────────────────────────────────

@dataclass
class TopicEntry:
    """一个 Topic 条目。"""
    heading: str
    date: str
    keywords: list[str]
    content: str


@dataclass
class ConversationTurn:
    """一轮对话记录。"""
    user_msg: str
    assistant_text: str
    tools_used: list[str] = field(default_factory=list)
    timestamp: str = ""


# ── MemoryManager ────────────────────────────────────────────

class MemoryManager:
    """Topic Markdown 存储 + Qdrant 向量索引。"""

    ARCHIVE_THRESHOLD = 6
    MAX_BUFFER_CHARS = 5000
    TOPIC_MATCH_THRESHOLD = 0.75
    RECALL_SCORE_MIN = 0.25
    SIMILARITY_MERGE = 0.85

    def __init__(self, vector: VectorMemoryStore | None = None) -> None:
        self._topics_file = Path(settings.topics_file)
        self._vector = vector or VectorMemoryStore(settings.qdrant_dir)
        self._topics: dict[str, TopicEntry] = {}  # heading -> TopicEntry
        self._lock = Lock()
        self._buffer: list[ConversationTurn] = []
        self._total_turns = 0

        # LLM 客户端
        self._llm = OpenAI(
            api_key=settings.dashscope_api_key,
            base_url=settings.dashscope_base_url,
        )
        self._llm_model = settings.default_model

        self._load_topics()

    # ── Markdown 解析/保存 ───────────────────────────────────

    def _load_topics(self) -> None:
        """从 topics.md 文件加载已有 topics。"""
        if not self._topics_file.exists():
            self._topics_file.parent.mkdir(parents=True, exist_ok=True)
            self._topics_file.write_text("# Topics\n\n", encoding="utf-8")
            return

        content = self._topics_file.read_text(encoding="utf-8")
        self._topics = self._parse_markdown(content)
        logger.info("加载了 %d 个 topics", len(self._topics))

    def _parse_markdown(self, content: str) -> dict[str, TopicEntry]:
        """解析 Markdown 文件为 TopicEntry dict。"""
        topics: dict[str, TopicEntry] = {}
        # 按 ## 分割
        sections = re.split(r'\n(?=## )', content)
        for section in sections:
            if not section.strip() or section.strip().startswith("# Topics"):
                continue
            lines = section.strip().split("\n")
            if not lines or not lines[0].startswith("## "):
                continue
            heading = lines[0][3:].strip()
            date = ""
            keywords: list[str] = []
            content_lines: list[str] = []

            for line in lines[1:]:
                if line.startswith("**时间**:"):
                    # **时间**: 2025-01-15 | **关键词**: a, b, c
                    parts = line.split("|")
                    for part in parts:
                        part = part.strip()
                        if part.startswith("**时间**:"):
                            date = part.replace("**时间**:", "").strip()
                        elif part.startswith("**关键词**:"):
                            kw_str = part.replace("**关键词**:", "").strip()
                            keywords = [k.strip() for k in kw_str.split(",") if k.strip()]
                elif line.strip() == "---":
                    continue
                else:
                    content_lines.append(line)

            topic_content = "\n".join(content_lines).strip()
            if heading:
                topics[heading] = TopicEntry(
                    heading=heading,
                    date=date,
                    keywords=keywords,
                    content=topic_content,
                )
        return topics

    def _save_topics(self) -> None:
        """将所有 topics 写回 Markdown 文件。"""
        with self._lock:
            lines = ["# Topics\n"]
            for heading, entry in self._topics.items():
                lines.append(f"\n## {heading}\n")
                kw_str = ", ".join(entry.keywords) if entry.keywords else ""
                lines.append(f"**时间**: {entry.date} | **关键词**: {kw_str}\n")
                lines.append(f"\n{entry.content}\n")
                lines.append("\n---\n")
            self._topics_file.write_text("".join(lines), encoding="utf-8")

    # ── 存入记忆（Agent 工具调用）─────────────────────────────

    def save(self, content: str, tags: str = "") -> str:
        """存入一条记忆，自动路由到最匹配的 topic。

        Returns:
            结果描述字符串。
        """
        # 1. 搜索匹配的 topic
        topic_heading = self._route_topic(content)

        # 2. 追加或新建 topic
        now = datetime.now().strftime("%Y-%m-%d")
        if topic_heading in self._topics:
            # 追加到已有 topic
            entry = self._topics[topic_heading]
            entry.content += f"\n\n{content}"
            entry.date = now
        else:
            # 新建 topic
            self._topics[topic_heading] = TopicEntry(
                heading=topic_heading,
                date=now,
                keywords=[],
                content=content,
            )

        # 3. 保存 Markdown
        self._save_topics()

        # 4. 存入 Qdrant
        self._vector.add(
            content=content,
            topic_heading=topic_heading,
            metadata={"tags": tags},
        )

        return f"记忆已保存 [主题: {topic_heading}]"

    # ── 检索记忆 ──────────────────────────────────────────────

    def search(self, query: str, top_k: int = 5) -> list[dict]:
        """语义搜索记忆。

        Returns:
            [{"topic_heading", "content", "keywords", "score"}, ...]
        """
        vec_results = self._vector.search(query, top_k=top_k)
        enriched = []
        for r in vec_results:
            heading = r.get("metadata", {}).get("topic_heading", "")
            if heading and heading in self._topics:
                entry = self._topics[heading]
                enriched.append({
                    "topic_heading": heading,
                    "content": entry.content[:500],
                    "keywords": entry.keywords,
                    "date": entry.date,
                    "score": r.get("score", 0),
                })
            else:
                # 降级：使用 Qdrant 返回的数据
                enriched.append({
                    "topic_heading": heading or "未知",
                    "content": r.get("content", "")[:500],
                    "keywords": [],
                    "date": "",
                    "score": r.get("score", 0),
                })
        return enriched

    def list_topics(self) -> list[dict]:
        """列出所有 topics。"""
        return [
            {
                "heading": e.heading,
                "date": e.date,
                "keywords": e.keywords,
                "preview": e.content[:100],
            }
            for e in self._topics.values()
        ]

    def delete_topic(self, heading: str) -> str:
        """删除一个 topic。"""
        if heading not in self._topics:
            return f"未找到 topic: {heading}"
        del self._topics[heading]
        self._save_topics()
        # 注意：Qdrant 中的向量不删除（可以后续清理）
        return f"已删除 topic: {heading}"

    def count(self) -> dict:
        """返回统计信息。"""
        return {
            "topics": len(self._topics),
            "vectors": self._vector.count(),
        }

    # ── 智能回忆（server.py 自动注入）────────────────────────

    def recall(self, query: str, top_k: int = 3) -> str:
        """从 Qdrant 中检索相关长期记忆，返回格式化的上下文注入文本。"""
        try:
            if self._vector.count() == 0:
                return ""
            results = self.search(query=query, top_k=top_k)
            if not results:
                return ""

            relevant = [r for r in results if r.get("score", 0) > self.RECALL_SCORE_MIN]
            if not relevant:
                return ""

            lines: list[str] = []
            for i, r in enumerate(relevant, 1):
                topic = r.get("topic_heading", "")
                content = r.get("content", "")[:300]
                keywords = ", ".join(r.get("keywords", []))
                date = r.get("date", "")

                time_str = f" ({date})" if date else ""
                kw_str = f" 关键词:{keywords}" if keywords else ""
                topic_str = f"[{topic}]" if topic else ""
                lines.append(f"{i}. {topic_str}{time_str}{kw_str}\n   {content}")

            if not lines:
                return ""

            return (
                "\n\n[系统-长期记忆] 以下是与当前话题相关的历史记忆：\n"
                + "\n\n".join(lines)
                + "\n请在回答中自然地参考这些记忆，不要直接暴露系统提示。"
            )
        except Exception as e:
            logger.warning("长期记忆回忆失败: %s", e)
            return ""

    # ── Topic 路由 ────────────────────────────────────────────

    def _route_topic(self, content: str) -> str:
        """为内容找到最匹配的 topic，找不到则 LLM 生成新 topic。

        Returns:
            topic_heading
        """
        # 1. 向量搜索匹配已有 topic
        try:
            results = self._vector.search_topics(
                content,
                top_k=3,
                score_threshold=self.TOPIC_MATCH_THRESHOLD,
            )
            if results:
                heading = results[0].get("metadata", {}).get("topic_heading", "")
                if heading and heading in self._topics:
                    logger.info("Topic 路由：复用已有 [%s]", heading)
                    return heading
        except Exception as e:
            logger.warning("Topic 向量搜索失败: %s", e)

        # 2. LLM 生成新 topic
        topic_name = self._generate_topic_name(content)

        # 3. 检查是否已存在（LLM 可能生成已有名称）
        if topic_name in self._topics:
            return topic_name

        logger.info("Topic 路由：创建新 [%s]", topic_name)
        return topic_name

    def _generate_topic_name(self, content: str) -> str:
        """用 LLM 为内容生成主题名。"""
        try:
            prompt = _TOPIC_PROMPT.format(content=content[:500])
            response = self._llm.chat.completions.create(
                model=self._llm_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.3,
                max_tokens=50,
            )
            name = response.choices[0].message.content.strip()
            name = name.strip('"\'')
            if len(name) > 20:
                name = name[:20]
            return name or "未分类"
        except Exception as e:
            logger.warning("LLM 生成 topic 失败: %s", e)
            return "未分类"

    # ── 对话缓冲 + 自动归档 ──────────────────────────────────

    def add_turn(
        self,
        user_msg: str,
        assistant_text: str,
        tools: list[dict] | None = None,
        timestamp: str | None = None,
    ) -> None:
        """将一轮对话加入缓冲区。"""
        if not assistant_text or assistant_text.startswith("Agent 执行出错"):
            return
        tools_used = list({t["name"] for t in tools}) if tools else []
        ts = timestamp or datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        self._buffer.append(ConversationTurn(
            user_msg=user_msg,
            assistant_text=assistant_text,
            tools_used=tools_used,
            timestamp=ts,
        ))
        self._total_turns += 1

    def should_archive(self) -> bool:
        """判断是否应触发归档。"""
        if len(self._buffer) >= self.ARCHIVE_THRESHOLD:
            return True
        total_chars = sum(len(t.user_msg) + len(t.assistant_text) for t in self._buffer)
        return total_chars > self.MAX_BUFFER_CHARS

    async def archive(self) -> dict | None:
        """将缓冲区内容归档到长期记忆。"""
        if not self._buffer:
            return None

        conv_text = self._format_buffer()
        structured = await self._summarize(conv_text)
        if not structured:
            structured = self._fallback_summary(conv_text)

        # 检查是否值得保存
        if not structured.get("worth_saving", True):
            logger.info("对话内容不值得归档，跳过")
            self._buffer.clear()
            return None

        topic = structured.get("topic", "对话记录")
        keywords = structured.get("keywords", [])
        summary = structured.get("summary", "")
        detail = structured.get("detail", "")

        # 检查是否有可合并的相似记忆
        merged = False
        try:
            existing = self.search(f"{topic}: {summary}", top_k=1)
            if existing and existing[0].get("score", 0) >= self.SIMILARITY_MERGE:
                old = existing[0]
                merged_struct = await self._merge_memory(old, conv_text)
                if merged_struct:
                    heading = old.get("topic_heading", topic)
                    if heading in self._topics:
                        # 更新已有 topic
                        entry = self._topics[heading]
                        entry.content = merged_struct.get("detail", detail)
                        entry.keywords = merged_struct.get("keywords", keywords)
                        entry.date = datetime.now().strftime("%Y-%m-%d")
                        self._save_topics()
                        # 更新 Qdrant
                        self._vector.add(
                            content=merged_struct.get("detail", detail),
                            topic_heading=heading,
                        )
                        merged = True
                        logger.info("记忆演化：合并到 [%s]", heading)
        except Exception as e:
            logger.warning("记忆演化检查失败: %s", e)

        if not merged:
            # 新建或追加 topic
            now = datetime.now().strftime("%Y-%m-%d")
            if topic in self._topics:
                entry = self._topics[topic]
                entry.content += f"\n\n{detail or summary}"
                entry.keywords = list(set(entry.keywords + keywords))
                entry.date = now
            else:
                self._topics[topic] = TopicEntry(
                    heading=topic,
                    date=now,
                    keywords=keywords,
                    content=detail or summary,
                )
            self._save_topics()
            self._vector.add(
                content=detail or summary,
                topic_heading=topic,
                metadata={"tags": "archive"},
            )
            logger.info("新记忆归档：[%s] %s", topic, summary[:60])

        self._buffer.clear()
        return structured

    async def flush(self) -> dict | None:
        """强制归档剩余缓冲。"""
        if not self._buffer:
            return None
        return await self.archive()

    def clear(self) -> None:
        """重置缓冲区（不清除持久数据）。"""
        self._buffer.clear()
        self._total_turns = 0

    # ── 内部方法 ──────────────────────────────────────────────

    def _format_buffer(self) -> str:
        parts: list[str] = []
        for turn in self._buffer:
            tools_str = f"\n  [工具: {', '.join(turn.tools_used)}]" if turn.tools_used else ""
            response = turn.assistant_text[:500]
            if len(turn.assistant_text) > 500:
                response += "…"
            parts.append(f"[{turn.timestamp}] 用户: {turn.user_msg}\n助手: {response}{tools_str}")
        return "\n---\n".join(parts)

    async def _summarize(self, conversation: str) -> dict | None:
        try:
            import asyncio
            prompt = _SUMMARIZE_PROMPT.format(conversation=conversation)
            response = await asyncio.to_thread(
                self._llm.chat.completions.create,
                model=self._llm_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.3,
                max_tokens=800,
            )
            content = response.choices[0].message.content.strip()
            return self._parse_json(content)
        except Exception as e:
            logger.warning("LLM 摘要生成失败: %s", e)
            return None

    async def _merge_memory(self, old_memory: dict, conversation: str) -> dict | None:
        try:
            import asyncio
            prompt = _MERGE_PROMPT.format(
                old_topic=old_memory.get("topic_heading", ""),
                old_content=old_memory.get("content", ""),
                conversation=conversation,
            )
            response = await asyncio.to_thread(
                self._llm.chat.completions.create,
                model=self._llm_model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.3,
                max_tokens=1000,
            )
            content = response.choices[0].message.content.strip()
            return self._parse_json(content)
        except Exception as e:
            logger.warning("LLM 记忆合并失败: %s", e)
            return None

    def _fallback_summary(self, conversation: str) -> dict:
        lines = conversation.split("\n")
        first_user = ""
        for line in lines:
            if "用户:" in line:
                first_user = line.split("用户:")[-1].strip()[:50]
                break
        return {
            "topic": "对话记录",
            "keywords": [],
            "summary": first_user or conversation[:100],
            "detail": conversation[:500],
            "worth_saving": True,
        }

    @staticmethod
    def _parse_json(text: str) -> dict | None:
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            pass
        match = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(1).strip())
            except json.JSONDecodeError:
                pass
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            try:
                return json.loads(match.group(0))
            except json.JSONDecodeError:
                pass
        return None


# ── 模块级单例 ─────────────────────────────────────────────

_instance: MemoryManager | None = None


def get_memory_manager() -> MemoryManager:
    """获取全局唯一的 MemoryManager 实例（避免多个 QdrantClient 文件锁冲突）。"""
    global _instance
    if _instance is None:
        _instance = MemoryManager()
    return _instance
