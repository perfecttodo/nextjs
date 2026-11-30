import asyncio, hashlib, json, os, re, edge_tts, jieba
from opencc import OpenCC
from polyphone_tts import apply_ssml_polyphones

cc_t2s = OpenCC('t2s')
STORIES_DIR = os.path.abspath("public/reading/stories")
AUDIO_DIR = os.path.abspath("public/reading/assets/audio")
WORDS_DIR = os.path.abspath("public/reading/assets/words")
os.makedirs(AUDIO_DIR, exist_ok=True); os.makedirs(WORDS_DIR, exist_ok=True)

# 註冊兒童商業故事專屬詞彙，確保不被拆散
for w in ["小松鼠", "檸檬汁", "柠檬汁", "小攤", "小摊", "薄荷葉", "薄荷叶", "第一桶金", "蜂蜜麵包", "蜂蜜面包",
          "回頭客", "回头客", "跳蚤市集", "小刺蝟", "小刺猬", "彩色畫筆", "彩色画笔", "小河狸", "森林快遞",
          "森林快递", "貓頭鷹", "猫头鹰", "存錢罐", "存钱罐", "金蘋果樹", "金苹果树", "零用錢", "零用钱"]:
    jieba.add_word(w)

VOICES = {
    "hk": "zh-HK-HiuMaanNeural",
    "tw": "zh-TW-HsiaoChenNeural",
    "cn": "zh-CN-XiaoxiaoNeural",
    "en": "en-US-AnaNeural"
}

def tokenize_line(line_hk, is_en=False):
    if is_en:
        return re.findall(r"[A-Za-z0-9']+|[.,!?;:\"'()-]", line_hk)
    # 先在簡體上用 jieba 進行自然詞語切分，再映射回繁體，分詞準確率最高
    line_cn = cc_t2s.convert(line_hk)
    words_cn = [w for w in jieba.cut(line_cn) if w.strip()]
    res, pos = [], 0
    for w_cn in words_cn:
        w_hk = line_hk[pos:pos + len(w_cn)]
        pos += len(w_cn)
        res.append((w_hk, w_cn))
    return res

async def gen_word_audio(word_text, lang_code):
    key = f"{lang_code}:{word_text}".encode("utf-8")
    h = hashlib.md5(key).hexdigest()[:12]
    rel = f"./assets/words/{h}.mp3"
    out_mp3 = os.path.join(WORDS_DIR, f"{h}.mp3")
    if not os.path.exists(out_mp3) or os.path.getsize(out_mp3) < 256:
        tts_txt = apply_ssml_polyphones(word_text) if lang_code in ("zh-CN", "zh-TW") else word_text
        comm = edge_tts.Communicate(tts_txt, {"zh-HK": VOICES["hk"], "zh-TW": VOICES["tw"], "zh-CN": VOICES["cn"], "en-US": VOICES["en"]}[lang_code])
        await comm.save(out_mp3)
    return rel

async def rebuild_story_with_words(sid):
    s_path = os.path.join(STORIES_DIR, f"{sid}.json")
    doc = json.load(open(s_path, encoding="utf-8"))

    # 提取原本的標題與各段落原文
    def extract_lines(track_tokens):
        lines, cur = [], []
        for tk in track_tokens:
            if tk.get("isBreak"):
                lines.append("".join(cur) if not any(c.isascii() and c.isalpha() for c in cur) else " ".join(cur))
                cur = []
            else:
                cur.append(tk.get("text_hk") or tk.get("text") or "")
        if cur:
            lines.append("".join(cur) if not any(c.isascii() and c.isalpha() for c in cur) else " ".join(cur))
        return lines

    hk_lines = extract_lines(doc["tracks"]["hk"]["tokens"])
    en_lines = extract_lines(doc["tracks"]["en"]["tokens"])

    for lang_key, lang_code in [("hk", "zh-HK"), ("tw", "zh-TW"), ("cn", "zh-CN"), ("en", "en-US")]:
        is_en = (lang_key == "en")
        src_lines = en_lines if is_en else hk_lines
        tokens = []
        t_cur = 0.15

        for l_idx, line in enumerate(src_lines):
            units = tokenize_line(line, is_en=is_en)
            for u in units:
                if is_en:
                    w_hk = w_tw = w_cn = disp = u
                else:
                    w_hk, w_cn = u
                    w_tw = w_hk
                    disp = w_cn if lang_key == "cn" else w_hk

                is_punct = all(ch in "，。！？；：「」『』、,.!?;:\"'()-" for ch in disp)
                dur = 0.14 if is_punct else max(0.24, len(disp) * (0.11 if is_en else 0.22))
                tok_obj = {
                    "text": disp,
                    "text_hk": w_hk,
                    "text_tw": w_tw,
                    "text_cn": w_cn,
                    "isPunct": is_punct,
                    "start": round(t_cur, 3),
                    "end": round(t_cur + dur, 3),
                    "exactStart": round(t_cur, 3),
                    "exactEnd": round(t_cur + dur, 3)
                }
                if not is_punct:
                    tok_obj["wordAudio"] = await gen_word_audio(disp, lang_code)
                tokens.append(tok_obj)
                t_cur += dur

            if l_idx < len(src_lines) - 1:
                tokens.append({"isBreak": True, "text": "\n"})
                t_cur += 0.35

        # 重新生成整篇故事音頻並根據真實總時長校準每個詞語的起止時間
        mp3_path = os.path.join(AUDIO_DIR, f"{sid}_{lang_key}.mp3")
        full_text = (" ".join(t["text"] for t in tokens if not t.get("isBreak")) if is_en
                     else "".join(t["text"] for t in tokens if not t.get("isBreak")))
        tts_in = apply_ssml_polyphones(full_text) if lang_key in ("cn", "tw") else full_text
        comm = edge_tts.Communicate(tts_in, VOICES[lang_key], rate="-8%")
        last_end = 0.0
        with open(mp3_path, "wb") as f:
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    f.write(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    last_end = (chunk["offset"] + chunk["duration"]) / 1e7

        if last_end > 0 and t_cur > 0:
            ratio = last_end / t_cur
            for t in tokens:
                if not t.get("isBreak"):
                    t["start"] = round(t["start"] * ratio, 3)
                    t["end"] = round(t["end"] * ratio, 3)
                    t["exactStart"] = t["start"]
                    t["exactEnd"] = t["end"]

        rel_audio = f"./assets/audio/{sid}_{lang_key}.mp3"
        doc["tracks"][lang_key] = {
            "lang": lang_code,
            "audioUrl": rel_audio,
            "exactAudioUrl": rel_audio,
            "tokens": tokens
        }

    json.dump(doc, open(s_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"✅ {sid} 已完成詞語級分詞（jieba）＋ 單詞獨立點讀音頻（wordAudio）＋ 四語時間軸校準！", flush=True)

async def main():
    for sid in ["story_031", "story_032", "story_033", "story_034", "story_035"]:
        await rebuild_story_with_words(sid)
    print("\n🎉 全部 5 篇商業故事的字詞分詞與點讀發音已與前 30 篇 100% 統一！")

if __name__ == "__main__":
    asyncio.run(main())
