# @auto-run
import json
import math
import os
import random
import re
import subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

STORY_ID = "story_001"
LANG = "cn"
BASE_DIR = Path(f"stories/{STORY_ID}")
SCENES_DIR = BASE_DIR / "scenes"
OUTPUT_MP4 = BASE_DIR / f"{STORY_ID}_{LANG}_exact.mp4"
OUTPUT_ASS = BASE_DIR / f"{STORY_ID}_{LANG}_exact.ass"

WIDTH, HEIGHT = 1280, 720
FPS = 30
PAUSE_SEC = 0.40
PAUSE_MS = int(PAUSE_SEC * 1000)
TRANSITION_SEC = 0.55

def find_asset_file(filename_pattern: str) -> Path:
    candidates = []
    for root, _, files in os.walk("."):
        if "node_modules" in root or ".git" in root:
            continue
        for f in files:
            if f == filename_pattern:
                p = Path(root) / f
                if f"/{LANG}/" in p.as_posix():
                    candidates.append(p)
    if not candidates:
        raise FileNotFoundError(f"找不到符合 /{LANG}/ 路徑的檔案: {filename_pattern}")
    return candidates[0]

def detect_text_index(tokens: list) -> int:
    for item in tokens:
        if isinstance(item, list) and len(item) >= 5:
            for idx, val in enumerate(item):
                if isinstance(val, str) and re.search(r"[\u4e00-\u9fff，。！？、]", val):
                    return idx
    return 1

def smoothstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)

def format_ass_time(ms: int) -> str:
    ms = max(0, int(round(ms)))
    h = ms // 3600000
    m = (ms % 3600000) // 60000
    s = (ms % 60000) // 1000
    cs = (ms % 1000) // 10
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"

def clean_cjk_len(text: str) -> int:
    return len(re.sub(r"[^\u4e00-\u9fffA-Za-z0-9]", "", text))

def insert_line_break_if_needed(phrase_tokens: list) -> dict:
    full_text = "".join(t["text"] for t in phrase_tokens)
    total_chars = clean_cjk_len(full_text)
    break_after_idx = -1
    if total_chars > 14 and len(phrase_tokens) > 1:
        acc = 0
        best_diff = 999
        target = total_chars / 2.0
        for i in range(len(phrase_tokens) - 1):
            acc += clean_cjk_len(phrase_tokens[i]["text"])
            diff = abs(acc - target)
            if diff < best_diff:
                best_diff = diff
                break_after_idx = i
    return {"break_after_idx": break_after_idx}

