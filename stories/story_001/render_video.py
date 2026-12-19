import os, json, math, wave, struct, subprocess
from PIL import Image, ImageEnhance

STORY_JSON = "public/reading/stories/story_001_cn.json"
AUDIO_MP3 = "public/reading/assets/audio/cn/story_001.mp3"
ALIGN_JSON = "public/reading/assets/audio/cn/story_001.mp3.align.json"
COVER_IMG = "public/reading/assets/covers/story_001.png"
SCENES_DIR = "stories/story_001/scenes"
BGM_WAV = "stories/story_001/soft_musicbox_bgm.wav"
OUT_MP4 = "stories/story_001/story_001_cn.mp4"
ASS_PATH = "stories/story_001/story_001_cn.ass"

W, H, FPS = 1280, 720, 30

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

def generate_warm_bgm(out_wav, duration_sec):
    sr = 44100
    total_samples = int((duration_sec + 2.0) * sr)
    notes = {
        "C4": 261.63, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.00, "A4": 440.00, "B4": 493.88,
        "C5": 523.25, "D5": 587.33, "E5": 659.25, "G5": 783.99
    }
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
                val = (math.sin(2 * math.pi * freq * dt) * 0.75 +
                       math.sin(2 * math.pi * freq * 2 * dt) * 0.20 +
                       math.sin(2 * math.pi * freq * 0.5 * dt) * 0.15)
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

def parse_alignments(align_data, total_dur):
    items = align_data if isinstance(align_data, list) else (
        align_data.get("words") or align_data.get("tokens") or align_data.get("alignments") or align_data.get("segments") or []
    )
    norm = []
    for it in items:
        text, start, end = "", 0.0, 0.0
        if isinstance(it, dict):
            text = str(it.get("word") or it.get("text") or it.get("token") or it.get("char") or "").strip()
            start = float(it.get("start") if "start" in it else it.get("startTime", it.get("begin", 0)))
            end = float(it.get("end") if "end" in it else it.get("endTime", it.get("stop", start)))
        elif isinstance(it, (list, tuple)) and len(it) >= 3 and isinstance(it[0], str):
            # 索引 1, 2 為真實人聲發音起訖毫秒
            text = str(it[0]).strip()
            start = float(it[1])
            end = float(it[2])
        else:
            continue
        if end > total_dur * 5 and total_dur > 0:
            start /= 1000.0
            end /= 1000.0
        norm.append({"text": text, "start": start, "end": end})
    return norm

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

def build_clean_karaoke_text(word_tokens, seg_start):
    # 單詞聚光燈模式：平時為純白 (&H00FFFFFF)，僅在該詞朗讀時間 [t0, t1] 內變成金黃色 (&H0038D9FF)，讀完立刻變回白色
    parts = []
    for idx, tk in enumerate(word_tokens):
        w = tk["text"]
        # 標點符號不單獨搶眼高亮，保持純白
        if w in ["，", "。", "！", "？", "、", ",", ".", "!", "?"]:
            parts.append(w)
            continue
        t0 = int(round(max(0.0, tk["start"] - seg_start) * 1000))
        # 若有下一個詞，高亮持續到下一個詞開始前夕，讀起來更連貫不閃爍
        t1 = int(round(max(t0 + 40, (tk["end"] - seg_start) * 1000)))
        parts.append(f"{{\\1c&H00FFFFFF&\\t({t0},{t0+1},\\1c&H0038D9FF&)\\t({t1},{t1+1},\\1c&H00FFFFFF&)}}{w}")
    return "".join(parts)

