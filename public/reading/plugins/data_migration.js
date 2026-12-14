PluginManager.define('data_migration', (() => {
  'use strict';

  const SUB_ID = 'data-migration-subopt';
  const FILE_INPUT_ID = 'data-migration-file-input';

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  const t = (hk, cn, en) => {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function base64ToBlob(dataUrl) {
    const res = await fetch(dataUrl);
    return await res.blob();
  }

  function collectLocalStorageData() {
    const skipKeys = new Set(['reading_adv_settings_open', 'reading_reward_hub_collapsed_v1']);
    const rawMap = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('reading_') && !skipKeys.has(k)) {
        rawMap[k] = localStorage.getItem(k);
      }
    }

    const memberIds = new Set();
    try {
      const mList = JSON.parse(rawMap.reading_family_members_v1 || '[]');
      if (Array.isArray(mList)) mList.forEach(m => { if (m && m.id) memberIds.add(m.id); });
    } catch {}

    const storyIds = new Set(Array.isArray(window.allStories) ? window.allStories.map(s => s && s.id).filter(Boolean) : []);

    const cleanData = {};
    for (const [k, v] of Object.entries(rawMap)) {
      if (v === null || v === undefined) continue;
      let parsed = v;
      if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
        try { parsed = JSON.parse(v); } catch { parsed = v; }
      }
      if (k === 'reading_quiz_records_v1' && Array.isArray(parsed)) {
        parsed = parsed.map(rec => {
          if (!rec || typeof rec !== 'object') return rec;
          const copy = Object.assign({}, rec);
          // 1. 清理重複頭像（如 "👦 👦 王文" -> "👦 王文"）；若成員在名單內或名為預設結構則省略 learnerName
          if (typeof copy.learnerName === 'string') {
            copy.learnerName = copy.learnerName.replace(/^(\S+)\s+\1\s+/, '$1 ');
          }
          if (copy.learnerId && memberIds.has(copy.learnerId)) {
            delete copy.learnerName;
          }
          // 2. 若 storyId 存在於故事庫中，省略重複的 storyTitle（匯入時自動補回）
          if (copy.storyId && (storyIds.size === 0 || storyIds.has(copy.storyId))) {
            delete copy.storyTitle;
          }
          // 3. 若 id 已包含時間戳，省略重複的 createdAt
          if (typeof copy.id === 'string' && copy.id.startsWith('qz_') && Number(copy.id.slice(3)) === copy.createdAt) {
            delete copy.createdAt;
          }
          return copy;
        });
      }
      cleanData[k] = parsed;
    }
    return cleanData;
  }

  async function handleExport(includeAudio = false) {
    try {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('⏳ 正在打包數據，請稍候...', '⏳ 正在打包数据，请稍候...', '⏳ Exporting data...'));
      }
      const kv = collectLocalStorageData();
      let recordings = [];
      if (includeAudio && typeof ParentVoice !== 'undefined' && ParentVoice.getAllRecordings) {
        const allRecs = await ParentVoice.getAllRecordings();
        for (const r of allRecs) {
          if (r && r.blob) {
            const b64 = await blobToBase64(r.blob);
            const copy = Object.assign({}, r, { blobBase64: b64 });
            delete copy.blob;
            recordings.push(copy);
          }
        }
      }
      const payload = { app: 'kids-story-reader', version: 2, exportedAt: new Date().toISOString(), includeAudio, localStorage: kv, recordings };
      let jsonStr = JSON.stringify(payload, null, 2);
      jsonStr = jsonStr.replace(/"reading_quiz_records_v1":\s*\[([\s\S]*?)\n\s*\]/, (m, inner) => {
        try {
          const arr = JSON.parse('[' + inner + ']');
          if (!Array.isArray(arr) || arr.length === 0) return '"reading_quiz_records_v1": []';
          return '"reading_quiz_records_v1": [\n      ' + arr.map(item => JSON.stringify(item)).join(',\n      ') + '\n    ]';
        } catch { return m; }
      });
      // 將字串陣列（如 ["裡","單車","貼紙"]）格式化為單行緊湊陣列，大幅減少匯出檔案行數
      jsonStr = jsonStr.replace(/\[\n\s+("(?:[^"\\]|\\.)*"(?:,\n\s+"(?:[^"\\]|\\.)*")*)\n\s+\]/g, (m, inner) => {
        const items = inner.split(/,\n\s+/).map(s => s.trim());
        return '[' + items.join(', ') + ']';
      });
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `story_backup_${includeAudio ? 'full' : 'progress'}_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('success', true);
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t(`✅ 導出成功！（共 ${Object.keys(kv).length} 項設定進度${includeAudio ? `、${recordings.length} 筆錄音` : ''}）`, `✅ 导出成功！（共 ${Object.keys(kv).length} 项设置进度${includeAudio ? `、${recordings.length} 笔录音` : ''}）`, `✅ Exported ${Object.keys(kv).length} items!`));
      }
    } catch (err) {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast(t('⚠️ 導出失敗：' + (err.message || '未知錯誤'), '⚠️ 导出失败：' + (err.message || '未知错误'), '⚠️ Export failed'));
    }
  }
  async function restoreRecordingsToIndexedDB(recordings) {
    if (!Array.isArray(recordings) || recordings.length === 0) return 0;
    return new Promise((resolve) => {
      const req = indexedDB.open('KidsReadingParentDB_V2', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('recordings')) {
          const store = db.createObjectStore('recordings', { keyPath: 'id' });
          store.createIndex('storyLang', ['storyId', 'langId'], { unique: false });
        }
      };
      req.onsuccess = async (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('recordings')) { resolve(0); return; }
        let count = 0;
        for (const item of recordings) {
          if (!item || !item.blobBase64) continue;
          try {
            const blob = await base64ToBlob(item.blobBase64);
            const recObj = Object.assign({}, item, { blob });
            delete recObj.blobBase64;
            await new Promise((resPut) => {
              const tx = db.transaction('recordings', 'readwrite');
              tx.objectStore('recordings').put(recObj);
              tx.oncomplete = () => { count++; resPut(); };
              tx.onerror = () => resPut();
            });
          } catch (err) {}
        }
        resolve(count);
      };
      req.onerror = () => resolve(0);
    });
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.app !== 'kids-story-reader' || typeof data.localStorage !== 'object') {
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 無效的備份檔案格式！', '⚠️ 无效的备份文件格式！', '⚠️ Invalid backup file!'));
        return;
      }
      const kvKeys = Object.keys(data.localStorage);
      const recCount = Array.isArray(data.recordings) ? data.recordings.length : 0;
      const exportDate = data.exportedAt ? new Date(data.exportedAt).toLocaleString() : '未知時間';
      let confirmed = true;
      if (typeof CustomUI !== 'undefined' && CustomUI.showConfirm) {
        confirmed = await CustomUI.showConfirm({
          title: t('📥 確認導入備份數據？', '📥 确认导入备份数据？', '📥 Confirm Import?'),
          desc: t(`備份時間：${exportDate}\n包含 ${kvKeys.length} 項成員與闖關進度設定${recCount > 0 ? `，以及 ${recCount} 筆錄音` : ''}。\n導入後將覆蓋當前環境進度並自動刷新。`, `备份时间：${exportDate}\n包含 ${kvKeys.length} 项成员与闯关进度设置${recCount > 0 ? `，以及 ${recCount} 笔录音` : ''}。\n导入后将覆盖当前环境进度并自动刷新。`, `Backup from ${exportDate}: ${kvKeys.length} items. Overwrite and reload?`),
          okText: t('確認導入並刷新', '确认导入并刷新', 'Import & Reload')
        });
      }
      if (!confirmed) return;
      const existingReadingKeys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const ek = localStorage.key(i);
        if (ek && ek.startsWith('reading_')) existingReadingKeys.push(ek);
      }
      existingReadingKeys.forEach(ek => localStorage.removeItem(ek));
      const memberMap = new Map();
      try {
        const mRaw = data.localStorage.reading_family_members_v1;
        const mList = typeof mRaw === 'string' ? JSON.parse(mRaw) : mRaw;
        if (Array.isArray(mList)) {
          mList.forEach(m => {
            if (m && m.id) {
              const av = (m.avatar || '').trim();
              const nm = (m.name || '').trim();
              const full = (av && !nm.startsWith(av)) ? (av + ' ' + nm) : (nm || av);
              memberMap.set(m.id, full.trim());
            }
          });
        }
      } catch {}

      const storyTitleMap = new Map();
      if (Array.isArray(window.allStories)) {
        window.allStories.forEach(s => {
          if (s && s.id) {
            const title = (s.titles && (s.titles.hk || s.titles.tw || s.titles.cn || s.titles.en)) || s.title || s.id;
            storyTitleMap.set(s.id, title);
          }
        });
      }

      kvKeys.forEach(k => {
        let rawVal = data.localStorage[k];
        if (!k.startsWith('reading_') || rawVal === null || rawVal === undefined) return;
        if (k === 'reading_quiz_records_v1' && Array.isArray(rawVal)) {
          rawVal = rawVal.map(rec => {
            if (!rec || typeof rec !== 'object') return rec;
            const restored = Object.assign({}, rec);
            if (typeof restored.learnerName === 'string') {
              restored.learnerName = restored.learnerName.replace(/^(\S+)\s+\1\s+/, '$1 ');
            }
            if (restored.learnerId && !restored.learnerName && memberMap.has(restored.learnerId)) {
              restored.learnerName = memberMap.get(restored.learnerId);
            }
            if (restored.storyId && !restored.storyTitle) {
              restored.storyTitle = storyTitleMap.get(restored.storyId) || restored.storyId;
            }
            if (!restored.createdAt && typeof restored.id === 'string' && restored.id.startsWith('qz_')) {
              const ts = Number(restored.id.slice(3));
              if (Number.isFinite(ts) && ts > 0) restored.createdAt = ts;
            }
            return restored;
          });
        }
        localStorage.setItem(k, typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal));
      });
      if (recCount > 0) await restoreRecordingsToIndexedDB(data.recordings);
      if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('stage_clear', true);
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎉 數據導入成功！即將自動刷新頁面...', '🎉 数据导入成功！即将自动刷新页面...', '🎉 Imported! Reloading...'));
      setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 導入失敗：JSON 解析錯誤', '⚠️ 导入失败：JSON 解析错误', '⚠️ Invalid JSON'));
    }
  }

  function injectSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_ID)?.remove();
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('data_migration')) return;
    const row = body.querySelector("button[onclick*='data_migration']")?.closest('.setting-row');
    if (!row) return;
    const sub = document.createElement('div');
    sub.id = SUB_ID;
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:10px;border-radius:10px;background:#F0F9FF;border:1px solid #BAE6FD;display:flex;flex-direction:column;gap:8px;';
    sub.innerHTML =
      '<div style="font-size:11px;color:#0369A1;line-height:1.45;">💡 ' + t('可將成員檔案、各語言闖關解鎖進度與測驗成績導出為檔案，在另一台手機或網址一鍵導入遷移。', '可将成员档案、各语言闯关解锁进度与测验成绩导出为文件，在另一台手机或网址一键导入迁移。', 'Export profiles, progress & scores to migrate across devices.') + '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" id="dm-btn-export-lite" style="flex:1;min-width:120px;padding:7px 8px;border-radius:8px;border:1px solid #38BDF8;background:#FFFFFF;color:#0284C7;font-size:12px;font-weight:800;cursor:pointer;">⚡ ' + t('導出進度 (輕量)', '导出进度 (轻量)', 'Export Progress') + '</button><button type="button" id="dm-btn-export-full" style="flex:1;min-width:120px;padding:7px 8px;border-radius:8px;border:1px solid #0284C7;background:#0284C7;color:#FFFFFF;font-size:12px;font-weight:800;cursor:pointer;">📦 ' + t('完整導出 (含錄音)', '完整导出 (含录音)', 'Full Export (+Audio)') + '</button></div>' +
      '<div style="display:flex;gap:6px;padding-top:4px;border-top:1px dashed #BAE6FD;"><button type="button" id="dm-btn-import" style="flex:1;padding:7px 8px;border-radius:8px;border:1px solid #34D399;background:#ECFDF5;color:#059669;font-size:12px;font-weight:800;cursor:pointer;">📥 ' + t('選擇備份檔導入恢復', '选择备份文件导入恢复', 'Import Backup (.json)') + '</button><input type="file" id="' + FILE_INPUT_ID + '" accept=".json,application/json" style="display:none;" /></div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelector('#dm-btn-export-lite').onclick = () => handleExport(false);
    sub.querySelector('#dm-btn-export-full').onclick = () => handleExport(true);
    const fileInp = sub.querySelector('#' + FILE_INPUT_ID);
    sub.querySelector('#dm-btn-import').onclick = () => { fileInp.value = ''; fileInp.click(); };
    fileInp.onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) handleImportFile(f); };
  }

  return {
    mount: () => injectSubSettings(),
    unmount: () => document.getElementById(SUB_ID)?.remove(),
    onSettingsRender: () => injectSubSettings(),
    onLangChange: () => injectSubSettings()
  };
})());
