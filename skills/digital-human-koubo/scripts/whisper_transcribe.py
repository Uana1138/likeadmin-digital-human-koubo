"""Write the Whisper timing format consumed by quality.py and align.py."""
import argparse
import json
import os
from pathlib import Path
import wave

import numpy as np
from pywhispercpp.model import Model


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("-m", required=True)
    parser.add_argument("-l", required=True)
    parser.add_argument("-f", required=True)
    parser.add_argument("-of", required=True)
    parser.add_argument("-oj", action="store_true")
    parser.add_argument("-ml", type=int, default=0)
    parser.add_argument("--prompt", default="")
    args = parser.parse_args()
    with wave.open(args.f, "rb") as narration:
        if (narration.getnchannels(), narration.getsampwidth(), narration.getframerate()) != (1, 2, 16000):
            raise ValueError("Whisper requires mono, 16 kHz PCM audio.")
        samples = np.frombuffer(narration.readframes(narration.getnframes()), dtype="<i2").astype(np.float32)
    options = dict(
        language=args.l, n_threads=min(4, os.cpu_count() or 1),
        print_progress=False, print_realtime=False, print_timestamps=False,
    )
    if args.prompt:
        options["initial_prompt"] = args.prompt
    if args.ml:
        options.update(max_len=args.ml, token_timestamps=True)
    model = Model(args.m, **options)
    segments = model.transcribe(samples / 32768.0)
    result = {"transcription": [
        {"text": part.text, "offsets": {"from": 10 * part.t0, "to": 10 * part.t1}}
        for part in segments
    ]}
    Path(args.of + ".json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
