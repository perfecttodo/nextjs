# 新故事製作與數據校驗工具指南

本指南說明如何按照 `v2.0` 數據規範製作新故事，並提供一鍵轉換與完整性校驗的 Python 工具腳本。

---

## 1. 新故事上架標準流程

1. **準備音頻與封面素材**：
   * 整篇故事音頻放入 `public/reading/assets/audio/`（命名如 `story_015_hk.mp3`、`story_015_hk_exact.mp3`）。
   * 單詞點讀音頻放入 `public/reading/assets/words/`（以 Hash 命名，如 `bf9263cdd200.mp3`）。
   * 故事封面圖放入 `public/reading/assets/covers/`（建議尺寸 `512x512`，命名如 `story_015.png`）。
2. **產生故事數據檔**：
   * 在 `public/reading/assets/stories/` 下建立主檔 `story_015.json` 及各語言軌道檔 `story_015_<lang>.json`。
3. **更新書架總索引**：
   * 將新故事的摘要物件（`id`、`level`、`title`、`title_tw`、`title_cn`、`title_en`、`cover`）加入 `public/reading/assets/stories/stories.json`。

---

## 2. 標準合併格式轉 `v2.0` 緊湊拆分格式腳本

```python
import os, json, re

def convert_story_to_v2(full_story_dict, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    sid = full_story_dict["id"]
    tracks = full_story_dict.get("tracks", {})

    langs = []
    for lang_key, tr in tracks.items():
        langs.append(lang_key)
        compact_tokens = []
        for tk in tr.get("tokens", []):
            if tk.get("isBreak"):
                compact_tokens.append()
                continue
            txt = tk.get("text", "")
            st = round(float(tk.get("start", 0)), 3)
            ed = round(float(tk.get("end", 0)), 3)
            est = round(float(tk.get("exactStart", st)), 3)
            eed = round(float(tk.get("exactEnd", ed)), 3)

            wa = tk.get("wordAudio", "")
            m = re.search(r"([a-f0-9]{8,32})\.mp3$", wa)
            wa_id = m.group(1) if m else wa
            is_punct = 1 if tk.get("isPunct") else 0

            diffs = {}
            for s_k, f_k in [("hk", "text_hk"), ("tw", "text_tw"), ("cn", "text_cn")]:
                v = tk.get(f_k)
                if v is not None and v != txt:
                    diffs[s_k] = v

            row = [txt, st, ed, est, eed, wa_id, is_punct]
            if diffs:
                row.append(diffs)
            compact_tokens.append(row)

        track_out = {
            "_v": 2,
            "lang": tr.get("lang", ""),
            "audioUrl": os.path.basename(tr.get("audioUrl", "")),
            "exactAudioUrl": os.path.basename(tr.get("exactAudioUrl", "")),
            "tokens": compact_tokens
        }
        with open(os.path.join(out_dir, f"{sid}_{lang_key}.json"), "w", encoding="utf-8") as f:
            json.dump(track_out, f, ensure_ascii=False, separators=(",", ":"))

    meta_out = {k: v for k, v in full_story_dict.items() if k != "tracks"}
    if isinstance(meta_out.get("cover"), str):
        meta_out["cover"] = os.path.basename(meta_out["cover"])
    if meta_out.get("title_hk") == meta_out.get("title"):
        meta_out.pop("title_hk", None)
    if langs and langs != ["hk", "tw", "cn", "en"]:
        meta_out["langs"] = langs

    with open(os.path.join(out_dir, f"{sid}.json"), "w", encoding="utf-8") as f:
        json.dump(meta_out, f, ensure_ascii=False, separators=(",", ":"))
```

---

## 3. 一鍵數據與資源完整性檢查命令

```python
import os, json, re

base = "public/reading"
stories_dir = os.path.join(base, "assets/stories")
audio_dir = os.path.join(base, "assets/audio")
covers_dir = os.path.join(base, "assets/covers")

errors = []
count = 0
for fn in sorted(os.listdir(stories_dir)):
    if not re.match(r"^story_\d+\.json\$", fn):
        continue
    count += 1
    with open(os.path.join(stories_dir, fn), "r", encoding="utf-8") as f:
        meta = json.load(f)
    sid = meta.get("id", fn[:-5])
    cov = os.path.basename(meta.get("cover", ""))
    if cov and not os.path.exists(os.path.join(covers_dir, cov)):
        errors.append(f"[{sid}] 缺少封面圖: {cov}")
    for lg in meta.get("langs", ["hk", "tw", "cn", "en"]):
        tr_path = os.path.join(stories_dir, f"{sid}_{lg}.json")
        if not os.path.exists(tr_path):
            errors.append(f"[{sid}] 缺少語言軌道檔: {sid}_{lg}.json")
            continue
        with open(tr_path, "r", encoding="utf-8") as tf:
            tr = json.load(tf)
        for k in ("audioUrl", "exactAudioUrl"):
            af = os.path.basename(tr.get(k, ""))
            if af and not os.path.exists(os.path.join(audio_dir, af)):
                errors.append(f"[{sid}_{lg}] 缺少音頻檔 ({k}): {af}")

print(f"共檢查 {count} 篇故事，異常數: {len(errors)}")
for e in errors:
    print(" -", e)
```
