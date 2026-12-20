import os
import sys
import json
import math
import glob
import random
import subprocess
import numpy as np
from PIL import Image, ImageDraw

STORY_ID = "story_002"
LANG = "cn"
STORY_DIR = f"stories/{STORY_ID}"
SCENES_DIR = f"{STORY_DIR}/scenes"
OUT_MP4 = f"{STORY_DIR}/{STORY_ID}_{LANG}_exact.mp4"
TEMP_AUDIO = f"{STORY_DIR}/_temp_paused_voice.wav"
TEMP_ASS = f"{STORY_DIR}/_temp_subtitles.ass"
TEMP_SILENT_MP4 = f"{STORY_DIR}/_temp_visual.mp4"

W, H = 1920, 1080
FPS = 30
COMMA_PAUSE_SEC = 0.40
TITLE_PAUSE_SEC = 0.45
TAIL_PAD_SEC = 0.80

def find_file(candidates):
    for p in candidates:
        if os.path.exists(p):
            return p
    return None

def verify_assets():
    print("🔍 [1/5] 檢查素材完整性...")
    scenes = []
    for i in range(1, 4):
        p = find_file([f"{SCENES_DIR}/scene_0{i}.jpg", f"{SCENES_DIR}/scene_0{i}.png"])
        if not p:
            print(f"❌ 缺少場景圖片: {SCENES_DIR}/scene_0{i}.jpg")
            sys.exit(1)
        scenes.append(p)
        print(f"  ✅ 場景圖就緒: {p}")

    json_path = find_file([
        f"{STORY_DIR}/{STORY_ID}_{LANG}.json",
        f"public/reading/stories/{STORY_ID}_{LANG}.json",
        f"public/reading/assets/data/{LANG}/{STORY_ID}_{LANG}.json",
        f"assets/data/{LANG}/{STORY_ID}_{LANG}.json"
    ])
    if not json_path:
        matches = glob.glob(f"**/{STORY_ID}_{LANG}.json", recursive=True)
        json_path = matches[0] if matches else None

    audio_path = find_file([
        f"{STORY_DIR}/{STORY_ID}_exact.mp3",
        f"public/reading/assets/audio/{LANG}/{STORY_ID}_exact.mp3",
        f"assets/audio/{LANG}/{STORY_ID}_exact.mp3"
    ])
    if not audio_path:
        matches = glob.glob(f"**/{STORY_ID}_exact.mp3", recursive=True)
        audio_path = matches[0] if matches else None

    if not json_path or not audio_path:
        print(f"❌ 找不到點讀 JSON 或音軌！json={json_path}, audio={audio_path}")
        sys.exit(1)

    print(f"  ✅ 點讀時間軸: {json_path}")
    print(f"  ✅ 點讀音軌檔: {audio_path}")

    bgm_matches = glob.glob("**/bgm*.mp3", recursive=True) + glob.glob("**/background*.mp3", recursive=True)
    bgm_path = bgm_matches[0] if bgm_matches else None
    if bgm_path:
        print(f"  ✅ 偵測到背景音樂 (啟用 sidechaincompress 自動閃避): {bgm_path}")
    else:
        print("  ℹ️ 未偵測到外部 BGM，將輸出純淨人聲點讀音軌")

    return scenes, json_path, audio_path, bgm_path

