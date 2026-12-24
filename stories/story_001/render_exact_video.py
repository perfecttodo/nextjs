import os, json, glob, math, random, wave, struct, subprocess
from PIL import Image, ImageDraw, ImageEnhance

STORY_JSON = "public/reading/stories/story_001_cn.json"
SCENES_DIR = "stories/story_001/scenes"
COVER_IMG = "public/reading/assets/covers/story_001.png"
BGM_WAV = "stories/story_001/soft_musicbox_bgm.wav"
PAUSED_VOICE_WAV = "stories/story_001/paused_voice.wav"
OUT_MP4 = "stories/story_001/story_001_cn_exact.mp4"
ASS_PATH = "stories/story_001/story_001_cn_exact.ass"

W, H, FPS = 1280, 720, 30
COMMA_PAUSE_SEC = 0.40  # 碰到逗號增加 0.40 秒自然呼吸停頓

def find_exact_audio():
    candidates = [
        "public/reading/assets/audio/cn/story_001_exact.mp3",
        "public/reading/assets/audio/exact/cn/story_001.mp3",
        "public/reading/assets/audio/cn/exact/story_001.mp3",
    ] + glob.glob("public/**/story_001_exact.mp3", recursive=True)
    for c in candidates:
        if os.path.exists(c):
            return c
    raise FileNotFoundError("找不到 story_001_exact.mp3")

def get_audio_duration(path):
    cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", path]
    return float(subprocess.check_output(cmd).decode().strip())

def format_ass_time(sec):
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def find_scene_img(idx):
    return next((os.path.join(SCENES_DIR, f"scene_{idx:02d}{ext}") for ext in (".jpg", ".jpeg", ".png", ".webp") if os.path.exists(os.path.join(SCENES_DIR, f"scene_{idx:02d}{ext}"))), None)

def parse_and_inject_comma_pauses(story_json_path, pause_sec=0.40):
    """讀取 exact 時間軸，在每個逗號後插入自然呼吸停頓，並同步計算所有後續詞的順延時間與音軌切割點"""
    with open(story_json_path, "r", encoding="utf-8") as f:
        sdata = json.load(f)

    raw_tokens = sdata.get("tokens", [])
    paragraphs, cur = [], []
    cumulative_shift = 0.0
    pause_points = []  # 記錄原始音軌中需要切開並插入靜音的時間點（秒）

    for it in raw_tokens:
        if isinstance(it, list) and len(it) == 1 and it[0] == 0:
            if cur:
                paragraphs.append(cur)
                cur = []
            continue
        if isinstance(it, list) and len(it) >= 5 and isinstance(it[0], str):
            text = it[0].strip()
            orig_start = float(it[3]) / 1000.0
            orig_end = float(it[4]) / 1000.0

            shifted_start = orig_start + cumulative_shift
            shifted_end = orig_end + cumulative_shift
            cur.append({"text": text, "start": shifted_start, "end": shifted_end})

            # 若遇到逗號或頓號，記錄切割點並增加後續時間軸順延量
            if text in ["，", "、", ","]:
                pause_points.append(orig_end)
                cumulative_shift += pause_sec

    if cur:
        paragraphs.append(cur)
    return paragraphs, pause_points, cumulative_shift

