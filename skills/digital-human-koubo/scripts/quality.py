"""Report an independent transcript and four review stills from a raw take."""
import difflib
import json
import os
from pathlib import Path
from media_tools import FFMPEG, FFPROBE, run_whisper
import re
import subprocess
import sys
import tempfile

sid, task, lang, expected = sys.argv[1:]
src = f"gen/renoise-{task}.mp4"
folder = Path("qa") / sid
folder.mkdir(parents=True, exist_ok=True)
duration = float(subprocess.check_output([
    FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src,
], text=True))
with tempfile.TemporaryDirectory(dir=folder) as tmp:
    work = Path(os.path.relpath(tmp))
    wav = work / "speech.wav"
    transcript = work / "speech"
    subprocess.run([FFMPEG, "-v", "error", "-i", src, "-ar", "16000", "-ac", "1", str(wav)], check=True)
    model = os.environ.get("WHISPER_MODEL") or os.path.expanduser("~/models/ggml-medium-q5_0.bin")
    run_whisper(["-m", model, "-l", lang, "-oj", "-of", str(transcript), "-f", str(wav)],
                stdout=subprocess.DEVNULL)
    data = json.loads(transcript.with_suffix(".json").read_text(encoding="utf-8"))

def normalize(sentence):
    return re.sub(r"[\W_]", "", sentence, flags=re.UNICODE).casefold()

heard = "".join(chunk["text"] for chunk in data["transcription"] if not chunk["text"].strip().startswith("["))
accuracy = round(difflib.SequenceMatcher(None, normalize(expected), normalize(heard)).ratio(), 3)
frames = []
for i, position in enumerate((0.12, 0.35, 0.62, 0.85), 1):
    path = folder / f"frame-{i}.jpg"
    subprocess.run([
        FFMPEG, "-v", "error", "-y", "-ss", f"{duration * position:.3f}", "-i", src,
        "-frames:v", "1", "-vf", "scale=640:-2", str(path),
    ], check=True)
    frames.append(str(path.resolve()))
result = dict(id=sid, taskId=task, expected=expected, heard=heard, accuracy=accuracy, needsListening=accuracy < 0.85,
              frames=frames, visualReview="pending", seconds=duration, preview=str(Path(src).resolve()))
(folder / "report.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(result, ensure_ascii=False))
