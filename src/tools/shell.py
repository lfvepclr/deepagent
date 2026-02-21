"""Shell 工具 - 通过 zsh 执行命令行命令。"""

from __future__ import annotations

import asyncio
import subprocess


def run_shell(
    command: str,
    timeout: int = 60,
    working_dir: str | None = None,
) -> str:
    """在 zsh 中执行命令并返回输出。

    Args:
        command: 要执行的 shell 命令。
        timeout: 超时时间（秒），默认 60。
        working_dir: 工作目录，默认为当前目录。

    Returns:
        命令的 stdout + stderr 合并输出，最多截取前 8000 字符。
    """
    try:
        result = subprocess.run(
            ["/bin/zsh", "-c", command],
            capture_output=True,
            text=True,
            timeout=timeout,
            cwd=working_dir,
        )
        output = ""
        if result.stdout:
            output += result.stdout
        if result.stderr:
            output += ("\n--- stderr ---\n" + result.stderr) if output else result.stderr
        if result.returncode != 0:
            output += f"\n[退出码: {result.returncode}]"
        return (output.strip() or "[命令已执行，无输出]")[:8000]
    except subprocess.TimeoutExpired:
        return f"[错误] 命令超时（>{timeout}秒）: {command}"
    except Exception as e:
        return f"[错误] 执行失败: {e}"


async def arun_shell(
    command: str,
    timeout: int = 60,
    working_dir: str | None = None,
) -> str:
    """异步版本的 run_shell。"""
    try:
        proc = await asyncio.create_subprocess_shell(
            command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=working_dir,
            executable="/bin/zsh",
        )
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        output = ""
        if stdout:
            output += stdout.decode()
        if stderr:
            output += ("\n--- stderr ---\n" + stderr.decode()) if output else stderr.decode()
        if proc.returncode != 0:
            output += f"\n[退出码: {proc.returncode}]"
        return (output.strip() or "[命令已执行，无输出]")[:8000]
    except asyncio.TimeoutError:
        return f"[错误] 命令超时（>{timeout}秒）: {command}"
    except Exception as e:
        return f"[错误] 执行失败: {e}"