def parse_tokens_and_build_timeline(json_path):
    print("⏱️ [2/5] 解析有效詞彙時間段並剔除重複殘音 token...")
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    tokens = data.get("tokens", data if isinstance(data, list) else [])
    if not tokens:
        raise ValueError("JSON 中找不到 tokens 陣列")

    raw_groups = []
    curr_group = []
    is_title_group = True

    for tok in tokens:
        if not isinstance(tok, list) or len(tok) == 0:
            continue

        if len(tok) == 1 and isinstance(tok[0], int):
            if curr_group:
                raw_groups.append({"is_title": is_title_group, "tokens": curr_group})
                curr_group = []
            is_title_group = False
            continue

        if len(tok) >= 5 and isinstance(tok[0], str):
            word = tok[0].strip()
            orig_s = float(tok[3]) / 1000.0
            orig_e = float(tok[4]) / 1000.0
            is_comma = word in ["，", "、", ","]
            is_period = word in ["。", "！", "？", "."]

            if word:
                # 偵測多餘的前置單字殘音（例如 ['开', ...] 緊接 ['开心', ...]）：
                # 直接用後者完整詞覆蓋前者的錯誤殘音區間，而不是合併時間！
                if curr_group and not is_comma and not is_period:
                    prev = curr_group[-1]
                    if prev["word"] == word or (len(prev["word"]) == 1 and word.startswith(prev["word"]) and len(word) > 1):
                        prev["word"] = word
                        prev["orig_s"] = orig_s
                        prev["orig_e"] = orig_e
                        continue
                    if len(word) == 1 and prev["word"].endswith(word) and len(prev["word"]) > 1:
                        continue

                curr_group.append({
                    "word": word,
                    "orig_s": orig_s,
                    "orig_e": orig_e,
                    "is_comma": is_comma,
                    "is_period": is_period
                })

            if not is_title_group and is_period and curr_group:
                raw_groups.append({"is_title": False, "tokens": curr_group})
                curr_group = []

    if curr_group:
        raw_groups.append({"is_title": is_title_group, "tokens": curr_group})

    # 以「純淨有效語音片段 + 逗號 0.40s 停頓」重建無殘音的乾淨時間軸
    audio_segments = []  # list of ("audio", orig_s, orig_e) or ("silence", dur)
    cursor_t = 0.0

    for g_idx, grp in enumerate(raw_groups):
        toks = grp["tokens"]
        # 找出本句的有效語音起止（跳過純標點零時長 token，但保留逗號停頓位置）
        i = 0
        while i < len(toks):
            tk = toks[i]
            if tk["is_comma"] or tk["is_period"]:
                tk["new_s"] = cursor_t
                if tk["is_comma"]:
                    audio_segments.append(("silence", COMMA_PAUSE_SEC))
                    cursor_t += COMMA_PAUSE_SEC
                tk["new_e"] = cursor_t
                i += 1
                continue

            # 連續有聲詞彙合併為一段連續音訊裁剪（保留詞間自然連讀氣息，同時跳過被剔除的殘音空洞）
            # 若相鄰兩詞在原音訊中有異常跳躍（>0.12s，代表中間被剔除了殘音 token），則分開裁剪
            seg_orig_s = tk["orig_s"]
            seg_orig_e = tk["orig_e"]
            tk["new_s"] = cursor_t + (tk["orig_s"] - seg_orig_s)
            tk["new_e"] = cursor_t + (tk["orig_e"] - seg_orig_s)

            j = i + 1
            while j < len(toks):
                nxt = toks[j]
                if nxt["is_comma"] or nxt["is_period"]:
                    break
                gap = nxt["orig_s"] - seg_orig_e
                if gap > 0.12:
                    # 中間存在被剔除的多餘殘音（如多餘的「开」），在此切斷以徹底切除殘音！
                    break
                nxt["new_s"] = cursor_t + (nxt["orig_s"] - seg_orig_s)
                nxt["new_e"] = cursor_t + (nxt["orig_e"] - seg_orig_s)
                seg_orig_e = max(seg_orig_e, nxt["orig_e"])
                j += 1

            dur = max(0.02, seg_orig_e - seg_orig_s)
            audio_segments.append(("audio", seg_orig_s, seg_orig_e))
            cursor_t += dur
            i = j

        # 標題與正文之間加入自然過渡停頓
        if grp["is_title"]:
            audio_segments.append(("silence", TITLE_PAUSE_SEC))
            cursor_t += TITLE_PAUSE_SEC
        elif g_idx < len(raw_groups) - 1:
            audio_segments.append(("silence", 0.25))
            cursor_t += 0.25

    body_groups = [g for g in raw_groups if not g["is_title"]]
    title_groups = [g for g in raw_groups if g["is_title"]]

    while len(body_groups) > 3:
        body_groups[-2]["tokens"].extend(body_groups[-1]["tokens"])
        body_groups.pop()

    subtitle_blocks = []
    scene_spans = []

    title_end_t = 0.0
    if title_groups:
        ttoks = title_groups[0]["tokens"]
        title_end_t = body_groups[0]["tokens"][0]["new_s"] if body_groups else ttoks[-1]["new_e"]
        subtitle_blocks.append({
            "is_title": True,
            "tokens": ttoks,
            "start": 0.0,
            "end": title_end_t
        })

    for idx, bg in enumerate(body_groups):
        btoks = bg["tokens"]
        s_t = 0.0 if (idx == 0 and not title_groups) else (title_end_t if idx == 0 else scene_spans[-1]["end"])
        if idx + 1 < len(body_groups):
            e_t = body_groups[idx + 1]["tokens"][0]["new_s"]
        else:
            e_t = btoks[-1]["new_e"] + TAIL_PAD_SEC

        scene_spans.append({
            "scene_idx": idx,
            "start": s_t,
            "end": e_t
        })
        subtitle_blocks.append({
            "is_title": False,
            "tokens": btoks,
            "start": btoks[0]["new_s"],
            "end": e_t
        })

    total_duration = scene_spans[-1]["end"]
    for idx, bg in enumerate(body_groups):
        print(f"  📝 第 {idx+1} 幕乾淨字幕: {' '.join(t['word'] for t in bg['tokens'])}")
    return scene_spans, subtitle_blocks, audio_segments, total_duration

