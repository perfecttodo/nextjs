# 兒童有聲故事書 — 外掛系統與闖關步驟鏈開發規範

本系統採用**微內核 + 動態按需載入外掛（Lazy-Loaded Plugins）**架構。主程式（`app.js` 與 `listen_story.js`）僅負責基礎閱讀渲染與音頻播放，所有進階學習功能（跟讀、測驗、筆順寫字、闖關鎖定等）皆透過 `PluginManager` 動態掛載。

---

## 1. 外掛生命週期 (`PluginManager`)

所有外掛統一存放於 `public/reading/plugins/<plugin_id>.js`，並在主程式註冊元數據後透過 `PluginManager.define()` 定義實例：

```javascript
PluginManager.define('my_custom_plugin', (() => {
  'use strict';

  return {
    mount(ctx) { /* 外掛被啟用或頁面初始化掛載時執行 */ },
    unmount(ctx) { /* 外掛被用戶在高級設定中停用時執行，務必清理 DOM 與定時器 */ },
    onStoryOpen(payload, ctx) { /* 用戶打開某篇故事時觸發 */ },
    onStoryComplete(payload, ctx) { /* 聽故事或自己讀完整結束時觸發 */ },
    onLangChange(payload, ctx) { /* 用戶切換語音（粵/普/台/英）或繁簡字體時觸發 */ },
    onSettingsRender(payload, ctx) { /* 高級設定面板渲染完成時觸發（可注入子設定 UI） */ }
  };
})());
```

### 常用查詢與控制 API
* `PluginManager.isEnabled(id)`：檢查指定外掛目前是否處於啟用狀態（回傳 `boolean`）。
* `PluginManager.enable(id)` / `PluginManager.disable(id)`：程式化啟用或停用外掛，並自動派發 `reading:steps-changed` 事件通知步驟鏈重新計算。

---

## 2. 故事闖關步驟鏈 (`StoryStepRegistry`)

由 `plugins/story_progression.js` 提供，負責管理閱讀頁底部操作按鈕的**順序解鎖邏輯**（例如：`🎧 聽故事` → `🎤 自己讀` → `📝 測驗`）。

### 註冊與註銷步驟
* **註冊步驟**（建議在 `mount` 中呼叫）：
  ```javascript
  window.StoryStepRegistry?.registerStep({
    id: 'quiz',
    pluginId: 'quiz_exam',
    order: 30,
    btnId: 'btn-story-quiz',
    labels: { hk: '測驗', cn: '测验', en: 'Quiz' },
    icons: { active: '📝', locked: '🔒' }
  });
  ```
* **註銷步驟**（在 `unmount` 中呼叫）：
  ```javascript
  window.StoryStepRegistry?.unregisterStep('quiz');
  ```

### 通知步驟完成（觸發下一個按鈕解鎖）
```javascript
window.dispatchEvent(new CustomEvent('reading:step-completed', {
  detail: { stepId: 'read' }
}));
```

> **動態降級規則**：`StoryStepRegistry.getActiveSteps()` 會自動過濾掉 `PluginManager.isEnabled(pluginId) === false` 的步驟。當用戶停用「自己讀（`read_along`）」時，步驟鏈會自動縮減為 `聽故事 → 測驗`，聽完故事後直接解鎖測驗。

---

## 3. 測驗中心子任務接口 (`QuizTaskRegistry`)

由 `plugins/quiz_exam.js` 提供，允許任意測驗題型作為獨立子外掛接入統一的底部測驗面板：

```javascript
window.QuizTaskRegistry?.registerTask({
  id: 'quiz_fill_blank',
  pluginId: 'quiz_fill_blank',
  order: 10,
  icon: '🔤',
  labels: { hk: '詞彙填空', cn: '词汇填空', en: 'Fill-in Blank' },
  isAvailable: () => true,
  start({ mountEl, onComplete, onCancel }) {
    // 渲染測驗介面；完成後呼叫 onComplete()
  },
  stop() { /* 切換頁籤或關閉面板時清理狀態 */ },
  isInProgress() { return false; }
});
```

---

## 4. 多家庭成員隔離規範 (`FamilyManager`)

所有外掛在 `localStorage` 儲存學習進度或次數配額時，必須結合當前成員 ID 與語音 ID 作為複合鍵：
```javascript
const memberId = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
  ? FamilyManager.getActiveMember().id
  : 'kid_default';
const voiceId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined')
  ? VOICE_PREFS.at(voiceIdx)?.id || 'hk'
  : 'hk';
const storageKey = `${memberId}__${voiceId}`;
```
