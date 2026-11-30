import asyncio, json, os, re, edge_tts

# 只導入 generate_multilang.py 中的核心函式與轉換器（不觸發頂層 asyncio.run）
src = open("generate_multilang.py", encoding="utf-8").read().split("async def main():")[0]
ns = {}
exec(src, ns)

async def run():
    raw_list = json.load(open("raw_stories/bilingual/stories.json", encoding="utf-8"))
    index_path = "public/reading/stories/index.json"
    index = json.load(open(index_path, encoding="utf-8")) if os.path.exists(index_path) else []
    index_map = {x["id"]: x for x in index}

    for item in raw_list:
        sid = item["id"]
        json_out = f"public/reading/stories/{sid}.json"
        exact_ok = all(os.path.exists(f"public/reading/assets/audio/{sid}_{k}_exact.mp3") for k in ["hk", "tw", "cn", "en"])
        if sid not in ("story_031", "story_032", "story_033", "story_034", "story_035") and os.path.exists(json_out) and exact_ok:
            continue

        print(f"🌍 正在用原生 build_track 生成四語流暢音軌 + 逐詞精準音軌: {item['title_zh'].replace('|', '')} ...", flush=True)
        zh_paras = [p.strip() for p in item["zh"].split("\n") if p.strip()]
        en_paras = [p.strip() for p in item["en"].split("\n") if p.strip()]
        tracks = {}
        for lk in ["hk", "tw", "cn"]:
            tracks[lk] = await ns["build_track"](sid, lk, [item["title_zh"]] + zh_paras, "public/reading/assets/words")
        tracks["en"] = await ns["build_track"](sid, "en", [item["title_en"]] + en_paras, "public/reading/assets/words")

        detail = {
            "id": sid,
            "titles": {
                "hk": ns["cc_hk"].convert(item["title_zh"].replace("|", "")),
                "tw": ns["cc_tw"].convert(item["title_zh"].replace("|", "")),
                "cn": ns["cc_cn"].convert(item["title_zh"].replace("|", "")),
                "en": item["title_en"].replace("|", "")
            },
            "tracks": tracks
        }
        json.dump(detail, open(json_out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        entry = {"id": sid, "level": item.get("level", 1), "titles": detail["titles"], "cover": f"/reading/assets/covers/{sid}.png?v=2"}
        if sid in index_map:
            index_map[sid].update(entry)
        else:
            index.append(entry)
            index_map[sid] = entry

    json.dump(index, open(index_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("🎉 5 篇商業故事已完全使用原生 generate_multilang.py 邏輯生成完畢（含流暢模式 + 逐詞精準模式）！")

if __name__ == "__main__":
    asyncio.run(run())
