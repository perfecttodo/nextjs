import os, json, subprocess
from PIL import Image

STORY_JSON = "public/reading/stories/story_001_cn.json"
AUDIO_MP3 = "public/reading/assets/audio/cn/story_001.mp3"
ALIGN_JSON = "public/reading/assets/audio/cn/story_001.mp3.align.json"
COVER_IMG = "public/reading/assets/covers/story_001.png"
SCENES_DIR = "stories/story_001/scenes"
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
        elif isinstance(it, (list, tuple)) and len(it) >= 3:
            strs = [x for x in it if isinstance(x, str)]
            nums = [float(x) for x in it if isinstance(x, (int, float))]
            if strs and len(nums) >= 2:
                text = strs[0].strip()
                start, end = nums[0], nums[1]
            else:
                continue
        else:
            continue
        if end > total_dur * 5 and total_dur > 0:
            start /= 1000.0
            end /= 1000.0
        norm.append({"text": text, "start": start, "end": end})
    return norm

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
    # 預先縮放到 1920x1080 兼顧高畫質與極速渲染
    im = im.resize((1920, 1080), Image.Resampling.LANCZOS)
    if darken:
        from PIL import ImageEnhance
        im = ImageEnhance.Brightness(im).enhance(0.75)
    return im

def render_subpixel_zoom(im, progress, zoom_start=1.0, zoom_end=1.06):
    # 使用 Smoothstep 緩動曲線 + Pillow 浮點數 box 裁切，徹底杜絕 1px 階梯抖動
    t = progress * progress * (3.0 - 2.0 * progress)
    z = zoom_start + (zoom_end - zoom_start) * t
    iw, ih = im.size
    cw = iw / z
    ch = ih / z
    x0 = (iw - cw) / 2.0
    y0 = (ih - ch) / 2.0
    return im.resize((W, H), Image.Resampling.BICUBIC, box=(x0, y0, x0 + cw, y0 + ch))

def build_karaoke_text(word_tokens, seg_start):
    # 生成 ASS 逐字卡拉 OK 標籤 {\kf百分秒}
    parts = []
    cursor = seg_start
    for tk in word_tokens:
        w = tk["text"]
        st = max(cursor, tk["start"])
        ed = max(st + 0.04, tk["end"])
        gap_cs = int(round(max(0.0, st - cursor) * 100))
        dur_cs = max(4, int(round((ed - st) * 100)))
        if gap_cs > 0:
            parts.append(f"{{\\k{gap_cs}}}")
        parts.append(f"{{\\kf{dur_cs}}}{w}")
        cursor = ed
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

    # 按句號切分正文並保留每個句子的逐字 token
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
    sentences[-1]["end"] = total_dur + 0.5

    # 1. 生成 ASS 逐字高亮字幕（SecondaryColour 為未讀白色，PrimaryColour 為已讀金黃色）
    ass_header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TitleStyle,PingFang SC,64,&H0038D9FF,&H00FFFFFF,&H002B180A,&H80000000,-1,0,0,0,100,100,4,0,1,4,2,5,40,40,20,1
Style: SubStyle,PingFang SC,36,&H0038D9FF,&H00FFFFFF,&H001E1E1E,&H80000000,-1,0,0,0,100,100,2,0,1,3,1.5,2,40,40,38,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    with open(ASS_PATH, "w", encoding="utf-8") as f:
        f.write(ass_header)
        if has_spoken_title and title_tokens:
            k_title = build_karaoke_text(title_tokens, 0.0)
            f.write(f"Dialogue: 0,{format_ass_time(0)},{format_ass_time(title_dur)},TitleStyle,,0,0,0,,《{k_title}》\n")
        else:
            f.write(f"Dialogue: 0,{format_ass_time(0)},{format_ass_time(title_dur)},TitleStyle,,0,0,0,,《{title_clean}》\n")

        for s in sentences:
            st = s["start"] + intro_offset
            ed = s["end"] + intro_offset
            # 把所有 token 時間加上 intro_offset
            shifted_tks = [{"text": t["text"], "start": t["start"] + intro_offset, "end": t["end"] + intro_offset} for t in s["tokens"]]
            k_line = build_karaoke_text(shifted_tks, st)
            f.write(f"Dialogue: 0,{format_ass_time(st)},{format_ass_time(ed)},SubStyle,,0,0,0,,{k_line}\n")

    # 2. 載入高解析度原圖並建立分段（交錯推近/拉遠運鏡 + 0.4秒交叉溶解轉場）
    scene1_img = find_scene_img(1)
    title_bg = COVER_IMG if os.path.exists(COVER_IMG) else scene1_img
    segments = [{"im": prep_image(title_bg, darken=True), "dur": title_dur, "z0": 1.0, "z1": 1.05}]
    for i, s in enumerate(sentences, 1):
        img_path = find_scene_img(i)
        # 奇數幕緩慢推近(1.0 -> 1.06)，偶數幕緩慢拉遠(1.06 -> 1.0)
        z0, z1 = (1.0, 1.06) if i % 2 == 1 else (1.06, 1.0)
        segments.append({"im": prep_image(img_path), "dur": max(0.6, s["end"] - s["start"]), "z0": z0, "z1": z1})

    delay_ms = int(round(intro_offset * 1000))
    audio_filter = f"adelay={delay_ms}|{delay_ms}" if delay_ms > 0 else "anull"

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS), "-i", "-",
        "-i", AUDIO_MP3,
        "-vf", f"ass={ASS_PATH}",
        "-af", audio_filter,
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", OUT_MP4
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)

    fade_frames = int(round(0.4 * FPS))
    seg_frames_list = []
    for seg in segments:
        n = max(1, int(round(seg["dur"] * FPS)))
        frames = [render_subpixel_zoom(seg["im"], f / max(1, n - 1), seg["z0"], seg["z1"]) for f in range(n)]
        seg_frames_list.append(frames)

    # 輸出幀流並加上平滑交叉溶解（保持總幀數與音訊完全等長，不縮水）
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
    proc.wait()
    print(f"✅ 亞像素零晃動運鏡 + 逐字卡拉OK高亮影片已生成: {OUT_MP4}")

if __name__ == "__main__":
    main()
