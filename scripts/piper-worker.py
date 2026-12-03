"""
Piper for Lignée (voice.js): reads text aloud with a natural voice, on this computer.

Started once by the server, it keeps the voice in memory: one request per line on stdin,
{"text": "...", "out": "/path/to/file.wav"}, one answer per line on stdout, {"ok": true} or
{"error": ...}. The first line written, {"ready": true}, says the voice is loaded.

    python piper-worker.py <voice.onnx>   (its .onnx.json beside it)

Piper (free software, GPL) and its French voices: docs/features/voice.md.
"""
import json
import sys
import wave

from piper import PiperVoice, SynthesisConfig

# A little slower than Piper's pace: names and dates are heard better
CONFIG = SynthesisConfig(length_scale=1.08)


def main():
    voice = PiperVoice.load(sys.argv[1])
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        try:
            req = json.loads(line)
            with wave.open(req["out"], "wb") as wav:
                voice.synthesize_wav(str(req.get("text", "")), wav, syn_config=CONFIG)
            print(json.dumps({"ok": True}), flush=True)
        except Exception as e:  # one bad request must not stop the voice
            print(json.dumps({"error": str(e)}), flush=True)


if __name__ == "__main__":
    main()