def build_paused_audio(orig_audio, audio_segments, total_duration):
    print("🎙️ [3/5] 裁剪純淨有效語音段並插入逗號 0.40s 自然呼吸停頓...")
    filter_parts = []
    concat_inputs = []
    seg_idx = 0

    for item in audio_segments:
        if item[0] == "audio":
            _, s_t, e_t = item
            # 加上極短 8ms 淡入淡出避免拼接爆音，同時徹底切除逗號前的多餘殘音
            dur = max(0.02, e_t - s_t)
            fade_d = min(0.008, dur * 0.2)
            filter_parts.append(
                f"[0:a]atrim=start={s_t:.4f}:end={e_t:.4f},asetpts=PTS-STARTPTS,"
                f"afade=t=in:st=0:d={fade_d:.4f},afade=t=out:st={max(0, dur-fade_d):.4f}:d={fade_d:.4f}[a{seg_idx}];"
            )
            concat_inputs.append(f"[a{seg_idx}]")
            seg_idx += 1
        else:
            _, sil_dur = item
            filter_parts.append(
                f"anullsrc=r=44100:cl=stereo:d={sil_dur:.4f}[p{seg_idx}];"
            )
            concat_inputs.append(f"[p{seg_idx}]")
            seg_idx += 1

    filter_complex = "".join(filter_parts) + f"{''.join(concat_inputs)}concat=n={seg_idx}:v=0:a=1,apad=whole_dur={total_duration:.3f}[outa]"
    subprocess.run([
        "ffmpeg", "-y", "-i", orig_audio,
        "-filter_complex", filter_complex,
        "-map", "[outa]", "-ar", "44100", "-ac", "2", TEMP_AUDIO
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def fmt_ass_time(sec):
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = sec % 60
    return f"{h}:{m:02d}:{s:05.2f}"

def generate_ass_subtitles(subtitle_blocks):
    print("✨ 生成中文單詞聚光燈高亮 ASS 字幕（純顏色 \\1c 切換，無縮放）...")
    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Storybook,PingFang SC,64,&H00FFFFFF,&H00FFFFFF,&H002B1D0E,&H80000000,-1,0,0,0,100,100,3,0,1,3.5,1.5,2,80,80,54,1
Style: StoryTitle,PingFang SC,78,&H00FFFFFF,&H00FFFFFF,&H002B1D0E,&H80000000,-1,0,0,0,100,100,5,0,1,4.0,2.0,2,80,80,62,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    COLOR_DEFAULT = r"{\1c&H00FFFFFF&}"
    COLOR_ACTIVE = r"{\1c&H0038D9FF&}"
    COLOR_SPOKEN = r"{\1c&H00B8F2FF&}"

    events = []
    for blk in subtitle_blocks:
        toks = blk["tokens"]
        if not toks:
            continue
        style_name = "StoryTitle" if blk["is_title"] else "Storybook"

        for active_idx, active_tok in enumerate(toks):
            t_start = active_tok["new_s"]
            if active_idx + 1 < len(toks):
                t_end = toks[active_idx + 1]["new_s"]
            else:
                t_end = blk["end"]

            if t_end <= t_start + 0.01:
                continue

            parts = []
            for j, tk in enumerate(toks):
                w = tk["word"]
                if not w:
                    continue
                if j < active_idx:
                    parts.append(f"{COLOR_SPOKEN}{w}")
                elif j == active_idx:
                    parts.append(f"{COLOR_ACTIVE}{w}")
                else:
                    parts.append(f"{COLOR_DEFAULT}{w}")

            line_text = " ".join(parts)
            events.append(
                f"Dialogue: 0,{fmt_ass_time(t_start)},{fmt_ass_time(t_end)},{style_name},,0,0,0,,{line_text}"
            )

    with open(TEMP_ASS, "w", encoding="utf-8") as f:
        f.write(header + "\n".join(events) + "\n")

def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)

def create_bottom_gradient_overlay():
    grad = np.zeros((H, W, 4), dtype=np.uint8)
    bar_top = int(H * 0.76)
    for y in range(bar_top, H):
        ratio = (y - bar_top) / float(H - bar_top)
        alpha = int(175 * (ratio ** 1.4))
        grad[y, :, 0] = 18
        grad[y, :, 1] = 24
        grad[y, :, 2] = 32
        grad[y, :, 3] = alpha
    return Image.fromarray(grad, mode="RGBA")

def draw_butterfly_and_particles(frame_rgba, global_t, particles):
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    for p in particles:
        px = (p["x"] + math.sin(global_t * p["freq"] + p["phase"]) * 28.0) % W
        py = (p["y"] - global_t * p["vy"]) % (H * 0.82)
        pulse = 0.5 + 0.5 * math.sin(global_t * 2.4 + p["phase"])
        alpha = int(p["max_a"] * pulse)
        r = p["r"]
        draw.ellipse([px - r, py - r, px + r, py + r], fill=(255, 248, 200, alpha))

    bx = (W * 0.12 + global_t * 85.0) % (W * 1.15) - W * 0.08
    by = H * 0.24 + math.sin(global_t * 2.1) * 42.0 + math.cos(global_t * 1.1) * 18.0
    flap = abs(math.sin(global_t * 11.0))
    wing_w = 18.0 * (0.35 + 0.65 * flap)
    wing_h = 14.0

    draw.polygon([
        (bx, by),
        (bx - wing_w, by - wing_h),
        (bx - wing_w * 0.85, by + wing_h * 0.7)
    ], fill=(255, 196, 86, 215))
    draw.polygon([
        (bx, by),
        (bx + wing_w, by - wing_h * 0.9),
        (bx + wing_w * 0.85, by + wing_h * 0.7)
    ], fill=(255, 175, 64, 215))
    draw.line([(bx, by - 6), (bx, by + 7)], fill=(90, 58, 32, 230), width=2)

    return Image.alpha_composite(frame_rgba, overlay)

def render_video(scenes, scene_spans, total_duration, bgm_path):
    print("🎬 [4/5] 渲染 1080p 亞像素運鏡（Pillow 浮點數 box 裁切 + Smoothstep）...")
    loaded_imgs = []
    for p in scenes:
        im = Image.open(p).convert("RGB")
        im = im.resize((2200, 1238), Image.Resampling.LANCZOS)
        loaded_imgs.append(im)

    grad_overlay = create_bottom_gradient_overlay()
    rng = random.Random(42)
    particles = [
        {
            "x": rng.uniform(0, W),
            "y": rng.uniform(0, H * 0.8),
            "r": rng.uniform(2.0, 5.5),
            "vy": rng.uniform(8.0, 22.0),
            "freq": rng.uniform(0.6, 1.5),
            "phase": rng.uniform(0, math.pi * 2),
            "max_a": rng.randint(95, 185),
        }
        for _ in range(38)
    ]

    camera_plans = [
        (1.00, 1.08, 0.35, 0.65, 0.45, 0.55),
        (1.07, 1.00, 0.50, 0.50, 0.35, 0.60),
        (1.00, 1.07, 0.60, 0.40, 0.55, 0.45),
    ]

    ffmpeg_cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{W}x{H}", "-pix_fmt", "rgb24", "-r", str(FPS),
        "-i", "-",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        TEMP_SILENT_MP4
    ]
    proc = subprocess.Popen(ffmpeg_cmd, stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)

    total_frames = int(math.ceil(total_duration * FPS))
    for frame_idx in range(total_frames):
        t = frame_idx / float(FPS)

        curr_scene = 0
        for idx, sp in enumerate(scene_spans):
            if sp["start"] <= t < sp["end"] or idx == len(scene_spans) - 1:
                curr_scene = idx
                break

        sp = scene_spans[curr_scene]
        seg_dur = max(0.001, sp["end"] - sp["start"])
        u = smoothstep((t - sp["start"]) / seg_dur)

        z0, z1, px0, px1, py0, py1 = camera_plans[curr_scene % len(camera_plans)]
        zoom = z0 + (z1 - z0) * u
        pan_x = px0 + (px1 - px0) * u
        pan_y = py0 + (py1 - py0) * u

        base_im = loaded_imgs[curr_scene]
        bw, bh = base_im.size
        crop_w = bw / zoom
        crop_h = bh / zoom
        left = (bw - crop_w) * pan_x
        top = (bh - crop_h) * pan_y
        box = (left, top, left + crop_w, top + crop_h)

        cropped = base_im.resize((W, H), resample=Image.Resampling.BICUBIC, box=box).convert("RGBA")
        composited = draw_butterfly_and_particles(cropped, t, particles)
        composited = Image.alpha_composite(composited, grad_overlay)

        proc.stdin.write(composited.convert("RGB").tobytes())

    proc.stdin.close()
    proc.wait()

    print("🔊 [5/5] 燒錄聚光燈字幕並合成最終 MP4...")
    if bgm_path:
        filter_complex = (
            f"[0:v]ass={TEMP_ASS}[vout];"
            f"[2:a]aloop=loop=-1:size=2e+09,volume=0.22[bgm];"
            f"[bgm][1:a]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=250[bgduck];"
            f"[1:a][bgduck]amix=inputs=2:duration=first:dropout_transition=2[aout]"
        )
        subprocess.run([
            "ffmpeg", "-y",
            "-i", TEMP_SILENT_MP4,
            "-i", TEMP_AUDIO,
            "-i", bgm_path,
            "-filter_complex", filter_complex,
            "-map", "[vout]", "-map", "[aout]",
            "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k",
            OUT_MP4
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        subprocess.run([
            "ffmpeg", "-y",
            "-i", TEMP_SILENT_MP4,
            "-i", TEMP_AUDIO,
            "-vf", f"ass={TEMP_ASS}",
            "-map", "0:v", "-map", "1:a",
            "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "192k",
            OUT_MP4
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    for tmp in [TEMP_AUDIO, TEMP_ASS, TEMP_SILENT_MP4]:
        if os.path.exists(tmp):
            os.remove(tmp)

    print(f"🎉 合成完成！輸出路徑: {OUT_MP4}")

if __name__ == "__main__":
    scenes, json_path, audio_path, bgm_path = verify_assets()
    scene_spans, subtitle_blocks, audio_segments, total_duration = parse_tokens_and_build_timeline(json_path)
    build_paused_audio(audio_path, audio_segments, total_duration)
    generate_ass_subtitles(subtitle_blocks)
    render_video(scenes, scene_spans, total_duration, bgm_path)
