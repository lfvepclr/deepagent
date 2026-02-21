"""配置管理模块 - 模型、API Key、可用模型列表。"""

from __future__ import annotations

from pathlib import Path

from dotenv import load_dotenv
from pydantic import BaseModel, Field, model_validator
from pydantic_settings import BaseSettings

# 加载 .env
_env_path = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(_env_path)

_DEFAULT_QDRANT_DIR = str(Path(__file__).resolve().parents[1] / "data" / "qdrant")
_DEFAULT_TOPICS_FILE = str(Path(__file__).resolve().parents[1] / "data" / "topics.md")


class ModelConfig(BaseModel):
    """单个模型的配置。"""

    name: str
    display_name: str
    base_url: str = ""
    api_key: str = ""
    temperature: float = 0.7
    max_tokens: int = 4096


class AppConfig(BaseSettings):
    """应用全局配置，自动从环境变量读取。"""

    model_config = {"env_prefix": "", "extra": "ignore"}

    # Dashscope 连接信息
    dashscope_api_key: str = Field(default="", alias="DASHSCOPE_API_KEY")
    dashscope_base_url: str = Field(
        default="https://dashscope.aliyuncs.com/compatible-mode/v1",
        alias="DASHSCOPE_BASE_URL",
    )

    # 默认模型
    default_model: str = Field(default="MiniMax-M2.1", alias="DEFAULT_MODEL")

    # Qdrant 向量数据库持久化路径
    qdrant_dir: str = Field(default=_DEFAULT_QDRANT_DIR, alias="QDRANT_DIR")

    # Topics Markdown 文件路径（替代 SQLite）
    topics_file: str = Field(default=_DEFAULT_TOPICS_FILE, alias="TOPICS_FILE")

    # Embedding 模型配置
    embedding_model: str = Field(default="text-embedding-v3", alias="EMBEDDING_MODEL")
    embedding_dimensions: int = Field(default=1024, alias="EMBEDDING_DIMENSIONS")

    # Tavily Search API（可选）
    tavily_api_key: str = Field(default="", alias="TAVILY_API_KEY")

    # 钉钉机器人配置（Stream 模式）
    dingtalk_app_key: str = Field(default="", alias="DINGTALK_APP_KEY")
    dingtalk_app_secret: str = Field(default="", alias="DINGTALK_APP_SECRET")

    # 电脑操作 Agent 视觉模型
    vision_model: str = Field(default="qwen-vl-max", alias="VISION_MODEL")

    # 服务
    server_host: str = Field(default="0.0.0.0", alias="SERVER_HOST")
    server_port: int = Field(default=8000, alias="SERVER_PORT")

    # 预置可用模型列表
    models: list[ModelConfig] = Field(default_factory=list)

    @model_validator(mode="after")
    def _populate_models(self) -> "AppConfig":
        """如果 models 为空，则用预置模型列表填充。"""
        if not self.models:
            base = self.dashscope_base_url
            key = self.dashscope_api_key
            self.models = [
                ModelConfig(
                    name="MiniMax-M2.1",
                    display_name="MiniMax M2.1",
                    base_url=base,
                    api_key=key,
                ),
                ModelConfig(
                    name="qwen-plus",
                    display_name="通义千问 Plus",
                    base_url=base,
                    api_key=key,
                ),
                ModelConfig(
                    name="qwen-max",
                    display_name="通义千问 Max",
                    base_url=base,
                    api_key=key,
                ),
                ModelConfig(
                    name="qwen-turbo",
                    display_name="通义千问 Turbo",
                    base_url=base,
                    api_key=key,
                ),
                ModelConfig(
                    name="qwq-plus",
                    display_name="QwQ Plus (推理)",
                    base_url=base,
                    api_key=key,
                ),
                # 视觉模型（用于电脑操作 Agent）
                ModelConfig(
                    name="qwen-vl-max",
                    display_name="Qwen VL Max (视觉)",
                    base_url=base,
                    api_key=key,
                ),
                ModelConfig(
                    name="qwen-vl-plus",
                    display_name="Qwen VL Plus (视觉)",
                    base_url=base,
                    api_key=key,
                ),
            ]
        return self

    def get_model(self, name: str | None = None) -> ModelConfig:
        """根据名称获取模型配置，默认返回 default_model。"""
        target = name or self.default_model

        # 先检查预置模型
        for m in self.models:
            if m.name == target:
                return m

        # 预置模型中没有，则动态创建配置（使用 DashScope API）
        base = self.dashscope_base_url
        key = self.dashscope_api_key
        return ModelConfig(
            name=target,
            display_name=target,
            base_url=base,
            api_key=key,
        )


# 全局单例
settings = AppConfig()
