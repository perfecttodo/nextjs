# @auto-run
import json, math, pathlib, random, subprocess
from PIL import Image, ImageDraw

STORY_ID, LANG, FPS, W, H = "story_006", "cn", 30, 1280, 720
BASE = pathlib.Path(f"stories/{STORY_ID}")
OUT_MP4 = BASE / f"{STORY_ID}_{LANG}_exact.mp4"
imgs = [Image.open(p).convert("RGB") for p in sorted((BASE / "scenes").glob("scene_*.jpg"))]
assert len(imgs) == 3, f"Need 3 scenes, got {len(imgs)}"

j_path = next(p for p in pathlib.Path(".").rglob(f"{STORY_ID}_{LANG}.json") if "_backup" not in str(p) and "node_modules" not in str(p))
a_path = next(p for p in pathlib.Path(".").rglob(f"{STORY_ID}_exact.mp3") if f"/{LANG}/" in p.as_posix())
tokens = json.loads(j_path.read_text(encoding="utf-8"))["tokens"]

COMMA, END = {"，", "、", ","}, {"。", "！", "？", ".", "!", "?"}
PUNCT = COMMA | END
parsed, in_title, shift, splits, tmps = [], True, 0, [], []
for t in tokens:
    if len(t) == 1 and t[0] == 0:
        in_title = False
        continue
    txt = str(t[6][LANG]) if len(t) > 6 and isinstance(t[6], dict) and LANG in t[6] else str(t[0])
    parsed.append({"txt": txt, "s": int(t[3]) + shift, "e": int(t[4]) + shift, "title": in_title, "c": txt in COMMA, "end": txt in END})
    if txt in COMMA:
        splits.append(int(t[4]))
        shift += 400

sil = BASE / "sil_0.wav"
subprocess.run(["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-t", "0.40", str(sil)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
tmps.append(sil)
pts, clines = [0.0] + [m / 1000.0 for m in splits] + [None], []
for i in range(len(pts) - 1):
    seg = BASE / f"seg_{i:02d}.wav"
    cmd = ["ffmpeg", "-y", "-i", str(a_path), "-ss", f"{pts[i]:.3f}"] + (["-to", f"{pts[i+1]:.3f}"] if pts[i+1] else []) + ["-ar", "44100", "-ac", "2", str(seg)]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    tmps.append(seg)
    clines.append(f"file '{seg.name}'")
    if pts[i + 1]:
        clines.append(f"file '{sil.name}'")

ctxt, pwav = BASE / "concat_audio.txt", BASE / "padded_voice.wav"
ctxt.write_text("\n".join(clines) + "\n", encoding="utf-8")
subprocess.run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(ctxt), "-c", "copy", str(pwav)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
tmps.extend([ctxt, pwav])

dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(pwav)]).decode().strip())
frames = math.ceil(dur * FPS)
print(f"DURATION={dur:.2f}s FRAMES={frames}")

t_toks, b_toks = [x for x in parsed if x["title"]], [x for x in parsed if not x["title"]]
phrases, sents, cp, cs = [], [], [], []
for x in b_toks:
    cp.append(x); cs.append(x)
    if x["c"] or x["end"]: phrases.append(cp); cp = []
    if x["end"]: sents.append(cs); cs = []
ranges = [(0.0 if i == 0 else s[0]["s"] / 1000.0, dur if i == len(sents) - 1 else sents[i + 1][0]["s"] / 1000.0) for i, s in enumerate(sents)]

def t_fmt(ms):
    c = max(0, int(round(ms / 10.0)))
    return f"{c//360000}:{(c//6000)%60:02d}:{(c//100)%60:02d}.{c%100:02d}"

font = "PingFang TC" if LANG in ("hk", "tw") else "PingFang SC"
ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 2", "", "[V4+ Styles]", "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding", f"Style: Title,{font},68,&H00FFFFFF,&H00FFFFFF,&H00222222,&H80000000,-1,0,0,0,100,100,2,0,1,3.5,2,5,40,40,0,1", f"Style: Default,{font},44,&H00F5F5F5,&H00F5F5F5,&H001A1A1A,&H80000000,-1,0,0,0,100,100,1,0,1,2.8,1.5,2,40,40,36,1", "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
for i, tk in enumerate(t_toks):
    en = t_toks[i + 1]["s"] if i + 1 < len(t_toks) else tk["e"] + 350
    an = r"{\fad(280,0)\move(640,385,640,360,0,320)}" if i == 0 else (r"{\pos(640,360)\fad(0,250)}" if i == len(t_toks) - 1 else r"{\pos(640,360)}")
    ass.append(f"Dialogue: 2,{t_fmt(tk['s'])},{t_fmt(en)},Title,,0,0,0,,{an}" + "".join((r"{\1c&H0047D1FF&}" if j == i else r"{\1c&H00FFFFFF&}") + w["txt"] for j, w in enumerate(t_toks)))

