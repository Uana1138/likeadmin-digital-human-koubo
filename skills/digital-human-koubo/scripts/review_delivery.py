"""Prepare local review frames and compare three positions in each long-form export."""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from media_tools import FFMPEG

RATE = 8000
FPS = 30
WINDOW = .55
SEARCH = .07


def read_audio(path, at, length):
    data = subprocess.check_output([
        FFMPEG, "-v", "error", "-ss", f"{at:.6f}", "-i", path, "-t", f"{length:.6f}",
        "-vn", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "pipe:1",
    ])
    return np.frombuffer(data, dtype="<f4").astype(np.float64)


def audio_sync(export, at, duration, cover):
    lower, upper = SEARCH, duration - WINDOW - SEARCH
    if upper < lower:
        return {"withinTolerance": None, "reason": "片段太短"}
    candidates = sorted({max(lower, min(upper, at + offset)) for offset in (-.48, -.23, 0, .23, .48)})
    windows = [(t, read_audio(export["audio"], t, WINDOW)) for t in candidates]
    windows = [(t, signal) for t, signal in windows if signal.size == round(WINDOW * RATE)]
    if not windows:
        return {"withinTolerance": None, "reason": "音频窗口不完整"}
    sampled, signal = max(windows, key=lambda item: np.std(item[1]))
    signal -= signal.mean()
    if float(np.std(signal)) < .003:
        return {"at": round(sampled, 3), "withinTolerance": None, "reason": "取样位置接近静音"}
    wave = read_audio(export["video"], sampled + cover - SEARCH, WINDOW + 2 * SEARCH)
    size = signal.size
    if wave.size < size:
        return {"at": round(sampled, 3), "withinTolerance": None, "reason": "导出音频窗口不完整"}
    sums = np.r_[0., np.cumsum(wave)]
    powers = np.r_[0., np.cumsum(wave ** 2)]
    variance = powers[size:] - powers[:-size] - (sums[size:] - sums[:-size]) ** 2 / size
    scale = np.linalg.norm(signal) * np.sqrt(np.maximum(variance, 0.))
    scores = np.divide(np.correlate(wave, signal, mode="valid"), scale,
                       out=np.zeros_like(scale), where=scale > 0)
    index = int(np.argmax(scores))
    match = float(scores[index])
    delay = round((index / RATE - SEARCH) * 1000, 3)
    return {"at": round(sampled, 3), "offsetMs": delay, "correlation": round(match, 4),
            "withinTolerance": abs(delay) <= 10 if match >= .75 else None}


def read_picture(path, at):
    data = subprocess.check_output([
        FFMPEG, "-v", "error", "-ss", f"{at:.6f}", "-i", path,
        "-frames:v", "1", "-vf", "scale=96:54,format=gray", "-f", "rawvideo", "pipe:1",
    ])
    return np.frombuffer(data, dtype=np.uint8).astype(np.float32)


def picture_sync(export, at, duration, cover):
    if duration < 8 / FPS:
        return {"withinTolerance": None, "reason": "画面窗口太短"}
    center = max(3 / FPS, min(duration - 4 / FPS, round(at * FPS) / FPS))
    source = read_picture(export["picture"], center)
    options = []
    for shift in (0, -1, 1, -2, 2, -3, 3):
        target = read_picture(export["video"], center + cover + shift / FPS)
        if source.size and source.shape == target.shape:
            options.append((float(np.abs(source - target).mean()), shift))
    if not options:
        return {"at": round(center, 3), "withinTolerance": None, "reason": "没有可比较的画面"}
    error, shift = min(options, key=lambda item: item[0])
    tied = [frames for difference, frames in options if difference <= error + .20]
    clear = error <= 8 and (max(tied) - min(tied) <= 2)
    return {"at": round(center, 3), "offsetFrames": shift, "imageError": round(error, 3),
            "withinTolerance": abs(shift) <= 1 if clear else None}


def review_frames(spec, folder):
    video = spec["exports"][0]["video"]
    cover = spec["coverHold"]
    folder.mkdir(exist_ok=True)
    result = []
    for scene in spec["scenes"]:
        span = scene["b"] - scene["a"]
        if span <= 0:
            continue
        positions = (("start", scene["a"] + min(.15, span / 4)), ("middle", scene["a"] + span / 2))
        for label, at in positions:
            path = folder / f"{scene['id']}-{label}.jpg"
            subprocess.run([
                FFMPEG, "-v", "error", "-y", "-ss", f"{at + cover:.6f}", "-i", video,
                "-frames:v", "1", "-vf", "scale=720:-2", str(path),
            ], check=True)
            if path.is_file():
                result.append({"id": scene["id"], "point": label, "at": round(at + cover, 3), "image": str(path)})
    return result


def main():
    request, output = map(Path, sys.argv[1:])
    spec = json.loads(request.read_text(encoding="utf-8"))
    duration, cover = spec["duration"], spec["coverHold"]
    checks = []
    for export in spec["exports"]:
        for name, fraction in (("opening", .05), ("middle", .5), ("ending", .95)):
            at = duration * fraction
            checks.append({"ratio": export["ratio"], "point": name,
                           "audio": audio_sync(export, at, duration, cover),
                           "picture": picture_sync(export, at, duration, cover)})
    frames = review_frames(spec, output.parent / "review-frames")
    status = "checked" if len(frames) == 2 * len(spec["scenes"]) and all(
        point[kind]["withinTolerance"] is True for point in checks for kind in ("audio", "picture")
    ) else "needs_review"
    chapters = [{**chapter, "at": round(chapter["at"] + cover, 3), "until": round(chapter["until"] + cover, 3)}
                for chapter in spec["chapters"]]
    output.write_text(json.dumps({"status": status, "chapters": chapters, "checks": checks, "frames": frames},
                                 ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
