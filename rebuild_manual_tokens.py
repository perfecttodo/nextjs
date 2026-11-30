import asyncio, hashlib, json, os, edge_tts
from opencc import OpenCC
from polyphone_tts import apply_ssml_polyphones

cc_t2s = OpenCC('t2s')
STORIES_DIR = os.path.abspath("public/reading/stories")
AUDIO_DIR = os.path.abspath("public/reading/assets/audio")
WORDS_DIR = os.path.abspath("public/reading/assets/words")

# 人工精準切分的兒童閱讀詞語陣列（與前 30 篇粒度完全一致）
MANUAL_STORIES = {
    "story_031": {
        "hk": [
            ["小松鼠", "的", "檸檬汁", "小攤"],
            ["炎熱", "的", "夏天", "到了", "，", "森林裡", "的", "小動物們", "跑完步", "都", "覺得", "好", "口渴", "。"],
            ["聰明", "的", "小松鼠", "發現了", "這個", "需求", "，", "決定", "在", "樹蔭下", "開", "一間", "檸檬汁", "小攤", "。"],
            ["一開始", "，", "大家", "只是", "路過", "看一看", "。", "小松鼠", "靈機一動", "，", "在", "杯子裡", "加了", "一片", "清香", "的", "薄荷葉", "，", "還", "插上", "彩色", "吸管", "。"],
            ["清涼", "又", "特別", "的", "薄荷", "檸檬汁", "立刻", "吸引了", "小兔子", "和", "小鹿", "來", "排隊", "購買", "。"],
            ["小松鼠", "很快", "賺到了", "第一桶金", "，", "他", "開心地", "明白", "：", "發現", "別人", "的", "需要", "，", "並", "做得", "比", "別人", "更", "用心", "，", "就是", "好", "生意", "！"]
        ],
        "en": [
            ["Little", "Squirrel's", "Lemonade", "Stand"],
            ["Hot", "summer", "arrived", ",", "and", "all", "the", "forest", "animals", "felt", "very", "thirsty", "after", "running", "."],
            ["Clever", "Little", "Squirrel", "noticed", "this", "need", "and", "opened", "a", "lemonade", "stand", "under", "a", "shady", "tree", "."],
            ["At", "first", ",", "animals", "just", "walked", "by", ".", "Squirrel", "had", "a", "bright", "idea", ":", "he", "added", "a", "fresh", "mint", "leaf", "and", "a", "colorful", "straw", "."],
            ["The", "cool", "and", "special", "mint", "lemonade", "quickly", "attracted", "Little", "Rabbit", "and", "Little", "Deer", "to", "line", "up", "."],
            ["Squirrel", "soon", "earned", "his", "first", "coins", "and", "learned", ":", "finding", "what", "others", "need", "and", "adding", "a", "thoughtful", "touch", "makes", "a", "great", "business", "!"]
        ]
    },
    "story_032": {
        "hk": [
            ["小熊", "的", "蜂蜜", "麵包店"],
            ["小熊", "開了", "一間", "蜂蜜", "麵包店", "，", "他", "先", "拿出", "小本子", "仔細", "計算", "成本", "：", "麵粉", "要", "三個", "硬幣", "，", "純天然", "蜂蜜", "要", "兩個", "硬幣", "。"],
            ["如果", "每個", "麵包", "賣", "四個", "硬幣", "就", "會", "虧本", "，", "賣", "十個", "硬幣", "大家", "又", "買不起", "。", "最後", "小熊", "定了", "一個", "公道", "的", "價格", "：", "七個", "硬幣", "。"],
            ["鄰居", "小狐狸", "建議", "他", "少放", "一點", "蜂蜜", "省", "成本", "，", "但", "小熊", "搖搖頭", "，", "堅持", "每天", "用", "最新鮮", "的", "純蜂蜜", "烘焙", "。"],
            ["香噴噴", "的", "麵包", "讓", "小動物們", "吃過", "一次", "就", "愛上了", "，", "每天", "都", "帶著", "朋友", "來", "光顧", "。"],
            ["小熊", "懂得了", "：", "算清楚", "成本", "與", "利潤", "，", "並", "用", "誠信", "守住", "品質", "，", "才能", "贏得", "長久", "的", "回頭客", "。"]
        ],
        "en": [
            ["Little", "Bear's", "Honey", "Bakery"],
            ["Little", "Bear", "opened", "a", "honey", "bakery", "and", "carefully", "calculated", "his", "costs", ":", "three", "coins", "for", "flour", "and", "two", "coins", "for", "pure", "honey", "."],
            ["Selling", "at", "four", "coins", "would", "lose", "money", ",", "while", "ten", "coins", "was", "too", "expensive", ".", "So", "Bear", "set", "a", "fair", "price", "of", "seven", "coins", "."],
            ["Little", "Fox", "suggested", "using", "less", "honey", "to", "save", "money", ",", "but", "Bear", "refused", "and", "insisted", "on", "baking", "with", "fresh", ",", "pure", "honey", "."],
            ["The", "delicious", "bread", "won", "everyone's", "heart", ",", "and", "animals", "returned", "every", "day", "with", "their", "friends", "."],
            ["Bear", "learned", "that", "knowing", "your", "costs", "and", "keeping", "high", "quality", "with", "honesty", "builds", "lasting", "customer", "trust", "."]
        ]
    },
    "story_033": {
        "hk": [
            ["小狐狸", "與", "小刺蝟", "的", "市集", "交換"],
            ["森林", "週末", "舉辦了", "跳蚤", "市集", "，", "小狐狸", "帶著", "兩盒", "已經", "玩膩", "的", "木頭", "積木", "，", "卻", "非常", "想要", "一套", "彩色", "畫筆", "。"],
            ["不遠處", "，", "小刺蝟", "正", "抱著", "一盒", "全新", "的", "彩色", "畫筆", "發愁", "，", "因為", "他", "家裡", "已經", "有", "兩盒", "畫筆", "，", "反而", "很", "想玩", "積木", "。"],
            ["兩人", "在", "市集", "相遇", "，", "一聊", "才", "發現", "彼此", "正好", "擁有", "對方", "最", "需要", "的", "寶貝", "！"],
            ["於是", "他們", "高高興興地", "交換了", "禮物", "，", "沒有", "花費", "一個", "硬幣", "，", "兩個人", "都", "得到了", "夢寐以求", "的", "東西", "。"],
            ["這", "就是", "交易", "最", "神奇", "的", "地方", "：", "讓", "閒置", "的", "物品", "流動", "起來", "，", "就", "能", "創造出", "雙贏", "的", "新價值", "。"]
        ],
        "en": [
            ["The", "Forest", "Market", "Swap"],
            ["At", "the", "weekend", "forest", "market", ",", "Little", "Fox", "brought", "two", "boxes", "of", "wooden", "blocks", "he", "no", "longer", "played", "with", ",", "wishing", "for", "colored", "pencils", "."],
            ["Nearby", ",", "Little", "Hedgehog", "held", "an", "extra", "set", "of", "colored", "pencils", ",", "wishing", "he", "had", "wooden", "blocks", "to", "build", "a", "castle", "."],
            ["When", "they", "met", "and", "talked", ",", "they", "realized", "each", "had", "exactly", "what", "the", "other", "needed", "most", "!"],
            ["They", "happily", "swapped", "their", "items", "without", "spending", "a", "single", "coin", ",", "and", "both", "walked", "away", "thrilled", "."],
            ["That", "is", "the", "magic", "of", "trade", ":", "when", "unused", "items", "move", "to", "those", "who", "value", "them", ",", "everyone", "wins", "."]
        ]
    },
    "story_034": {
        "hk": [
            ["小河狸", "的", "森林", "快遞", "公司"],
            ["小河狸", "創辦了", "森林", "快遞", "公司", "，", "可是", "他", "一個人", "既要", "打包", "又要", "跑步", "送貨", "，", "每天", "累得", "氣喘吁吁", "，", "包裹", "還是", "送不完", "。"],
            ["小河狸", "停下來", "思考", "：", "每個人", "都", "有", "不同", "的", "專長", "，", "為什麼", "不", "組建", "一支", "團隊", "呢", "？"],
            ["他", "邀請", "飛得", "最快", "的", "貓頭鷹", "負責", "山頂", "急件", "，", "跑得", "穩健", "的", "小鹿", "負責", "平原", "配送", "，", "自己", "則", "專心", "在", "倉庫", "分類", "打包", "。"],
            ["分工", "合作", "後", "，", "快遞", "速度", "比", "原來", "快了", "三倍", "，", "森林裡", "的", "訂單", "像", "雪片般", "飛來", "，", "大家", "的", "收入", "也", "都", "增加了", "。"],
            ["小河狸", "自豪地", "說", "：", "一個人", "走得快", "，", "但", "懂得", "發揮", "每個人", "的", "長處", "、", "合作", "共贏", "，", "才能", "走得", "更遠", "！"]
        ],
        "en": [
            ["Little", "Beaver's", "Forest", "Express"],
            ["Little", "Beaver", "started", "a", "forest", "delivery", "service", ",", "but", "packing", "and", "running", "alone", "left", "him", "exhausted", "with", "delayed", "parcels", "."],
            ["Beaver", "paused", "and", "thought", ":", "everyone", "has", "unique", "strengths", ",", "so", "why", "not", "build", "a", "team", "?"],
            ["He", "invited", "fast-flying", "Owl", "for", "mountain", "express", ",", "steady", "Deer", "for", "valley", "routes", ",", "while", "he", "organized", "packages", "at", "the", "hub", "."],
            ["With", "teamwork", "and", "division", "of", "labor", ",", "deliveries", "became", "three", "times", "faster", ",", "orders", "poured", "in", ",", "and", "everyone", "earned", "more", "."],
            ["Beaver", "smiled", "proudly", ":", "working", "alone", "is", "tough", ",", "but", "combining", "strengths", "creates", "a", "winning", "team", "!"]
        ]
    },
    "story_035": {
        "hk": [
            ["小豬", "存錢罐裡", "的", "金蘋果樹"],
            ["小豬", "收到", "十個", "金幣", "的", "零用錢", "，", "如果", "立刻", "拿去", "買", "糖果", "，", "很快", "就", "會", "全部", "吃光光", "。"],
            ["小豬", "忍住了", "誘惑", "，", "把", "金幣", "放進", "小豬", "存錢罐裡", "，", "每週", "還", "幫", "媽媽", "打掃", "院子", "再", "存下", "兩個", "金幣", "。"],
            ["三個月", "後", "，", "他", "用", "存下來", "的", "金幣", "買了", "一棵", "優質", "蘋果", "樹苗", "，", "每天", "悉心", "澆水", "施肥", "。"],
            ["秋天", "到了", "，", "蘋果樹", "結滿了", "又大又甜", "的", "紅蘋果", "，", "小豬", "不僅", "自己", "吃不完", "，", "還", "把", "多餘", "的", "蘋果", "拿到", "市集", "換回", "更多", "金幣", "。"],
            ["小豬", "終於", "明白", "什麼", "是", "投資", "：", "把", "今天", "的", "零用錢", "變成", "會", "長大", "的", "資產", "，", "未來", "就", "會", "收穫", "源源不斷", "的", "果實", "！"]
        ],
        "en": [
            ["The", "Golden", "Apple", "Tree", "Investment"],
            ["Little", "Pig", "received", "ten", "gold", "coins", ".", "If", "he", "spent", "them", "all", "on", "candy", "right", "away", ",", "they", "would", "vanish", "in", "a", "day", "."],
            ["Pig", "resisted", "the", "temptation", ",", "saved", "the", "coins", "in", "his", "piggy", "bank", ",", "and", "added", "two", "more", "each", "week", "by", "helping", "with", "chores", "."],
            ["Three", "months", "later", ",", "he", "used", "his", "savings", "to", "buy", "a", "young", "apple", "tree", "and", "watered", "it", "carefully", "every", "day", "."],
            ["By", "autumn", ",", "the", "tree", "was", "full", "of", "sweet", "red", "apples", ".", "Pig", "enjoyed", "them", "and", "sold", "the", "extra", "apples", "at", "the", "market", "for", "even", "more", "coins", "."],
            ["Pig", "discovered", "the", "secret", "of", "investing", ":", "turning", "today's", "savings", "into", "growing", "assets", "brings", "harvests", "year", "after", "year", "!"]
        ]
    }
}
VOICES = {"hk": "zh-HK-HiuMaanNeural", "tw": "zh-TW-HsiaoChenNeural", "cn": "zh-CN-XiaoxiaoNeural", "en": "en-US-AnaNeural"}

