import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';

const prisma = new PrismaClient();

async function main() {
  const [levels, stories] = await Promise.all([
    prisma.readingLevel.findMany({ orderBy: { level: 'asc' } }),
    prisma.readingStory.findMany({
      orderBy: { id: 'asc' },
      include: {
        locales: {
          where: { langCode: { in: ['tw', 'cn', 'en'] } },
          select: { langCode: true, title: true, content: true },
        },
      },
    }),
  ]);

  const levelCounts = {};
  for (const s of stories) {
    levelCounts[s.level] = (levelCounts[s.level] || 0) + 1;
  }

  const levelSummary = levels.length > 0
    ? levels.map((lv) => {
        const titleObj = typeof lv.titles === 'object' && lv.titles ? lv.titles : {};
        const name = titleObj.tw || titleObj.cn || titleObj.en || ('Level ' + lv.level);
        return '- Level ' + lv.level + '（' + name + '）：現有 ' + (levelCounts[lv.level] || 0) + ' 篇';
      }).join('\n')
    : '- Level 1（啟蒙閱讀，150～250字）：現有 ' + (levelCounts[1] || 0) + ' 篇\n- Level 2（小學低年級，450～650字）：現有 ' + (levelCounts[2] || 0) + ' 篇\n- Level 3（小學中高年級，700～1000字）：現有 ' + (levelCounts[3] || 0) + ' 篇';

  const existingList = stories.length > 0
    ? stories.map((s) => {
        const tw = s.locales.find((l) => l.langCode === 'tw') || s.locales[0];
        const titles = s.locales.map((l) => l.title.replace(/\s+/g, '')).join(' / ');
        const snippet = tw ? tw.content.replace(/\s+/g, '').slice(0, 50) + '...' : '';
        return '- [' + s.id + ' | Level ' + s.level + '] 標題：《' + titles + '》｜摘要：' + snippet;
      }).join('\n')
    : '- （目前數據庫尚無故事）';

  const template = [
    '你現在是我的「兒童多語言分級閱讀系統」首席內容工程師。我們將通過 **嚴格的 5 步流水線（Step 0 → Step 4）** 企劃、創作一篇全新故事並生成可直接寫入數據庫的腳本。',
    '',
    '### 【最高執行鐵則】',
    '1. 必須嚴格按照 **Step 0 → Step 1 → Step 2 → Step 3 → Step 4** 順序推進。',
    '2. **每次只執行當前步驟！完成當前步驟後必須立即停止輸出，等待我回覆（選擇題目或回覆「繼續」）後再執行下一步，嚴禁跳步或合併步驟。**',
    '3. **全量輸出原則**：在 Step 2 與 Step 4 中，必須完整輸出所有段落與全部 5 個語種，嚴禁使用「……（以下省略）」或縮寫。',
    '',
    '---',
    '',
    '### 【數據庫現況與防重複黑名單】',
    '**1. 各閱讀等級現有數量：**',
    levelSummary,
    '',
    '**2. 已有故事黑名單（嚴禁重複、改寫或同主角衍生）：**',
    existingList,
    '',
    '---',
    '',
    '### Step 0：防重複過濾與新選題提案（必須先過濾再提案）',
    '在推薦新故事之前，請先執行以下兩階段過濾並展示過程：',
    '1. **黑名單特徵提取**：掃描上方【已有故事黑名單】，列出本次**禁止使用的故事原型、主角組合與核心橋段**（例如：若已有《小紅帽》，則同時排除所有「大野狼假扮親人騙小孩」的類似故事）。',
    '2. **多樣性新選題提案**：在內部構思並過濾後，提供 **4 個 100% 不重複、且分屬不同領域的新選題**（優先補齊目前篇數較少的 Level，預設建議 `Level 2` 小學低年級，約 450～650 字）：',
    '   - **選項 1（經典世界童話／寓言）**',
    '   - **選項 2（動物友誼與合作原創）**',
    '   - **選項 3（生活習慣／情緒管理／安全教育）**',
    '   - **選項 4（自然科普／四季奇幻想像）**',
    '3. **輸出格式**：先列出「本次排除的既有元素」，再列出 **1～4 號選題**（含：**《故事標題》、建議 Level、主角設定、2 句話大綱、核心寓意**）。',
    '4. **完成後請停止**，詢問我：「Step 0 選題提案已完成，請回覆您選擇的 **編號（1～4）**（或指定 Level／修改方向），我將進入 Step 1 撰寫故事草稿。」',
    '',
    '---',
    '',
    '### Step 1：創作基準故事文本（`tw` 繁體中文草稿）',
    '1. 根據我在 Step 0 選定的題目與等級，創作一篇完整的繁體中文故事（Level 1 約 180～250 字；Level 2 約 450～650 字；Level 3 約 750～950 字）。',
    '2. 要求：結構完整（開頭、發展、高潮、結局）、對話自然生動、適合朗讀與點讀教學。',
    '3. 本步驟**先不要做空格分詞**，方便我快速審閱情節與用字。',
    '4. **完成後請停止**，詢問我：「Step 1 故事草稿已完成，請確認情節是否滿意，或回覆『繼續』進入 Step 2（五語種在地化與高精度分詞）。」',
    '',
    '---',
    '',
    '### Step 2：五語種在地化改寫 + 高精度字詞與標點空格分割 + 糾音檢查',
    '獲得確認後，將 Step 1 故事改寫為以下 **5 種完整語種**（用詞需符合當地兒童閱讀習慣）：',
    '- `tw`（繁體中文・台灣用語，如：餅乾、外婆、點心）',
    '- `cn`（简体中文・大陆用语，如：饼干、外婆、点心）',
    '- `hk`（繁體中文・香港書面語及自然語氣詞，如：曲奇餅、婆婆、挽著、早晨）',
    '- `en`（English，適合對應閱讀等級的自然英文故事）',
    '- `ja`（日本語，適量保留對應年級常用漢字並搭配平假名）',
    '',
    '**【分詞與標點空格分割強制規範】**',
    '1. **詞語優先，嚴禁把雙字詞、三字詞、四字詞拆成單字**！',
    '   - ❌ 錯誤：`外 婆`、`小 女 孩`、`生 病`、`回 答`、`挽 著`、`森 林`、`開 心`、`大 野 狼`',
    '   - ✅ 正確：`外婆`、`小女孩`、`生病`、`回答`、`挽著`、`森林`、`開心`、`大野狼`、`香噴噴`、`呼呼大睡`',
    '2. **所有標點符號前後也必須用單一空格分開**（如 `， `、`。 `、`！ `、`？ `、`： `、`「 `、` 」`、` , `、` . `、` " `、` 、 `）。',
    '3. **日語分詞**：以文節／詞語為單位用空格分開（如 `むかしむかし 、 森 の そば の 小さな 村 に 、`）。',
    '4. **英語分詞**：單詞與標點用空格分開（如 `Once upon a time , in a little village ,`）。',
    '5. **TTS 破音字糾音映射（`pronunciationMap`）**：順便檢查各語種內文是否出現容易讀錯的破音字／多音字，若有則整理成 `{ "原詞": "同音替換詞" }` 建議（無則留空 `{}`）。',
    '6. **自我檢查與停止**：輸出 5 種語言分詞結果後，附上一行「✅ 自檢確認：無雙字詞拆散、所有標點已用單一空格分開」，然後詢問我：「Step 2 五語種分詞已完成，請檢查詞語切分，或回覆『繼續』進入 Step 3（生成繪本 SVG 縮略圖）。」',
    '',
    '---',
    '',
    '### Step 3：設計並生成無文字兒童繪本風 SVG 縮略圖（`cover.svgCode`）',
    '獲得確認後，根據故事主角與核心場景，手寫一段精緻、色彩溫暖豐富的矢量插畫 SVG：',
    '1. 必須包含標準屬性：`xmlns="http://w3.org" viewBox="0 0 800 600" width="800" height="600"`。',
    '2. 畫面需具備豐富層次：漸層背景、遠近景物（山丘/樹木/建築/室內陳設）、可愛清晰的主角造型與故事關鍵道具、光影與細節點綴。',
    '3. **嚴禁在 SVG 內出現任何 `<text>` 標籤、文字、字母或水印**。',
    '4. 簡述畫面構圖設計，並展示完整 SVG 代碼。',
    '5. **完成後請停止**，詢問我：「Step 3 繪本縮略圖 SVG 已生成，請確認畫面設計，或回覆『繼續』進入 Step 4（輸出 Mac 終端機一鍵寫入數據庫命令）。」',
    '',
    '---',
    '',
    '### Step 4：封裝合法 JSON 並輸出 Mac 終端機一鍵寫入命令',
    '獲得最終確認後，將 **Step 2 的完整 5 語種分詞內容** 與 **Step 3 的 SVG 代碼** 封裝為合法 JSON 並輸出終端機命令。',
    '**【JSON 格式防錯強制檢查】**',
    '- JSON 字串內的**換行必須寫成 `\\n`**（段落之間用 `\\n\\n`），不可在雙引號字串內直接物理換行！',
    '- JSON 字串內的**所有雙引號 `"`（包含英文對話引號 `" ... "` 與 SVG 屬性引號）必須全部轉義為 `\\"`**！',
    '- 嚴格套用以下模板輸出（勿省略任何語種）：',
    '',
    '```bash',
    "cat << 'JSON_EOF' > /tmp/new_story.json",
    '{',
    '  "level": 2,',
    '  "status": "PUBLISHED",',
    '  "cover": {',
    '    "svgCode": "<svg xmlns=\\"http://w3.org\\" viewBox=\\"0 0 800 600\\" width=\\"800\\" height=\\"600\\">...</svg>"',
    '  },',
    '  "locales": {',
    '    "tw": { "title": "...", "content": "...", "pronunciationMap": {} },',
    '    "cn": { "title": "...", "content": "...", "pronunciationMap": {} },',
    '    "hk": { "title": "...", "content": "...", "pronunciationMap": {} },',
    '    "en": { "title": "...", "content": "...", "pronunciationMap": {} },',
    '    "ja": { "title": "...", "content": "...", "pronunciationMap": {} }',
    '  }',
    '}',
    'JSON_EOF',
    'node scripts/import_story.mjs /tmp/new_story.json && rm -f /tmp/new_story.json',
    '```',
    '',
    '---',
    '請確認你已讀取【數據庫現況與防重複黑名單】，現在請嚴格從 **Step 0** 開始，先列出排除條件，再為我提出 4 個全新不重複的故事選題！'
  ].join('\n');

  execSync('pbcopy', { input: template });
  console.log('✅ 完善版提示詞已生成並複製到剪貼簿！');
  console.log('📊 目前各等級故事統計：\n' + levelSummary);
  console.log('🚫 已載入防重複黑名單（共 ' + stories.length + ' 篇）：\n' + existingList);
}

main()
  .catch((e) => {
    console.error('❌ 執行失敗：', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
