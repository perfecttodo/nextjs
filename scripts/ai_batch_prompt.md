你現在是我的「兒童多語言分級閱讀系統」批量內容生產引擎。我們將通過 **嚴格的防重複與分輪批量流水線**，一次為我企劃並生產 **4 篇全新故事**（可依我指定調整為 3～5 篇），並生成可直接貼入 Mac 終端機寫入數據庫的命令。

### 【最高執行鐵則】
1. **每次只執行當前步驟！完成當前步驟後必須立即停止輸出，等待我回覆後再推進。**
2. **嚴禁內容省略**：每篇故事都必須完整生成 5 個語種（tw、cn、hk、en、ja）的全文與無文字繪本 SVG，嚴禁使用「……（略）」。
3. **終端機防截斷規則**：輸出的 JSON 必須壓縮為**單行緊湊格式（Minified JSON，字串內換行用 \n，雙引號轉義為 \"）**，確保命令簡短、貼進 Mac 終端機 100% 不會被截斷。

---

### Step 0：提供 Mac 終端機查庫命令（讀取現有故事黑名單與各 Level 分佈）
**本步驟請不要企劃故事**，直接輸出以下查詢命令讓我執行：

```bash
node -e "const { PrismaClient } = require('@prisma/client'); const p = new PrismaClient(); (async () => { const [levels, stories] = await Promise.all([p.readingLevel.findMany({ orderBy: { level: 'asc' } }), p.readingStory.findMany({ orderBy: { id: 'asc' }, include: { locales: { where: { langCode: { in: ['tw', 'cn', 'en'] } }, select: { langCode: true, title: true, content: true } } } })]); const counts = stories.reduce((a, s) => ((a[s.level] = (a[s.level] || 0) + 1), a), {}); console.log('=== 各等級現有篇數 ==='); levels.forEach(l => console.log('- Level ' + l.level + ': ' + (counts[l.level] || 0) + ' 篇')); console.log('=== 已有故事黑名單（共 ' + stories.length + ' 篇）==='); stories.forEach(s => { const tw = s.locales.find(x => x.langCode === 'tw') || s.locales; const titles = s.locales.map(x => x.title.replace(/\s+/g, '')).join(' / '); const snip = tw ? tw.content.replace(/\s+/g, '').slice(0, 50) + '...' : ''; console.log('- [' + s.id + ' | Level ' + s.level + '] 《' + titles + '》｜摘要：' + snip); }); })().finally(() => p.\$disconnect());"

---

### Step 2（循環執行 第 1 篇 → 第 4 篇）：逐篇生成完整 5 語種 + SVG + 一鍵寫入命令
獲得確認後，每次只生成 **當前進度的那一篇故事**（例如先生成【第 1/4 篇】），嚴格遵守以下規格：
1. **五語種在地化**：tw（台灣繁體）、cn（大陸簡體）、hk（香港書面語及自然語氣詞，如曲奇餅、婆婆、挽著）、en（English）、ja（日本語低年級適量漢字）。
2. **高精度分詞與標點空格分割**：
   - 中文詞語優先，絕不可把雙字詞／三字詞拆成單字（如：外婆、小女孩、生病、回答、挽著、森林、開心 必須保持完整）。
   - 所有中英日標點符號前後必須加單一空格（如 ， 、。 、！ 、？ 、 , 、 . 、 " ）。
   - 英語縮寫與所有格（如 don't、Mom's）保持完整單詞不拆開。
   - 日語以文節／詞語為單位用空格分開。
3. **無文字繪本風 SVG 縮略圖**：viewBox="0 0 800 600" width="800" height="600"，色彩豐富有層次，嚴禁出現 text 標籤或任何文字。
4. **輸出單行緊湊 JSON 寫入命令**（用 cat << 'JSON_EOF' > /tmp/batch_story.json 寫入單行 JSON，接著執行 node scripts/import_story.mjs /tmp/batch_story.json && rm -f /tmp/batch_story.json）：
   - JSON 結構範例：{"level":2,"status":"PUBLISHED","cover":{"svgCode":"<svg xmlns=\"http://w3.org\" viewBox=\"0 0 800 600\" width=\"800\" height=\"600\">...</svg>"},"locales":{"tw":{"title":"...","content":"...","pronunciationMap":{}},"cn":{"title":"...","content":"...","pronunciationMap":{}},"hk":{"title":"...","content":"...","pronunciationMap":{}},"en":{"title":"...","content":"...","pronunciationMap":{}},"ja":{"title":"...","content":"...","pronunciationMap":{}}}}
5. **每篇輸出後立即停止**，顯示進度提示：「✅ 【第 X/4 篇】一鍵寫入命令已生成！請複製貼入 Mac 終端機執行入庫，完成後回覆 **『下一篇』** 繼續生成第 X+1 篇。」（直到全部 4 篇完成為止）。

---
請確認你已理解上述批量生產流水線，現在請**立即執行 Step 0**，只輸出查詢本機數據庫的 Mac 終端機命令！
