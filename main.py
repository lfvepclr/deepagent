"""DeepAgent 启动入口。

用法:
  uv run python main.py           # 启动 Web 服务
  uv run python main.py dingtalk  # 启动钉钉机器人
"""

import sys
from pathlib import Path


# 将 src/ 加入模块搜索路径
_src = str(Path(__file__).resolve().parent / "src")
if _src not in sys.path:
    sys.path.insert(0, _src)


def main() -> None:
    """Web 服务启动入口。"""
    from server import main as serve
    serve()


def main_dingtalk() -> None:
    """钉钉机器人启动入口。"""
    from dingtalk_bot import start_dingtalk_bot
    start_dingtalk_bot()


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "web"
    
    if mode == "dingtalk":
        main_dingtalk()
    elif mode in ("web", ""):
        main()
    else:
        print(f"未知的启动模式: {mode}")
        print("可用模式: web, dingtalk")
        sys.exit(1)
