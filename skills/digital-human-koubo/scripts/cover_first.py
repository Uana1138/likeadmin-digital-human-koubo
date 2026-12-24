#!/usr/bin/env python3
"""把封面图接到成片最前面，当开头帧（平台默认取首帧做封面）。
python3 cover_first.py <成片.mp4> <封面.jpg> <输出.mp4> [--hold 0.5]
封面停 hold 秒后硬切进正片；声音整体往后推 hold 秒，前面补静音。画幅、帧率跟成片一致，封面按画幅铺满居中裁切。"""
import argparse
import json
import subprocess

from media_tools import FFMPEG, FFPROBE

def probe(path):
    out = subprocess.run([FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,duration",
                          "-of", "json", path], capture_output=True, text=True, check=True).stdout
    s = json.loads(out)["streams"][0]
    a, b = s["r_frame_rate"].split("/")
    return s["width"], s["height"], round(int(a) / int(b)), float(s["duration"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('cover')
    parser.add_argument('output')
    parser.add_argument('--hold', type=float, default=0.5)
    parser.add_argument('--audio', help='从已对齐的本机 PCM 混音读取声音')
    args = parser.parse_args()
    src, cover, out, hold = args.source, args.cover, args.output, args.hold
    w, h, fps, seconds = probe(src)
    hold_frames = round(hold * fps)
    if hold_frames < 1:
        parser.error("封面至少停留一帧。")
    hold = hold_frames / fps
    total = round(seconds * fps + hold_frames) / fps
    samples = round(hold * 48000)
    audio_input = 2 if args.audio else 0
    fc = (f"[1:v]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,fps={fps},format=yuv420p,trim=duration={hold}[c];"
          f"[0:v]setsar=1,format=yuv420p[m];[c][m]concat=n=2:v=1:a=0[v];"
          f"[{audio_input}:a]asetpts=PTS-STARTPTS,aresample=48000,adelay={samples}S:all=1,alimiter=limit=0.79:level=false:latency=true,apad,atrim=duration={total:.6f}[a]")   # 重编 AAC 会让峰值抬高 0.5–1 dB，先限到约 -2 dBFS，编码后真峰值 ≤ -1
    subprocess.run([FFMPEG, "-y", "-v", "error", "-i", src, "-loop", "1", "-framerate", str(fps), "-t", str(hold), "-i", cover,
                    *(["-i", args.audio] if args.audio else []), "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], check=True)
    print(f"→ {out}（封面 {hold:g} 秒 + 正片）")


if __name__ == "__main__":
    main()
