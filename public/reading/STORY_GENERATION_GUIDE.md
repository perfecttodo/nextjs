# 📚 快樂小讀者 · 新增 Level 故事標準生成指引

本規範用於確保所有新增等級（Level 5、Level 6 等）在 **JSON 結構、分詞規則、四語音頻合成、封面規格與前端接入** 上與現有系統（Level 1–4）保持 **100% 完全一致**。

---

## 一、核心技術規格（不可偏離的 5 項鐵律）

1. **編號遞增與主題去重**：
   - 生成前先掃描 `public/reading/stories/level_*.json`，新故事 ID 必須嚴格接續最大編號（例如 `story_046` 起），且故事主題、角色情節不得與既有篇目重複。
2. **原生分詞與繁簡轉換管線（`generate_multilang.py`）**：
   - **禁止手寫假時間軸或自造分詞結構**，必須直接復用專案根目錄下的 `generate_multilang.py` 內的 `build_track()`、`tokenize_zh()`、`cc_hk`、`cc_tw`、`cc_cn`。
   - **標題與分段結構**：傳入 `build_track` 的段落陣列必須為 `[title, para1, para2, ...]`。系統會自動把標題放在最前面，並用 `{"isBreak": true}` 分隔標題（`<h2>`）與各正文段落（`<p class="story-para">`）。
   - **Token 欄位標準**：每個實體詞 token 必須包含 `text`、`text_hk`、`text_tw`、`text_cn`、`isPunct`、`wordAudio`（`./assets/words/<md5>.mp3`）、`start`、`end`、`exactStart`、`exactEnd`。
3. **四語音 Edge-TTS + FFmpeg 雙音軌生成**：
   - 必須生成四條音軌：`hk`（`zh-HK-HiuGaaiNeural`）、`tw`（`zh-TW-HsiaoChenNeural`）、`cn`（`zh-CN-XiaoxiaoNeural`）、`en`（`en-US-AnaNeural`）。
   - 每條音軌同時生成流暢整篇音頻（`public/reading/assets/audio/{sid}_{lang}.mp3`）、精讀拼接音頻（`{sid}_{lang}_exact.mp3`）及單詞發音檔（`public/reading/assets/words/{hash}.mp3`）。
4. **統一 PNG 封面圖規格**：
   - 使用 Python `PIL` 生成 `512x512` 圓角卡片風格 `.png` 封面，保存至 `public/reading/assets/covers/{sid}.png`。
5. **索引與前端等級接入**：
   - 單篇詳情寫入 `public/reading/stories/{sid}.json`，等級目錄寫入 `public/reading/stories/level_{N}.json`，並同步備份原始雙語文本至 `raw_stories/bilingual/stories.json`。
   - 若為全新等級（如 `N = 5`），需在 `public/reading/index.html` 的 `#level-tabs` 增加 `<button class="level-tab" data-lvl="5">...</button>`，並在 `public/reading/app.js` 更新等級陣列與標籤映射（`story_progression.js` 已支援自動偵測新等級，無需修改）。

---

## 二、以後新增 Level 故事的標準 AI 提示詞（直接複製修改【】內容即可）

```text
請為「快樂小讀者」App 添加 【Level 5】 故事，主題類別為：【🔬 科學探索】（共 【6】 篇）。

請嚴格遵守以下技術規範，確保格式、結構、Token 切分與音頻生成方式與現有 Level 1–4 100% 一致：
1. 先檢查 public/reading/stories/level_*.json 取得目前最大故事編號與所有已有標題，新故事 ID 依序遞增（如 story_046 起），且主題與情節完全不與舊故事重複。
2. 故事文本需提供繁體中文（title_zh、zh，段落以 \n 分隔，每篇 4~5 段，適合兒童點讀）與對應自然英文（title_en、en，段落數與中文對應）。
3. 必須直接載入並調用專案內 generate_multilang.py 的 build_track()、cc_hk、cc_tw、cc_cn 函數生成四語（hk / tw / cn / en）完整 JSON（含標題首行 + {"isBreak": true} 分段、流暢版與精讀版 .mp3、以及 assets/words/*.mp3 單詞音頻），並同步寫入 raw_stories/bilingual/stories.json。
4. 使用 Python PIL 生成與 story_001.png 同尺寸（512x512）的精美主題 PNG 封面圖（public/reading/assets/covers/{sid}.png），並生成/更新 public/reading/stories/level_5.json。
5. 若 Level 5 尚未接入前端，請同步更新 public/reading/index.html（#level-tabs 按鈕）與 public/reading/app.js（等級陣列、getLevelTagText、updateLevelTabsUI、快速目錄 switcher 標籤），並刷新 index.html 的 ?v= 時間戳強制清除瀏覽器緩存。
```

---

## 三、單篇故事 JSON 輸出結構對照表

```json
{
  "id": "story_046",
  "titles": {
    "hk": "港澳繁體標題",
    "tw": "台灣正體標題",
    "cn": "简体中文标题",
    "en": "English Title"
  },
  "tracks": {
    "hk": {
      "lang": "zh-HK",
      "audioUrl": "./assets/audio/story_046_hk.mp3",
      "exactAudioUrl": "./assets/audio/story_046_hk_exact.mp3",
      "tokens": [
        { "text": "標題詞", "text_hk": "標題詞", "text_tw": "標題詞", "text_cn": "标题词", "isPunct": false, "wordAudio": "./assets/words/xxxxxxxxxxxx.mp3", "start": 0.15, "end": 0.72, "exactStart": 0.1, "exactEnd": 0.68 },
        { "isBreak": true },
        { "text": "正文詞", "text_hk": "正文詞", "text_tw": "正文詞", "text_cn": "正文词", "isPunct": false, "wordAudio": "./assets/words/yyyyyyyyyyyy.mp3", "start": 0.92, "end": 1.48, "exactStart": 1.18, "exactEnd": 1.75 }
      ]
    }
  }
}
```