def build_paused_voice_wav(src_mp3, out_wav, pause_points, pause_sec=0.40):
    """利用 FFmpeg 將原始音軌在逗號處精準切段，中間插入自然靜音並無縫拼接"""
    total_dur = get_audio_duration(src_mp3)
    if not pause_points:
        subprocess.run([
            "ffmpeg", "-y", "-i", src_mp3, "-ar", "44100", "-ac", "2", out_wav
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return total_dur

    # 建立切段區間 [0, p1], [p1, p2], ..., [pn, total_dur]
    cuts = [0.0] + [p for p in pause_points if 0.05 < p < total_dur - 0.05] + [total_dur]
    filter_parts = []
    concat_inputs = []
    seg_idx = 0

    for i in range(len(cuts) - 1):
        st, ed = cuts[i], cuts[i + 1]
        # 取出該段人聲，前後加 8ms 極短微淡入淡出避免切割處出現爆音 (click)
        dur = max(0.02, ed - st)
        fade_d = min(0.008, dur / 3.0)
        filter_parts.append(
            f"[0:a]aformat=sample_rates=44100:channel_layouts=stereo,"
            f"atrim=start={st:.4f}:end={ed:.4f},asetpts=PTS-STARTPTS,"
            f"afade=t=in:st=0:d={fade_d:.4f},afade=t=out:st={max(0, dur - fade_d):.4f}:d={fade_d:.4f}[v{seg_idx}];"
        )
        concat_inputs.append(f"[v{seg_idx}]")
        seg_idx += 1

        # 除最後一段外，每一段後面插入 pause_sec 秒的純淨呼吸停頓靜音
        if i < len(cuts) - 2:
            filter_parts.append(
                f"anullsrc=r=44100:cl=stereo:d={pause_sec:.4f}[p{seg_idx}];"
            )
            concat_inputs.append(f"[p{seg_idx}]")
            seg_idx += 1

    filter_complex = "".join(filter_parts) + f"{''.join(concat_inputs)}concat=n={len(concat_inputs)}:v=0:a=1[outa]"
    subprocess.run([
        "ffmpeg", "-y", "-i", src_mp3,
        "-filter_complex", filter_complex,
        "-map", "[outa]", out_wav
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    return get_audio_duration(out_wav)

def generate_warm_bgm(out_wav, duration_sec):
    sr = 44100
    total_samples = int((duration_sec + 2.0) * sr)
    notes = {"C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.00, "A4": 440.00, "B4": 493.88, "C5": 523.25, "D5": 587.33}
    melody = [
        ("C4", 0.0), ("E4", 0.5), ("G4", 1.0), ("C5", 1.5),
        ("A4", 2.0), ("E4", 2.5), ("C4", 3.0), ("E4", 3.5),
        ("F4", 4.0), ("A4", 4.5), ("C5", 5.0), ("A4", 5.5),
        ("G4", 6.0), ("B4", 6.5), ("D5", 7.0), ("G4", 7.5),
    ]
    buf = [0.0] * total_samples
    t_cursor = 0.0
    while t_cursor < duration_sec + 1.5:
        for note_name, offset in melody:
            start_t = t_cursor + offset
            if start_t >= duration_sec + 1.5:
                break
            freq = notes[note_name]
            start_idx = int(start_t * sr)
            end_idx = min(total_samples, start_idx + int(1.6 * sr))
            for i in range(start_idx, end_idx):
                dt = (i - start_idx) / sr
                env = min(1.0, dt / 0.025) * math.exp(-dt * 2.4)
                val = math.sin(2 * math.pi * freq * dt) * 0.75 + math.sin(2 * math.pi * freq * 2 * dt) * 0.20
                buf[i] += val * env * 0.14
        t_cursor += 8.0

    with wave.open(out_wav, "w") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for s in buf:
            val16 = int(max(-0.95, min(0.95, s)) * 32767)
            frames.extend(struct.pack("<hh", val16, val16))
        wf.writeframes(frames)

def create_bottom_gradient_bar(width, height, bar_height=155):
    grad = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    px = grad.load()
    start_y = height - bar_height
    for y in range(start_y, height):
        ratio = (y - start_y) / float(bar_height)
        alpha = int(158 * (ratio ** 1.6))
        for x in range(width):
            px[x, y] = (18, 22, 30, alpha)
    return grad

BOTTOM_GRADIENT = create_bottom_gradient_bar(W, H, bar_height=155)

class ForestAmbientFX:
    def __init__(self, width, height, seed=42):
        self.w = width
        self.h = height
        rng = random.Random(seed)
        butterfly_palettes = [
            ((255, 224, 102), (245, 166, 35)),
            ((162, 217, 255), (92, 168, 230)),
            ((255, 196, 214), (235, 130, 165)),
            ((255, 240, 165), (230, 185, 75)),
        ]
        self.butterflies = []
        for i in range(4):
            c_main, c_edge = butterfly_palettes[i % len(butterfly_palettes)]
            self.butterflies.append({
                "x0": rng.uniform(0.12, 0.88) * width,
                "y0": rng.uniform(0.18, 0.62) * height,
                "vx": rng.choice([-1, 1]) * rng.uniform(28, 52),
                "amp_y": rng.uniform(18, 36),
                "freq_y": rng.uniform(1.2, 2.1),
                "flap_freq": rng.uniform(7.5, 10.5),
                "phase": rng.uniform(0, math.pi * 2),
                "size": rng.uniform(11, 15),
                "c_main": c_main,
                "c_edge": c_edge,
            })

        self.motes = [
            {
                "x0": rng.uniform(0, width),
                "y0": rng.uniform(0, height * 0.85),
                "vx": rng.uniform(-8, 12),
                "vy": rng.uniform(-14, -5),
                "r": rng.uniform(2.0, 4.8),
                "phase": rng.uniform(0, math.pi * 2),
                "twinkle": rng.uniform(1.5, 3.2),
            }
            for _ in range(24)
        ]

        self.dandelions = [
            {
                "x0": rng.uniform(0, width),
                "y0": rng.uniform(0.1, 0.7) * height,
                "vx": rng.uniform(22, 42),
                "vy": rng.uniform(-6, 8),
                "amp": rng.uniform(8, 16),
                "phase": rng.uniform(0, math.pi * 2),
            }
            for _ in range(8)
        ]

    def render_on_frame(self, rgb_frame, t_sec, is_title=False):
        overlay = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)

        for m in self.motes:
            x = (m["x0"] + m["vx"] * t_sec + math.sin(t_sec * 1.1 + m["phase"]) * 10) % self.w
            y = (m["y0"] + m["vy"] * t_sec) % (self.h * 0.85)
            alpha = int(75 + 65 * math.sin(t_sec * m["twinkle"] + m["phase"]))
            r = m["r"]
            draw.ellipse([x - r, y - r, x + r, y + r], fill=(255, 246, 195, alpha))

        for d in self.dandelions:
            x = (d["x0"] + d["vx"] * t_sec) % self.w
            y = (d["y0"] + d["vy"] * t_sec + math.sin(t_sec * 1.6 + d["phase"]) * d["amp"]) % (self.h * 0.82)
            draw.line([(x - 5, y - 4), (x + 5, y + 4)], fill=(255, 255, 255, 145), width=1)
            draw.line([(x - 5, y + 4), (x + 5, y - 4)], fill=(255, 255, 255, 145), width=1)
            draw.line([(x, y - 6), (x, y + 6)], fill=(255, 255, 255, 145), width=1)
            draw.ellipse([x - 1.5, y + 4, x + 1.5, y + 7], fill=(235, 225, 200, 190))

        active_butterflies = self.butterflies[:2] if is_title else self.butterflies
        for b in active_butterflies:
            bx = (b["x0"] + b["vx"] * t_sec) % self.w
            by = b["y0"] + math.sin(t_sec * b["freq_y"] + b["phase"]) * b["amp_y"]
            flap = 0.25 + 0.75 * abs(math.sin(t_sec * b["flap_freq"] + b["phase"]))
            sz = b["size"]
            w_span = sz * flap
            c_fill = (*b["c_main"], 230)
            c_out = (*b["c_edge"], 245)

            draw.ellipse([bx - w_span * 1.15, by - sz * 0.95, bx, by + sz * 0.1], fill=c_fill, outline=c_out, width=1)
            draw.ellipse([bx, by - sz * 0.95, bx + w_span * 1.15, by + sz * 0.1], fill=c_fill, outline=c_out, width=1)
            draw.ellipse([bx - w_span * 0.85, by, bx, by + sz * 0.75], fill=c_fill, outline=c_out, width=1)
            draw.ellipse([bx, by, bx + w_span * 0.85, by + sz * 0.75], fill=c_fill, outline=c_out, width=1)
            draw.line([(bx, by - sz * 0.55), (bx, by + sz * 0.65)], fill=(85, 60, 45, 240), width=2)
            draw.line([(bx, by - sz * 0.55), (bx - 3, by - sz * 0.85)], fill=(85, 60, 45, 220), width=1)
            draw.line([(bx, by - sz * 0.55), (bx + 3, by - sz * 0.85)], fill=(85, 60, 45, 220), width=1)

        rgba = rgb_frame.convert("RGBA")
        rgba.alpha_composite(overlay)
        return rgba.convert("RGB")

def prep_image(path, darken=False):
    im = Image.open(path).convert("RGB")
    iw, ih = im.size
    target_ratio = W / H
    cur_ratio = iw / ih
    if cur_ratio > target_ratio:
        new_w = ih * target_ratio
        left = (iw - new_w) / 2.0
        im = im.crop((left, 0, left + new_w, ih))
    elif cur_ratio < target_ratio:
        new_h = iw / target_ratio
        top = (ih - new_h) / 2.0
        im = im.crop((0, top, iw, top + new_h))
    im = im.resize((1920, 1080), Image.Resampling.LANCZOS)
    if darken:
        im = ImageEnhance.Brightness(im).enhance(0.75)
    return im

def render_subpixel_zoom(im, progress, zoom_start=1.0, zoom_end=1.06):
    t = progress * progress * (3.0 - 2.0 * progress)
    z = zoom_start + (zoom_end - zoom_start) * t
    iw, ih = im.size
    cw = iw / z
    ch = ih / z
    x0 = (iw - cw) / 2.0
    y0 = (ih - ch) / 2.0
    return im.resize((W, H), Image.Resampling.BICUBIC, box=(x0, y0, x0 + cw, y0 + ch))

def apply_subtitle_bar(rgb_frame):
    rgba = rgb_frame.convert("RGBA")
    rgba.alpha_composite(BOTTOM_GRADIENT)
    return rgba.convert("RGB")

def build_spotlight_text(word_tokens, seg_start):
    parts = []
    for tk in word_tokens:
        w = tk["text"]
        if w in ["，", "。", "！", "？", "、", ",", ".", "!", "?"]:
            parts.append(w)
            continue
        t0 = int(round(max(0.0, tk["start"] - seg_start) * 1000))
        t1 = int(round(max(t0 + 40, (tk["end"] - seg_start) * 1000)))
        parts.append(f"{{\\1c&H00FFFFFF&\\t({t0},{t0+1},\\1c&H0038D9FF&)\\t({t1},{t1+1},\\1c&H00FFFFFF&)}}{w}")
    return "".join(parts)

def main():
    exact_mp3 = find_exact_audio()
    paragraphs, pause_points, total_added = parse_and_inject_comma_pauses(STORY_JSON, pause_sec=COMMA_PAUSE_SEC)
    print(f"🌬️ 偵測到 {len(pause_points)} 個逗號，已各自加入 {COMMA_PAUSE_SEC:.2f}s 自然呼吸停頓（總時長順延 +{total_added:.2f}s）")

    # 生成含逗號自然呼吸停頓的新語音檔
    total_dur = build_paused_voice_wav(exact_mp3, PAUSED_VOICE_WAV, pause_points, pause_sec=COMMA_PAUSE_SEC)

    title_tks = paragraphs[0]
    body_paras = paragraphs[1:4]

    title_end = (title_tks[-1]["end"] + body_paras[0][0]["start"]) / 2.0
    scenes_meta = []
    for i, p_tks in enumerate(body_paras):
        st = title_end if i == 0 else scenes_meta[-1]["end"]
        if i < len(body_paras) - 1:
            ed = (p_tks[-1]["end"] + body_paras[i + 1][0]["start"]) / 2.0
        else:
            ed = total_dur + 0.5
        scenes_meta.append({"tokens": p_tks, "start": st, "end": ed})

    ass_header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TitleStyle,PingFang SC,64,&H00FFFFFF,&H00FFFFFF,&H002B180A,&H80000000,-1,0,0,0,100,100,4,0,1,4,2,5,40,40,20,1
Style: SubStyle,PingFang SC,38,&H00FFFFFF,&H00FFFFFF,&H001A1D24,&H80000000,-1,0,0,0,100,100,3,0,1,2.5,1,2,40,40,36,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    with open(ASS_PATH, "w", encoding="utf-8") as f:
        f.write(ass_header)
        k_title = build_spotlight_text(title_tks, 0.0)
        f.write(f"Dialogue: 0,{format_ass_time(0.0)},{format_ass_time(title_end)},TitleStyle,,0,0,0,,《{k_title}》\n")
        for s in scenes_meta:
            aligned_st = round(s["start"], 2)
            k_line = build_spotlight_text(s["tokens"], aligned_st)
            f.write(f"Dialogue: 0,{format_ass_time(s['start'])},{format_ass_time(s['end'])},SubStyle,,0,0,0,,{k_line}\n")

    full_video_dur = scenes_meta[-1]["end"]
    generate_warm_bgm(BGM_WAV, full_video_dur)

    scene1_img = find_scene_img(1)
    title_bg = COVER_IMG if os.path.exists(COVER_IMG) else scene1_img
    segments = [{"im": prep_image(title_bg, darken=True), "dur": title_end, "z0": 1.0, "z1": 1.05, "is_title": True}]
    for i, s in enumerate(scenes_meta, 1):
        img_path = find_scene_img(i)
        z0, z1 = (1.0, 1.06) if i % 2 == 1 else (1.06, 1.0)
        segments.append({"im": prep_image(img_path), "dur": max(0.5, s["end"] - s["start"]), "z0": z0, "z1": z1, "is_title": False})

    fade_out_start = max(0.5, full_video_dur - 0.8)
    audio_complex = (
        f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur={full_video_dur:.2f}[voice];"
        f"[voice]asplit=2[v_sc][v_mix];"
        f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=0.35,afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_start:.2f}:d=0.8[bgm_base];"
        f"[bgm_base][v_sc]sidechaincompress=threshold=0.02:ratio=5:attack=40:release=350[bgm_ducked];"
        f"[v_mix][bgm_ducked]amix=inputs=2:duration=first:normalize=0[aout]"
    )

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS), "-i", "-",
        "-i", PAUSED_VOICE_WAV,
        "-i", BGM_WAV,
        "-filter_complex", f"[0:v]ass={ASS_PATH}[vout];{audio_complex}",
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", OUT_MP4
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    ambient_fx = ForestAmbientFX(W, H, seed=2026)

    fade_frames = int(round(0.4 * FPS))
    seg_frames_list = []
    global_frame_idx = 0

    for seg in segments:
        n = max(1, int(round(seg["dur"] * FPS)))
        frames = []
        for f in range(n):
            t_sec = global_frame_idx / float(FPS)
            frame = render_subpixel_zoom(seg["im"], f / max(1, n - 1), seg["z0"], seg["z1"])
            frame = ambient_fx.render_on_frame(frame, t_sec, is_title=seg["is_title"])
            if not seg["is_title"]:
                frame = apply_subtitle_bar(frame)
            frames.append(frame)
            global_frame_idx += 1
        seg_frames_list.append(frames)

    for idx, frames in enumerate(seg_frames_list):
        half_fade = fade_frames // 2
        start_idx = (fade_frames - half_fade) if idx > 0 else 0
        end_idx = (len(frames) - half_fade) if idx < len(seg_frames_list) - 1 else len(frames)
        for f_i in range(start_idx, end_idx):
            proc.stdin.write(frames[f_i].tobytes())
        if idx < len(seg_frames_list) - 1:
            next_frames = seg_frames_list[idx + 1]
            actual_fade = min(fade_frames, len(frames), len(next_frames))
            for k in range(actual_fade):
                alpha = (k + 1) / (actual_fade + 1)
                f_prev = frames[max(0, len(frames) - half_fade - (actual_fade - k))]
                f_next = next_frames[min(len(next_frames) - 1, k)]
                blended = Image.blend(f_prev, f_next, alpha)
                proc.stdin.write(blended.tobytes())

    proc.stdin.close()
    ret = proc.wait()
    for tmp in [BGM_WAV, PAUSED_VOICE_WAV]:
        if os.path.exists(tmp):
            os.remove(tmp)
    if ret != 0:
        raise RuntimeError(f"FFmpeg 執行失敗 (exit code {ret})")

    print(f"✅ 已完成含「逗號自然呼吸停頓」的點讀繪本影片: {OUT_MP4}")

if __name__ == "__main__":
    main()
