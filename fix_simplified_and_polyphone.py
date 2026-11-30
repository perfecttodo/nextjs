import glob, json, os
from opencc import OpenCC

cc = OpenCC('t2s')  # 繁體轉簡體（自動將 著->着、裡->里、麵->面 等徹底轉換）
STORIES_DIR = os.path.abspath("public/reading/stories")

# 1. 修正 index.json 的簡體標題
idx_path = os.path.join(STORIES_DIR, "index.json")
idx_data = json.load(open(idx_path, encoding="utf-8"))
for item in idx_data:
    if "cn" in item.get("titles", {}):
        item["titles"]["cn"] = cc.convert(item["titles"]["cn"])
json.dump(idx_data, open(idx_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)

# 2. 修正所有 story_xxx.json 的簡體標題與簡體 track tokens
fixed_files = 0
for fp in sorted(glob.glob(os.path.join(STORIES_DIR, "story_*.json"))):
    doc = json.load(open(fp, encoding="utf-8"))
    changed = False
    if "cn" in doc.get("titles", {}):
        new_t = cc.convert(doc["titles"]["cn"])
        if new_t != doc["titles"]["cn"]:
            doc["titles"]["cn"] = new_t
            changed = True
    cn_track = doc.get("tracks", {}).get("cn")
    if cn_track and "tokens" in cn_track:
        for tk in cn_track["tokens"]:
            if not tk.get("isBreak") and tk.get("text"):
                conv = cc.convert(tk["text"])
                if conv != tk["text"]:
                    tk["text"] = conv
                    changed = True
    if changed:
        json.dump(doc, open(fp, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        fixed_files += 1

print(f"✅ 已透過 OpenCC 徹底淨化所有簡體字形（共修正 {fixed_files} 個故事檔，如「帶著」已轉為「带着」）！")
