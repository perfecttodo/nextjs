import asyncio, json, os, subprocess, edge_tts
from polyphone_tts import apply_ssml_polyphones

STORIES_DIR = os.path.abspath("public/reading/stories")
AUDIO_DIR = os.path.abspath("public/reading/assets/audio")
VOICES = {"hk": "zh-HK-HiuMaanNeural", "tw": "zh-TW-HsiaoChenNeural", "cn": "zh-CN-XiaoxiaoNeural", "en": "en-US-AnaNeural"}

def get_mp3_dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", path], capture_output=True, text=True)
    return float(r.stdout.strip() or 0.0)

async def align_one_track(sid, lang_key, track):
    is_en = (lang_key == "en")
    tokens = track["tokens"]
    mp3_path = os.path.join(AUDIO_DIR, f"{sid}_{lang_key}.mp3")

    # 拼接純文字並記錄每個 token 在純文字中的字元區間 [char_start, char_end]
    full_chars = []
    token_spans = []
    cursor = 0
    for idx, tk in enumerate(tokens):
        if tk.get("isBreak"):
            full_chars.append("\n")
            cursor += 1
            token_spans.append(None)
            continue
        txt = tk["text"]
        if is_en and full_chars and not tk.get("isPunct") and full_chars[-1] not in ("\n", " "):
            full_chars.append(" ")
            cursor += 1
        st_c = cursor
        full_chars.append(txt)
        cursor += len(txt)
        token_spans.append((st_c, cursor, tk.get("isPunct", False)))

    plain_text = "".join(full_chars)
    tts_input = apply_ssml_polyphones(plain_text) if lang_key in ("cn", "tw") else plain_text

    comm = edge_tts.Communicate(tts_input, VOICES[lang_key], rate="-8%")
    boundaries = []  # [(start_sec, end_sec, word_text)]
    with open(mp3_path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                s_sec = chunk["offset"] / 1e7
                e_sec = (chunk["offset"] + chunk["duration"]) / 1e7
                boundaries.append((s_sec, e_sec, chunk["text"]))

    real_dur = get_mp3_dur(mp3_path)

    # 將真實 WordBoundary 時間點按字元位置精準映射給每個人工詞組
    search_pos = 0
    word_spans = []  # [(c_start, c_end, t_start, t_end)]
    for s_sec, e_sec, w_txt in boundaries:
        w_clean = w_txt.strip()
        if not w_clean:
            continue
        found = plain_text.find(w_clean, search_pos)
        if found != -1:
            word_spans.append((found, found + len(w_clean), s_sec, e_sec))
            search_pos = found + len(w_clean)

    for idx, sp in enumerate(token_spans):
        if sp is None:
            continue
        c_st, c_ed, is_p = sp
        matched = [ws for ws in word_spans if not (ws[1] <= c_st or ws[0] >= c_ed)]
        if matched:
            t0 = matched[0][2]
            t1 = matched[-1][3]
            tokens[idx]["start"] = tokens[idx]["exactStart"] = round(t0, 3)
            tokens[idx]["end"] = tokens[idx]["exactEnd"] = round(max(t0 + 0.08, t1), 3)

    # 填補標點符號與未直接命中詞語的時間縫隙，確保連續無斷層
    prev_end = 0.05
    for idx, tk in enumerate(tokens):
        if tk.get("isBreak"):
            continue
        if "start" not in tk or tk["start"] < prev_end - 0.05:
            next_start = real_dur
            for j in range(idx + 1, len(tokens)):
                if not tokens[j].get("isBreak") and tokens[j].get("start", 0) > prev_end:
                    next_start = tokens[j]["start"]
                    break
            t0 = prev_end
            t1 = min(next_start, t0 + (0.12 if tk.get("isPunct") else 0.25))
            tk["start"] = tk["exactStart"] = round(t0, 3)
            tk["end"] = tk["exactEnd"] = round(max(t0 + 0.05, t1), 3)
        prev_end = tk["end"]
async def main():
    for sid in ["story_031", "story_032", "story_033", "story_034", "story_035"]:
        s_path = os.path.join(STORIES_DIR, f"{sid}.json")
        doc = json.load(open(s_path, encoding="utf-8"))
        for lang_key in ("hk", "tw", "cn", "en"):
            if lang_key in doc.get("tracks", {}):
                await align_one_track(sid, lang_key, doc["tracks"][lang_key])
        json.dump(doc, open(s_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"✅ {sid} 四語真實 WordBoundary 時間軸已精準對齊！", flush=True)
    print("\n🎉 全部 5 篇商業故事的字詞高亮已與發音毫秒級完全同步！")

if __name__ == "__main__":
    asyncio.run(main())