for pi, pt in enumerate(phrases):
    ws = [x for x in pt if x["txt"] not in PUNCT]
    rc, brk = sum(len(x["txt"]) for x in ws), -1
    if rc > 14:
        acc, bd = 0, 999
        for iw, wt in enumerate(ws[:-1]):
            acc += len(wt["txt"])
            if abs(acc - rc / 2.0) < bd: bd, brk = abs(acc - rc / 2.0), iw
    pe = min(pt[-1]["e"] + (400 if pt[-1]["c"] else 200), phrases[pi + 1][0]["s"]) if pi + 1 < len(phrases) else pt[-1]["e"] + 200
    for i, tk in enumerate(ws):
        en = max(tk["s"] + 120, ws[i + 1]["s"] if i + 1 < len(ws) else pe)
        an = r"{\fad(160,0)\move(640,696,640,684,0,180)}" if i == 0 else (r"{\pos(640,684)\fad(0,120)}" if i == len(ws) - 1 else r"{\pos(640,684)}")
        line = "".join(((r"{\1c&H0038D9FF&}" if wt is tk else r"{\1c&H00F5F5F5&}") + wt["txt"] + (r"\N" if brk >= 0 and wt is ws[brk] else "")) for wt in pt)
        ass.append(f"Dialogue: 1,{t_fmt(tk['s'])},{t_fmt(en)},Default,,0,0,0,,{an}{line}")

ap = BASE / "subtitles.ass"
ap.write_text("\n".join(ass) + "\n", encoding="utf-8")
tmps.append(ap)

ss = lambda x: (max(0.0, min(1.0, x)) ** 2) * (3.0 - 2.0 * max(0.0, min(1.0, x)))
mots = [(1.0, 1.07, 0.48, 0.52), (1.06, 1.0, 0.52, 0.48), (1.0, 1.08, 0.50, 0.50)]
def crop(im, p, m):
    iw, ih = im.size
    z, cx = m[0] + (m[1] - m[0]) * ss(p), m[2] + (m[3] - m[2]) * ss(p)
    cw, ch = iw / z, ih / z
    l, t = max(0.0, min(iw - cw, iw * cx - cw / 2.0)), max(0.0, min(ih - ch, ih * 0.5 - ch / 2.0))
    return im.resize((W, H), Image.Resampling.LANCZOS, box=(l, t, l + cw, t + ch)).convert("RGBA")

grad = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(grad)
for y in range(H - 170, H): gd.line([(0, y), (W, y)], fill=(12, 14, 18, int(165 * ((y - (H - 170)) / 170.0) ** 1.4)))
rng = random.Random(42)
motes = [(rng.uniform(0, W), rng.uniform(0, H * 0.78), rng.uniform(1.8, 4.0), rng.uniform(8, 20), rng.uniform(0, 6.28)) for _ in range(24)]

raw = BASE / "raw_video.mp4"
tmps.append(raw)
proc = subprocess.Popen(["ffmpeg", "-y", "-f", "rawvideo", "-vcodec", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgba", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "medium", str(raw)], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
for fi in range(frames):
    ts = fi / FPS
    si = max(0, max(i for i, r in enumerate(ranges) if ts >= r[0]))
    fr = crop(imgs[si], (ts - ranges[si][0]) / max(0.1, ranges[si][1] - ranges[si][0]), mots[si % 3])
    if si + 1 < len(ranges) and ts >= ranges[si + 1][0] - 0.55:
        nst, nen = ranges[si + 1]
        fr = Image.blend(fr, crop(imgs[si + 1], (ts - (nst - 0.55)) / max(0.1, nen - (nst - 0.55)), mots[(si + 1) % 3]), ss((ts - (nst - 0.55)) / 0.55))
    fr = Image.alpha_composite(fr, grad)
    ml = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    md = ImageDraw.Draw(ml)
    for mx0, my0, r, sp, ph in motes:
        mx, my = (mx0 + math.sin(ts * 0.7 + ph) * 18.0) % W, (my0 - ts * sp) % (H * 0.78)
        md.ellipse([mx - r, my - r, mx + r, my + r], fill=(255, 244, 195, max(0, min(255, int(75 + 55 * math.sin(ts * 1.8 + ph))))))
    proc.stdin.write(Image.alpha_composite(fr, ml).tobytes())
proc.stdin.close(); proc.wait()

subprocess.run(["ffmpeg", "-y", "-i", str(raw), "-i", str(pwav), "-vf", f"ass='{ap.as_posix()}'", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", str(OUT_MP4)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
assert OUT_MP4.exists() and OUT_MP4.stat().st_size > 100_000
for tf in tmps: tf.unlink(missing_ok=True)
print(f"SUCCESS: {OUT_MP4} ({OUT_MP4.stat().st_size/1048576:.2f} MB)")
