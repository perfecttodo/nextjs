import asyncio, json, os, sys, edge_tts
from polyphone_tts import apply_ssml_polyphones
from PIL import Image, ImageDraw, ImageFont

STORIES_DIR = os.path.abspath("public/reading/stories")
AUDIO_DIR = os.path.abspath("public/reading/assets/audio")
COVER_DIR = os.path.abspath("public/reading/assets/covers")
os.makedirs(AUDIO_DIR, exist_ok=True); os.makedirs(COVER_DIR, exist_ok=True)

VOICES = {
    "hk": "zh-HK-HiuMaanNeural",
    "tw": "zh-TW-HsiaoChenNeural",
    "cn": "zh-CN-XiaoxiaoNeural",
    "en": "en-US-AnaNeural"
}

BG_COLORS = [(254, 243, 199), (224, 242, 254), (220, 252, 231), (252, 231, 243), (237, 233, 254)]
ICONS = ["🍋", "🍯", "🦊", "🚚", "🍎", "⭐", "📚"]

def make_cover_if_missing(sid, title, idx):
    out_png = os.path.join(COVER_DIR, f"{sid}.png")
    if os.path.exists(out_png) and os.path.getsize(out_png) > 1024:
        return False
    img = Image.new("RGB", (600, 420), BG_COLORS[idx % len(BG_COLORS)])
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((24, 24, 576, 396), radius=32, fill=(255, 255, 255), outline=(245, 158, 11), width=4)
    font_path = "/System/Library/Fonts/PingFang.ttc"
    f_title = ImageFont.truetype(font_path, 34) if os.path.exists(font_path) else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_path, 22) if os.path.exists(font_path) else ImageFont.load_default()
    draw.text((300, 165), f"{ICONS[idx % len(ICONS)]}  {sid.upper()}", fill=(217, 119, 6), font=f_sub, anchor="mm")
    draw.text((300, 235), title[:16], fill=(30, 41, 59), font=f_title, anchor="mm")
    img.save(out_png, "PNG")
    return True
async def gen_audio_if_missing(sid, lang, track, force=False):
    mp3_path = os.path.join(AUDIO_DIR, f"{sid}_{lang}.mp3")
    if not force and os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1024:
        return False
    tokens = track.get("tokens", [])
    text = (" ".join(t["text"] for t in tokens if not t.get("isBreak")) if lang == "en"
            else "".join(t["text"] for t in tokens if not t.get("isBreak")))
    if not text.strip():
        return False
    # 對普通話 (cn) 與國語 (tw) 自動套用多音字 SSML 精準發音標註
    tts_input = apply_ssml_polyphones(text) if lang in ("cn", "tw") else text
    comm = edge_tts.Communicate(tts_input, VOICES[lang], rate="-8%")
    word_marks = []
    with open(mp3_path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                st = chunk["offset"] / 1e7
                ed = (chunk["offset"] + chunk["duration"]) / 1e7
                word_marks.append((st, ed, chunk["text"]))
    # 若引擎有回傳 WordBoundary，自動按真實音頻總時長等比對齊 tokens 時間軸
    if word_marks:
        total_real = word_marks[-1][1]
        valid = [t for t in tokens if not t.get("isBreak")]
        if valid and valid[-1]["end"] > 0:
            ratio = total_real / valid[-1]["end"]
            for t in tokens:
                t["start"] = round(t["start"] * ratio, 3)
                t["end"] = round(t["end"] * ratio, 3)
    return True

async def main():
    force_ids = {arg for arg in sys.argv[1:] if arg.startswith("story_")}
    index_list = json.load(open(os.path.join(STORIES_DIR, "index.json"), encoding="utf-8"))
    new_cnt = 0
    for idx, item in enumerate(index_list):
        sid = item["id"]
        if force_ids and sid not in force_ids:
            continue
        is_force = sid in force_ids
        s_path = os.path.join(STORIES_DIR, f"{sid}.json")
        if not os.path.exists(s_path):
            continue
        doc = json.load(open(s_path, encoding="utf-8"))
        c_made = make_cover_if_missing(sid, item["titles"].get("hk", sid), idx)
        a_made = False
        for lang in ("hk", "tw", "cn", "en"):
            if lang in doc.get("tracks", {}):
                if await gen_audio_if_missing(sid, lang, doc["tracks"][lang], force=is_force):
                    a_made = True
        if c_made or a_made:
            json.dump(doc, open(s_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            new_cnt += 1
            print(f"✨ 已增量補齊：{sid} - {item['titles'].get('hk')}（封面:{c_made}, 音頻:{a_made}）", flush=True)
    print(f"\n🎉 增量生成完成！本次共處理 {new_cnt} 篇新故事，其餘舊故事已自動跳過。")

if __name__ == "__main__":
    asyncio.run(main())
