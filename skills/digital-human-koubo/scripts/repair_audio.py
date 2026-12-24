"""Replace selected phrases with supplied audio. The picture and total audio length stay aligned."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from media_tools import FFMPEG

RATE = 48000


def pcm(file, output, extra=()):
    subprocess.run([FFMPEG, '-v', 'error', '-y', '-protocol_whitelist', 'file,pipe', '-i', file,
                    *extra, '-vn', '-ac', '2', '-ar', str(RATE), '-f', 'f32le', output], check=True)


def main(source, plan, destination):
    repairs = json.loads(Path(plan).read_text(encoding='utf-8'))
    with tempfile.TemporaryDirectory(dir=Path(destination).parent) as scratch:
        scratch = Path(scratch)
        raw = scratch / 'master.pcm'
        pcm(source, raw)
        stream = np.memmap(raw, dtype='<f4', mode='r+').reshape(-1, 2)
        for item in repairs:
            a, b = (round(item[key] * RATE) for key in ('start', 'end'))
            if not 0 <= a < b <= len(stream):
                raise ValueError('修补时间超出本机音轨。')
            sa, sb = item['sourceFrom'], item['sourceTo']
            tempo = (sb - sa) / ((b - a) / RATE)
            if not .85 <= tempo <= 1.15:
                raise ValueError(item['id'] + ' 的替换音频与原时长相差超过允许范围，请调整切点。')
            replacement = scratch / 'phrase.pcm'
            pcm(item['file'], replacement, ['-af', f'atrim=start={sa}:end={sb},asetpts=PTS-STARTPTS,atempo={tempo:.8f}'])
            samples = np.fromfile(replacement, dtype='<f4').reshape(-1, 2)
            if samples.shape[0] < (b - a) * .85:
                raise ValueError(item['id'] + ' 的替换音频实际可读取范围不足。')
            length = b - a
            incoming = np.pad(samples, ((0, max(0, length - len(samples))), (0, 0)))[:length]
            current = stream[a:b]
            level = np.sqrt(np.mean(current ** 2, dtype=np.float64))
            replacement_level = np.sqrt(np.mean(incoming ** 2, dtype=np.float64))
            if level > 1e-4 and replacement_level > 1e-4:
                incoming *= min(2.5, max(.4, level / replacement_level))
            fade = min(round(.025 * RATE), length // 2)
            blend = np.ones((length, 1), dtype=np.float32)
            blend[:fade, 0] = np.linspace(0, 1, fade)
            blend[-fade:, 0] = np.linspace(1, 0, fade)
            stream[a:b] = np.clip(current * (1 - blend) + incoming * blend, -1, 1)
        stream.flush()
        del stream
        subprocess.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2',
                        '-i', raw, '-c:a', 'pcm_s16le', destination], check=True)


if __name__ == '__main__':
    main(*sys.argv[1:])
