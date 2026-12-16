"""Record new narration takes from the public product copy. Never upload footage or user recordings."""
import asyncio, json, os, subprocess, pathlib, edge_tts

takes = pathlib.Path(os.environ["VELO_TAKES"])
takes.mkdir(parents=True, exist_ok=True)
lines = json.loads(subprocess.check_output(["node", "-p", "JSON.stringify(require('./studio/voice.cjs').lines)"]))
async def record(i, cue):
    start, text = cue
    path = takes / f"{i}.wav"
    if path.exists():
        return
    raw = takes / f"{i}.mp3"
    room = (lines[i+1][0] if i+1 < len(lines) else 218) - start - .13
    rate = min(17, max(-3, round((len(text.split())/room - 2.44)*18)))
    for trial in range(4):
        try:
            await edge_tts.Communicate(text, "en-IN-NeerjaNeural", rate=f"{rate:+d}%").save(str(raw))
            subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-y", "-loglevel", "error", "-i", raw, "-af",
                "silenceremove=start_periods=1:start_threshold=-54dB:start_silence=0.045,areverse,silenceremove=start_periods=1:start_threshold=-54dB:start_silence=0.085,areverse",
                "-ar", "24000", "-ac", "1", "-c:a", "pcm_f32le", path], check=True)
            if path.stat().st_size < 20000: raise ValueError("empty")
            print(i, round(path.stat().st_size/96000/room,2),flush=True)
            break
        except Exception:
            path.unlink(missing_ok=True)
            if trial==3: raise
            await asyncio.sleep(2**trial)
async def main():
    for i in range(0,len(lines),2):
        await asyncio.gather(*(record(j,lines[j]) for j in range(i,min(i+2,len(lines)))))
asyncio.run(main())