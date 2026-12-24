"""Shared executable settings for local media scripts."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

FFMPEG = os.environ.get("KOUBO_FFMPEG", "ffmpeg")
FFPROBE = os.environ.get("KOUBO_FFPROBE", "ffprobe")
WHISPER = os.environ.get("KOUBO_WHISPER", "whisper-cli")


def run_whisper(args, **options):
    if os.environ.get("KOUBO_WHISPER_PYTHON") == "1":
        adapter = Path(__file__).with_name("whisper_transcribe.py")
        return subprocess.run([sys.executable, str(adapter), *args], check=True, **options)
    if os.name != "nt":
        return subprocess.run([WHISPER, *args], check=True, **options)

    # Windows console builds can decode argv with the ANSI code page. Whisper's
    # response-file loader preserves the UTF-8 model path and Chinese prompt.
    with tempfile.NamedTemporaryFile(dir=".", prefix="whisper-", suffix=".args", delete=False,
                                     mode="w", encoding="utf-8", newline="\n") as file:
        arguments = Path(file.name)
        file.write("\n".join(map(str, args)) + "\n")
    try:
        return subprocess.run([WHISPER, "@" + arguments.name], check=True, **options)
    finally:
        arguments.unlink(missing_ok=True)