async def gen_word_audio(word_text, lang_code):
    h = hashlib.md5(f"{lang_code}:{word_text}".encode("utf-8")).hexdigest()[:12]
    rel, out_mp3 = f"./assets/words/{h}.mp3", os.path.join(WORDS_DIR, f"{h}.mp3")
    if not os.path.exists(out_mp3) or os.path.getsize(out_mp3) < 256:
        tts_txt = apply_ssml_polyphones(word_text) if lang_code in ("zh-CN", "zh-TW") else word_text
        await edge_tts.Communicate(tts_txt, {"zh-HK": VOICES["hk"], "zh-TW": VOICES["tw"], "zh-CN": VOICES["cn"], "en-US": VOICES["en"]}[lang_code]).save(out_mp3)
    return rel

async def main():
    for sid, mdata in MANUAL_STORIES.items():
        s_path = os.path.join(STORIES_DIR, f"{sid}.json")
        doc = json.load(open(s_path, encoding="utf-8"))
        for lang_key, lang_code in [("hk", "zh-HK"), ("tw", "zh-TW"), ("cn", "zh-CN"), ("en", "en-US")]:
            is_en = (lang_key == "en")
            lines = mdata["en"] if is_en else mdata["hk"]
            tokens, t_cur = [], 0.15
            for l_idx, word_list in enumerate(lines):
                for w in word_list:
                    w_hk = w_tw = w
                    w_cn = w if is_en else cc_t2s.convert(w)
                    disp = w_cn if lang_key == "cn" else w_hk
                    is_punct = all(ch in "，。！？；：「」『』、,.!?;:\"'()-" for ch in disp)
                    dur = 0.14 if is_punct else max(0.24, len(disp) * (0.11 if is_en else 0.22))
                    tk = {"text": disp, "text_hk": w_hk, "text_tw": w_tw, "text_cn": w_cn, "isPunct": is_punct,
                          "start": round(t_cur, 3), "end": round(t_cur + dur, 3), "exactStart": round(t_cur, 3), "exactEnd": round(t_cur + dur, 3)}
                    if not is_punct:
                        tk["wordAudio"] = await gen_word_audio(disp, lang_code)
                    tokens.append(tk); t_cur += dur
                if l_idx < len(lines) - 1:
                    tokens.append({"isBreak": True, "text": "\n"}); t_cur += 0.35

            mp3_path = os.path.join(AUDIO_DIR, f"{sid}_{lang_key}.mp3")
            full_text = (" ".join(t["text"] for t in tokens if not t.get("isBreak")) if is_en else "".join(t["text"] for t in tokens if not t.get("isBreak")))
            tts_in = apply_ssml_polyphones(full_text) if lang_key in ("cn", "tw") else full_text
            comm = edge_tts.Communicate(tts_in, VOICES[lang_key], rate="-8%")
            last_end = 0.0
            with open(mp3_path, "wb") as f:
                async for chunk in comm.stream():
                    if chunk["type"] == "audio": f.write(chunk["data"])
                    elif chunk["type"] == "WordBoundary": last_end = (chunk["offset"] + chunk["duration"]) / 1e7
            if last_end > 0 and t_cur > 0:
                ratio = last_end / t_cur
                for t in tokens:
                    if not t.get("isBreak"):
                        t["start"] = t["exactStart"] = round(t["start"] * ratio, 3)
                        t["end"] = t["exactEnd"] = round(t["end"] * ratio, 3)

            rel_audio = f"./assets/audio/{sid}_{lang_key}.mp3"
            doc["tracks"][lang_key] = {"lang": lang_code, "audioUrl": rel_audio, "exactAudioUrl": rel_audio, "tokens": tokens}
        json.dump(doc, open(s_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"✅ {sid} 已採用人工精準詞組切分重建完成！", flush=True)

if __name__ == "__main__": asyncio.run(main())
VOICES = {"hk": "zh-HK-HiuMaanNeural", "tw": "zh-TW-HsiaoChenNeural", "cn": "zh-CN-XiaoxiaoNeural", "en": "en-US-AnaNeural"}

async def gen_word_audio(word_text, lang_code):
    h = hashlib.md5(f"{lang_code}:{word_text}".encode("utf-8")).hexdigest()[:12]
    rel, out_mp3 = f"./assets/words/{h}.mp3", os.path.join(WORDS_DIR, f"{h}.mp3")
    if not os.path.exists(out_mp3) or os.path.getsize(out_mp3) < 256:
        tts_txt = apply_ssml_polyphones(word_text) if lang_code in ("zh-CN", "zh-TW") else word_text
        await edge_tts.Communicate(tts_txt, {"zh-HK": VOICES["hk"], "zh-TW": VOICES["tw"], "zh-CN": VOICES["cn"], "en-US": VOICES["en"]}[lang_code]).save(out_mp3)
    return rel

async def main():
    for sid, mdata in MANUAL_STORIES.items():
        s_path = os.path.join(STORIES_DIR, f"{sid}.json")
        doc = json.load(open(s_path, encoding="utf-8"))
        for lang_key, lang_code in [("hk", "zh-HK"), ("tw", "zh-TW"), ("cn", "zh-CN"), ("en", "en-US")]:
            is_en = (lang_key == "en")
            lines = mdata["en"] if is_en else mdata["hk"]
            tokens, t_cur = [], 0.15
            for l_idx, word_list in enumerate(lines):
                for w in word_list:
                    w_hk = w_tw = w
                    w_cn = w if is_en else cc_t2s.convert(w)
                    disp = w_cn if lang_key == "cn" else w_hk
                    is_punct = all(ch in "，。！？；：「」『』、,.!?;:\"'()-" for ch in disp)
                    dur = 0.14 if is_punct else max(0.24, len(disp) * (0.11 if is_en else 0.22))
                    tk = {"text": disp, "text_hk": w_hk, "text_tw": w_tw, "text_cn": w_cn, "isPunct": is_punct,
                          "start": round(t_cur, 3), "end": round(t_cur + dur, 3), "exactStart": round(t_cur, 3), "exactEnd": round(t_cur + dur, 3)}
                    if not is_punct:
                        tk["wordAudio"] = await gen_word_audio(disp, lang_code)
                    tokens.append(tk); t_cur += dur
                if l_idx < len(lines) - 1:
                    tokens.append({"isBreak": True, "text": "\n"}); t_cur += 0.35

            mp3_path = os.path.join(AUDIO_DIR, f"{sid}_{lang_key}.mp3")
            full_text = (" ".join(t["text"] for t in tokens if not t.get("isBreak")) if is_en else "".join(t["text"] for t in tokens if not t.get("isBreak")))
            tts_in = apply_ssml_polyphones(full_text) if lang_key in ("cn", "tw") else full_text
            comm = edge_tts.Communicate(tts_in, VOICES[lang_key], rate="-8%")
            last_end = 0.0
            with open(mp3_path, "wb") as f:
                async for chunk in comm.stream():
                    if chunk["type"] == "audio": f.write(chunk["data"])
                    elif chunk["type"] == "WordBoundary": last_end = (chunk["offset"] + chunk["duration"]) / 1e7
            if last_end > 0 and t_cur > 0:
                ratio = last_end / t_cur
                for t in tokens:
                    if not t.get("isBreak"):
                        t["start"] = t["exactStart"] = round(t["start"] * ratio, 3)
                        t["end"] = t["exactEnd"] = round(t["end"] * ratio, 3)

            rel_audio = f"./assets/audio/{sid}_{lang_key}.mp3"
            doc["tracks"][lang_key] = {"lang": lang_code, "audioUrl": rel_audio, "exactAudioUrl": rel_audio, "tokens": tokens}
        json.dump(doc, open(s_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"✅ {sid} 已採用人工精準詞組切分重建完成！", flush=True)

if __name__ == "__main__": asyncio.run(main())