def main():
    scene_files = sorted(SCENES_DIR.glob("scene_*.jpg"))
    if len(scene_files) != 3:
        raise RuntimeError(f"預期 3 張場景圖，實際找到 {len(scene_files)} 張")

    audio_path = find_asset_file(f"{STORY_ID}_exact.mp3")
    json_path = find_asset_file(f"{STORY_ID}_{LANG}.json")
    print(f"✅ 驗證音軌: {audio_path}")
    print(f"✅ 驗證時間軸: {json_path}")

    raw_data = json.loads(json_path.read_text(encoding="utf-8"))
    tokens_raw = raw_data if isinstance(raw_data, list) else raw_data.get("tokens", raw_data.get("words", []))
    text_idx = detect_text_index(tokens_raw)

    # 提取標題與正文 tokens
    title_target = "小兔子找朋友"
    parsed_tokens = []
    for item in tokens_raw:
        if not isinstance(item, list) or len(item) < 5:
            continue
        txt = str(item[text_idx]).strip()
        start_ms = int(item[3])
        end_ms = int(item[4])
        if txt:
            parsed_tokens.append({"text": txt, "orig_start": start_ms, "orig_end": end_ms})

    # 切分音訊並加入逗號 0.40s 停頓，建立唯一時間基準
    temp_files = []
    concat_entries = []
    sil_wav = BASE_DIR / "sil_pause.wav"
    subprocess.run([
        "ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono",
        "-t", f"{PAUSE_SEC:.2f}", "-c:a", "pcm_s16le", str(sil_wav)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    temp_files.append(sil_wav)

    # 識別標題 tokens
    acc_title = ""
    title_end_idx = -1
    for i, tk in enumerate(parsed_tokens):
        clean_t = re.sub(r"\s+", "", tk["text"])
        if len(acc_title) < len(title_target):
            acc_title += clean_t
            title_end_idx = i
        else:
            break

    shift_ms = 0
    seg_idx = 0
    last_cut_orig_ms = 0

    for i, tk in enumerate(parsed_tokens):
        tk["start_ms"] = tk["orig_start"] + shift_ms
        tk["end_ms"] = tk["orig_end"] + shift_ms
        tk["is_title"] = (i <= title_end_idx)

        has_comma = bool(re.search(r"[，、]", tk["text"]))
        is_last_token = (i == len(parsed_tokens) - 1)

        if has_comma and not is_last_token:
            cut_orig_ms = tk["orig_end"]
            seg_wav = BASE_DIR / f"seg_{seg_idx:03d}.wav"
            subprocess.run([
                "ffmpeg", "-y", "-i", str(audio_path),
                "-ss", f"{last_cut_orig_ms / 1000.0:.3f}",
                "-to", f"{cut_orig_ms / 1000.0:.3f}",
                "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le", str(seg_wav)
            ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            temp_files.append(seg_wav)
            concat_entries.append(f"file '{seg_wav.name}'")
            concat_entries.append(f"file '{sil_wav.name}'")
            seg_idx += 1
            last_cut_orig_ms = cut_orig_ms
            shift_ms += PAUSE_MS

    # 最後一段音訊
    seg_wav = BASE_DIR / f"seg_{seg_idx:03d}.wav"
    subprocess.run([
        "ffmpeg", "-y", "-i", str(audio_path),
        "-ss", f"{last_cut_orig_ms / 1000.0:.3f}",
        "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le", str(seg_wav)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    temp_files.append(seg_wav)
    concat_entries.append(f"file '{seg_wav.name}'")

    concat_txt = BASE_DIR / "concat_audio.txt"
    concat_txt.write_text("\n".join(concat_entries) + "\n", encoding="utf-8")
    temp_files.append(concat_txt)

    padded_wav = BASE_DIR / "padded_voice.wav"
    subprocess.run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c:a", "pcm_s16le", str(padded_wav)
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    temp_files.append(padded_wav)

    # ffprobe 量測真實停頓後音軌總時長
    probe = subprocess.run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(padded_wav)
    ], capture_output=True, text=True, check=True)
    audio_dur = float(probe.stdout.strip())
    total_frames = math.ceil(audio_dur * FPS)
    print(f"⏱️ 停頓後音軌總時長: {audio_dur:.3f}s | 總影格數: {total_frames}")

    # 分組標題與短分句，同時計算分鏡時間軸 (scene_ranges)
    title_tokens = [t for t in parsed_tokens if t["is_title"]]
    body_tokens = [t for t in parsed_tokens if not t["is_title"]]

    phrases = []
    cur_phrase = []
    for tk in body_tokens:
        cur_phrase.append(tk)
        if re.search(r"[，、。！？]", tk["text"]):
            phrases.append(cur_phrase)
            cur_phrase = []
    if cur_phrase:
        phrases.append(cur_phrase)

    # 計算 3 個分鏡的精準切換毫秒邊界 (按句末標點 。！？ 切換)
    sentence_end_ms = []
    for ph in phrases:
        if re.search(r"[。！？]", ph[-1]["text"]):
            sentence_end_ms.append(ph[-1]["end_ms"])
    while len(sentence_end_ms) < len(scene_files):
        sentence_end_ms.append(int(audio_dur * 1000))
    sentence_end_ms[-1] = int(math.ceil(audio_dur * 1000))

    scene_ranges = []
    prev_ms = 0
    for idx, end_ms in enumerate(sentence_end_ms[:len(scene_files)]):
        scene_ranges.append((prev_ms / 1000.0, end_ms / 1000.0, scene_files[idx]))
        prev_ms = end_ms

    # 生成 ASS 字幕（自動匹配字體）
    font_name = "PingFang TC" if LANG in ("hk", "tw") else "PingFang SC"
    ass_lines = [
        "[Script Info]",
        f"Title: {STORY_ID}_{LANG}",
        "ScriptType: v4.00+",
        f"PlayResX: {WIDTH}",
        f"PlayResY: {HEIGHT}",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: TitleCenter,{font_name},64,&H00FFFFFF,&H000000FF,&H002B1D0E,&H80000000,-1,0,0,0,100,100,2,0,1,4,2,5,40,40,0,1",
        f"Style: Default,{font_name},44,&H00FFFFFF,&H000000FF,&H00221810,&H80000000,-1,0,0,0,100,100,1,0,1,3,1,2,40,40,36,1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
    ]

    # 渲染正中央標題（逐詞聚光燈 + 首詞上浮淡入 + 末詞淡出）
    if title_tokens:
        t_start = title_tokens[0]["start_ms"]
        t_end = title_tokens[-1]["end_ms"] + 250
        for step_i, active_tk in enumerate(title_tokens):
            ev_s = active_tk["start_ms"]
            ev_e = title_tokens[step_i + 1]["start_ms"] if step_i + 1 < len(title_tokens) else t_end
            anim = ""
            if step_i == 0:
                anim = r"{\fad(280,0)\move(640,385,640,360,0,320)}"
            elif step_i == len(title_tokens) - 1:
                anim = r"{\pos(640,360)\fad(0,250)}"
            else:
                anim = r"{\pos(640,360)}"

            parts = [anim]
            for j, tk in enumerate(title_tokens):
                color = r"{\1c&H003CE6FF&}" if j == step_i else r"{\1c&H00FFFFFF&}"
                parts.append(f"{color}{tk['text']}")
            ass_lines.append(
                f"Dialogue: 1,{format_ass_time(ev_s)},{format_ass_time(ev_e)},TitleCenter,,0,0,0,,{''.join(parts)}"
            )

    # 渲染底部短句分屏（超過 14 字自動 \N 雙行居中 + 聚光燈）
    for p_idx, ph in enumerate(phrases):
        lb_info = insert_line_break_if_needed(ph)
        break_idx = lb_info["break_after_idx"]
        ph_start = ph[0]["start_ms"]
        has_comma = bool(re.search(r"[，、]", ph[-1]["text"]))
        ph_end = ph[-1]["end_ms"] + (PAUSE_MS if has_comma else 120)

        for step_i, active_tk in enumerate(ph):
            ev_s = active_tk["start_ms"]
            ev_e = ph[step_i + 1]["start_ms"] if step_i + 1 < len(ph) else ph_end
            if step_i == 0:
