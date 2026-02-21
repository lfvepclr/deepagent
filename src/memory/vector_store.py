"""Qdrant 向量存储层 — 基于 langchain-qdrant + Dashscope Embedding。

提供语义搜索能力，Document.page_content = "topic_heading: content" 拼接以提升语义质量。
"""

from __future__ import annotations

import logging
from pathlib import Path

from langchain_core.documents import Document
from langchain_openai import OpenAIEmbeddings
from langchain_qdrant import QdrantVectorStore
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams

from config import settings

logger = logging.getLogger(__name__)

_COLLECTION_NAME = "memories"


def _create_embeddings() -> OpenAIEmbeddings:
    """创建 Dashscope embedding 实例。"""
    return OpenAIEmbeddings(
        model=settings.embedding_model,
        base_url=settings.dashscope_base_url,
        api_key=settings.dashscope_api_key,
        dimensions=settings.embedding_dimensions,
        check_embedding_ctx_length=False,  # Dashscope 不支持 token 输入，关闭分词
    )


def _create_qdrant_client(qdrant_dir: str) -> QdrantClient:
    """创建 on-disk 模式的 Qdrant 客户端。"""
    Path(qdrant_dir).mkdir(parents=True, exist_ok=True)
    return QdrantClient(path=qdrant_dir)


class VectorMemoryStore:
    """基于 langchain-qdrant 的向量记忆存储。

    封装 QdrantVectorStore，提供简洁的存取接口。
    """

    def __init__(self, qdrant_dir: str | None = None) -> None:
        self._qdrant_dir = qdrant_dir or settings.qdrant_dir
        self._embeddings = _create_embeddings()
        self._client = _create_qdrant_client(self._qdrant_dir)

        # 检查集合是否存在，不存在则创建
        existing = [c.name for c in self._client.get_collections().collections]
        if _COLLECTION_NAME not in existing:
            self._client.create_collection(
                collection_name=_COLLECTION_NAME,
                vectors_config=VectorParams(
                    size=settings.embedding_dimensions,
                    distance=Distance.COSINE,
                ),
            )

        self._store = QdrantVectorStore(
            client=self._client,
            collection_name=_COLLECTION_NAME,
            embedding=self._embeddings,
        )

    # ── 写入 ──────────────────────────────────────────────────

    def add(
        self,
        content: str,
        topic_heading: str = "",
        metadata: dict | None = None,
    ) -> list[str]:
        """存储一条记忆到向量库。

        page_content = "topic_heading: content"（拼接 topic 提升语义质量）。

        Returns:
            Qdrant 返回的 ID 列表。
        """
        page_content = f"{topic_heading}: {content}" if topic_heading else content
        meta = metadata or {}
        if topic_heading:
            meta["topic_heading"] = topic_heading

        doc = Document(page_content=page_content, metadata=meta)
        ids = self._store.add_documents([doc])
        return ids

    # ── 查询 ──────────────────────────────────────────────────

    def search(self, query: str, top_k: int = 5) -> list[dict]:
        """语义搜索，返回相似度排序的结果。

        Returns:
            [{"content", "score", "metadata", "qdrant_id"}, ...]
        """
        results = self._store.similarity_search_with_score(query, k=top_k)
        return [
            {
                "content": doc.page_content,
                "score": score,
                "metadata": doc.metadata,
                "qdrant_id": doc.metadata.get("_id", ""),
            }
            for doc, score in results
        ]

    def search_topics(self, query: str, top_k: int = 3, score_threshold: float = 0.8) -> list[dict]:
        """搜索最匹配的 topic（用于存入记忆时的 topic 路由）。

        只返回 score >= threshold 的结果。
        """
        results = self._store.similarity_search_with_score(query, k=top_k)
        return [
            {
                "content": doc.page_content,
                "score": score,
                "metadata": doc.metadata,
            }
            for doc, score in results
            if score >= score_threshold
        ]

    # ── 删除 ──────────────────────────────────────────────────

    def delete(self, qdrant_ids: list[str]) -> bool:
        """按 Qdrant ID 删除向量。"""
        try:
            self._store.delete(qdrant_ids)
            return True
        except Exception as e:
            logger.warning("向量删除失败: %s", e)
            return False

    # ── 统计 ──────────────────────────────────────────────────

    def count(self) -> int:
        """返回向量总数。"""
        try:
            info = self._client.get_collection(_COLLECTION_NAME)
            return info.points_count
        except Exception:
            return 0