def main():
    title_clean = "小兔子找朋友"
    if os.path.exists(STORY_JSON):
        with open(STORY_JSON, "r", encoding="utf-8") as f:
            sdata = json.load(f)
        if sdata.get("title"):
            title_clean = str(sdata["title"]).replace(" ", "")

    total_dur = get_audio_duration(AUDIO_MP3)
    with open(ALIGN_JSON, "r", encoding="utf-8") as f:
        tokens = parse_alignments(json.load(f), total_dur)

    has_spoken_title = False
    title_end_time = 0.0
    title_tokens = []
    body_tokens = tokens

    joined_prefix = "".join(t["text"] for t in tokens[:8]).replace(" ", "")
    if joined_prefix.startswith(title_clean):
        has_spoken_title = True
        acc = ""
        for idx, tk in enumerate(tokens):
            acc += tk["text"].replace(" ", "")
            title_tokens.append(tk)
            title_end_time = tk["end"]
            if len(acc) >= len(title_clean):
                body_tokens = tokens[idx + 1:]
                break

    sentences = []
    cur_tks, cur_start, cur_end = [], None, title_end_time
    for tk in body_tokens:
        if cur_start is None:
            cur_start = tk["start"]
        cur_tks.append(tk)
        cur_end = max(cur_end, tk["end"])
        if any(p in tk["text"] for p in ["。", "！", "？", ".", "!", "?"]):
            sentences.append({
                "text": "".join(x["text"] for x in cur_tks).replace(" ", ""),
                "tokens": cur_tks,
                "start": cur_start,
                "end": cur_end
            })
            cur_tks, cur_start = [], None
    if cur_tks:
        sentences.append({
            "text": "".join(x["text"] for x in cur_tks).replace(" ", ""),
            "tokens": cur_tks,
            "start": cur_start or title_end_time,
            "end": total_dur
        })

    intro_offset = 0.0
    if has_spoken_title:
        title_dur = (title_end_time + sentences[0]["start"]) / 2.0
        sentences[0]["start"] = title_dur
    else:
        intro_offset = 2.0
        title_dur = 2.0
        sentences[0]["start"] = 0.0

    for i in range(len(sentences) - 1):
        mid = (sentences[i]["end"] + sentences[i + 1]["start"]) / 2.0
        sentences[i]["end"] = mid
        sentences[i + 1]["start"] = mid
    sentences[-1]["end"] = total_dur + 0.6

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
        if has_spoken_title and title_tokens:
            k_title = build_clean_karaoke_text(title_tokens, 0.0)
            f.write(f"Dialogue: 0,{format_ass_time(0)},{format_ass_time(title_dur)},TitleStyle,,0,0,0,,《{k_title}》\n")
        else:
            f.write(f"Dialogue: 0,{format_ass_time(0)},{format_ass_time(title_dur)},TitleStyle,,0,0,0,,《{title_clean}》\n")

        for s in sentences:
            st = s["start"] + intro_offset
            ed = s["end"] + intro_offset
            shifted_tks = [{"text": t["text"], "start": t["start"] + intro_offset, "end": t["end"] + intro_offset} for t in s["tokens"]]
            # 相對基準必須與 Dialogue 的 Start 時間 (st) 嚴格一致，且用實際 format_ass_time 四捨五入後的毫秒作基準
            aligned_st = round(st, 2)
            k_line = build_clean_karaoke_text(shifted_tks, aligned_st)
            f.write(f"Dialogue: 0,{format_ass_time(st)},{format_ass_time(ed)},SubStyle,,0,0,0,,{k_line}\n")

    full_video_dur = sentences[-1]["end"] + intro_offset
    generate_warm_bgm(BGM_WAV, full_video_dur)

    scene1_img = find_scene_img(1)
    title_bg = COVER_IMG if os.path.exists(COVER_IMG) else scene1_img
    segments = [{"im": prep_image(title_bg, darken=True), "dur": title_dur, "z0": 1.0, "z1": 1.05, "is_title": True}]
    for i, s in enumerate(sentences, 1):
        img_path = find_scene_img(i)
        z0, z1 = (1.0, 1.06) if i % 2 == 1 else (1.06, 1.0)
        segments.append({"im": prep_image(img_path), "dur": max(0.6, s["end"] - s["start"]), "z0": z0, "z1": z1, "is_title": False})

    delay_ms = int(round(intro_offset * 1000))
    voice_head = f"[1:a]adelay={delay_ms}|{delay_ms}," if delay_ms > 0 else "[1:a]"
    fade_out_start = max(0.5, full_video_dur - 0.8)

    # 統一 44100Hz 雙聲道後進行閃避混音，確保在任何 macOS FFmpeg 環境都能順利出聲
    audio_complex = (
        f"{voice_head}aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur={full_video_dur:.2f}[voice];"
        f"[voice]asplit=2[v_sc][v_mix];"
        f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=0.35,afade=t=in:st=0:d=0.6,afade=t=out:st={fade_out_start:.2f}:d=0.8[bgm_base];"
        f"[bgm_base][v_sc]sidechaincompress=threshold=0.02:ratio=5:attack=40:release=350[bgm_ducked];"
        f"[v_mix][bgm_ducked]amix=inputs=2:duration=first:normalize=0[aout]"
    )

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS), "-i", "-",
        "-i", AUDIO_MP3,
        "-i", BGM_WAV,
        "-filter_complex", f"[0:v]ass={ASS_PATH}[vout];{audio_complex}",
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", OUT_MP4
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    fade_frames = int(round(0.4 * FPS))
    seg_frames_list = []
    for seg in segments:
        n = max(1, int(round(seg["dur"] * FPS)))
        frames = []
        for f in range(n):
            frame = render_subpixel_zoom(seg["im"], f / max(1, n - 1), seg["z0"], seg["z1"])
            if not seg["is_title"]:
                frame = apply_subtitle_bar(frame)
            frames.append(frame)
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
    if os.path.exists(BGM_WAV):
        os.remove(BGM_WAV)

    if ret != 0:
        raise RuntimeError(f"FFmpeg 執行失敗 (exit code {ret})")

    print(f"✅ 完整有聲運鏡點讀影片已成功生成: {OUT_MP4}")

if __name__ == "__main__":
    main()
