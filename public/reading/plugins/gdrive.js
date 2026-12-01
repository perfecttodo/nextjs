PluginManager.define('gdrive', (() => {
  'use strict';

  const NS = 'reading_gdrive_';
  const KEY_TOKEN = NS + 'token';
  const KEY_CFG = NS + 'cfg_v1';
  const KEY_AUTOSYNC = NS + 'autosync_v1';

  const FIXED_SCOPES = 'https://www.googleapis.com/auth/drive.file';
  const SCOPE_VERSION = 'v4-logout-autosync';

  try {
    const oldToken = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
    if (oldToken && oldToken.scopeVersion !== SCOPE_VERSION) {
      localStorage.removeItem(KEY_TOKEN);
    }
  } catch (e) {}

  const state = {
    authorized: false,
    uploading: false,
    syncing: false
  };

  let accessToken = null;
  let tokenClient = null;
  let tokenClientKey = '';
  let tokenExpiresAt = 0;
  let restorePromise = null;
  let renewPromise = null;
  let tokenWaiters = [];
  let silentCooldownUntil = 0;
  let lastStatusMsg = '';
  let lastStatusTone = 'info';
  let gisScriptPromise = null;
  let autoSyncTimer = null;

  let cfg = Object.assign(
    { folderId: '', folderName: '預設根目錄' },
    JSON.parse(localStorage.getItem(KEY_CFG) || '{}')
  );
  function saveCfg(patch) {
    cfg = Object.assign({}, cfg, patch);
    try { localStorage.setItem(KEY_CFG, JSON.stringify(cfg)); } catch (e) {}
  }

  let autoSync = Object.assign(
    { enabled: false, intervalMin: 5 },
    JSON.parse(localStorage.getItem(KEY_AUTOSYNC) || '{}')
  );
  function saveAutoSync(patch) {
    autoSync = Object.assign({}, autoSync, patch);
    try { localStorage.setItem(KEY_AUTOSYNC, JSON.stringify(autoSync)); } catch (e) {}
  }

  /* ==================== 診斷 ==================== */

  (function printDiagnostics() {
    const cid = (localStorage.getItem('GOOGLE_CLIENT_ID') || '').trim();
    console.log('%c[GDrive 診斷]', 'color:#4F46E5;font-weight:bold', {
      origin: window.location.origin,
      clientId: cid || '(空)',
      scope: FIXED_SCOPES,
      autosync: autoSync,
      cachedToken: !!localStorage.getItem(KEY_TOKEN)
    });
  })();

  /* ==================== 基本 ==================== */

  function getClientId() {
    try { return (localStorage.getItem('GOOGLE_CLIENT_ID') || '').trim(); }
    catch (e) { return ''; }
  }
  function getScopes() { return FIXED_SCOPES; }

  function setStatus(msg, tone = 'info') {
    lastStatusMsg = msg || '';
    lastStatusTone = tone;
    const el = document.getElementById('gdrive-status-line');
    if (el) {
      el.textContent = lastStatusMsg;
      el.style.display = lastStatusMsg ? 'block' : 'none';
      el.style.color = tone === 'error' ? '#E11D48'
        : (tone === 'success' ? '#059669' : (tone === 'warn' ? '#D97706' : '#475569'));
    }
    if (msg && typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(msg);
    }
  }

  /* ==================== Token ==================== */

  function saveToken(token, expiresInSec) {
    tokenExpiresAt = Date.now() + (expiresInSec || 3600) * 1000 - 60000;
    try {
      localStorage.setItem(KEY_TOKEN, JSON.stringify({
        token, expiresAt: tokenExpiresAt,
        scopeVersion: SCOPE_VERSION, savedAt: Date.now()
      }));
    } catch (e) {}
  }
  function loadCachedToken() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
      if (!saved || !saved.token) return null;
      if (saved.scopeVersion !== SCOPE_VERSION) { localStorage.removeItem(KEY_TOKEN); return null; }
      if (saved.expiresAt <= Date.now()) return null;
      tokenExpiresAt = saved.expiresAt;
      return saved.token;
    } catch (e) { return null; }
  }
  function clearCachedToken() {
    tokenExpiresAt = 0;
    try { localStorage.removeItem(KEY_TOKEN); } catch (e) {}
  }
  function tokenValid() { return !!accessToken && Date.now() < tokenExpiresAt; }

  /* ==================== GIS ==================== */

  function loadGisScript() {
    if (window.google && window.google.accounts && window.google.accounts.oauth2) return Promise.resolve();
    if (gisScriptPromise) return gisScriptPromise;
    gisScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => { gisScriptPromise = null; reject(new Error('無法載入 GIS')); };
      document.head.appendChild(s);
    });
    return gisScriptPromise;
  }

  async function ensureTokenClient() {
    const clientId = getClientId();
    if (!clientId) throw new Error('未設定 GOOGLE_CLIENT_ID');
    const scopes = getScopes();
    const key = clientId + '|' + scopes;
    if (tokenClient && tokenClientKey === key) return tokenClient;

    await loadGisScript();
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: scopes,
      callback: (response) => {
        const waiters = tokenWaiters; tokenWaiters = [];
        if (response && response.error) {
          waiters.forEach(w => w.reject(new Error(response.error_description || response.error)));
          return;
        }
        accessToken = response.access_token;
        saveToken(accessToken, response.expires_in);
        state.authorized = true;
        silentCooldownUntil = 0;
        renderManagerSlot();
        waiters.forEach(w => w.resolve(accessToken));
        if (autoSync.enabled) startAutoSync();
      },
      error_callback: (err) => {
        const waiters = tokenWaiters; tokenWaiters = [];
        const type = (err && err.type) || 'unknown';
        const msg = type === 'popup_closed' ? 'popup_closed'
                  : type === 'popup_failed_to_open' ? 'popup_blocked'
                  : ((err && err.message) || type);
        waiters.forEach(w => w.reject(new Error(msg)));
      }
    });
    tokenClientKey = key;
    return tokenClient;
  }

  function requestToken(promptMode, timeoutMs, extraParams = {}) {
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: v => { clearTimeout(waiter.timer); resolve(v); },
        reject:  e => { clearTimeout(waiter.timer); reject(e); }
      };
      waiter.timer = setTimeout(() => {
        const i = tokenWaiters.indexOf(waiter);
        if (i >= 0) tokenWaiters.splice(i, 1);
        reject(new Error('授權回應逾時'));
      }, timeoutMs || 20000);
      tokenWaiters.push(waiter);

      const params = Object.assign({ prompt: promptMode === 'consent' ? 'consent' : '' }, extraParams);

      ensureTokenClient().then(() => {
        try { tokenClient.requestAccessToken(params); }
        catch (e) {
          const i = tokenWaiters.indexOf(waiter);
          if (i >= 0) tokenWaiters.splice(i, 1);
          waiter.reject(e);
        }
      }).catch(e => {
        const i = tokenWaiters.indexOf(waiter);
        if (i >= 0) tokenWaiters.splice(i, 1);
        waiter.reject(e);
      });
    });
  }

  function renewTokenSilently() {
    if (tokenValid()) return Promise.resolve(accessToken);
    const cached = loadCachedToken();
    if (cached) {
      accessToken = cached;
      state.authorized = true;
      renderManagerSlot();
      return Promise.resolve(accessToken);
    }
    if (renewPromise) return renewPromise;
    renewPromise = (async () => {
      if (Date.now() < silentCooldownUntil) throw new Error('靜默續期冷卻中');
      try {
        const token = await requestToken('', 15000);
        setStatus('✅ 授權已自動續期', 'success');
        return token;
      } catch (e) {
        silentCooldownUntil = Date.now() + 60000;
        throw e;
      }
    })().finally(() => { renewPromise = null; });
    return renewPromise;
  }

  async function ensureAuthorized() {
    if (restorePromise) { try { await restorePromise; } catch (e) {} }
    if (tokenValid()) return accessToken;
    try { return await renewTokenSilently(); }
    catch (e) {
      state.authorized = false;
      renderManagerSlot();
      setStatus('授權已過期或未授權，請點擊「授權 Google Drive」', 'warn');
      throw new Error('請先完成授權');
    }
  }

  async function tryRestoreSession() {
    const clientId = getClientId();
    if (!clientId) { renderManagerSlot(); return false; }
    const cached = loadCachedToken();
    if (cached) {
      accessToken = cached;
      state.authorized = true;
      renderManagerSlot();
      if (autoSync.enabled) startAutoSync();
      return true;
    }
    state.authorized = false;
    renderManagerSlot();
    return false;
  }

  /* ==================== 網路層 ==================== */

  const NET_RETRY_DELAYS = [1000, 3000];
  const CONNECT_TIMEOUT = 30000;
  function isNetFetchError(e) { return e instanceof TypeError || (e && e.name === 'AbortError'); }
  function netFailError() { return new Error('無法連接 Google Drive（網路問題）'); }

  async function driveFetch(url, options = {}, _retried = false) {
    await ensureAuthorized();
    const method = String(options.method || 'GET').toUpperCase();
    const maxAttempts = method === 'GET' ? NET_RETRY_DELAYS.length + 1 : 1;
    const send = () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), CONNECT_TIMEOUT);
      return fetch(url, Object.assign({}, options, {
        headers: Object.assign({}, options.headers, { 'Authorization': 'Bearer ' + accessToken }),
        signal: ctrl.signal
      })).finally(() => clearTimeout(timer));
    };
    let res = null;
    for (let attempt = 0; ; attempt++) {
      try { res = await send(); break; }
      catch (e) {
        if (!isNetFetchError(e)) throw e;
        if (attempt >= maxAttempts - 1) throw netFailError();
        setStatus(`網路波動，${NET_RETRY_DELAYS[attempt] / 1000}s 後重試…`, 'warn');
        await new Promise(r => setTimeout(r, NET_RETRY_DELAYS[attempt]));
      }
    }
    if (res.status === 401 && !_retried) {
      accessToken = null;
      clearCachedToken();
      return driveFetch(url, options, true);
    }
    if (res.status === 401) {
      state.authorized = false;
      renderManagerSlot();
      setStatus('授權已過期，請重新授權。', 'warn');
      throw new Error('Token expired');
    }
    return res;
  }

  /* ==================== 上傳單筆（供手動與自動共用） ==================== */

  async function uploadOneRecording(rec) {
    const b64 = await new Promise(resolve => {
      const rd = new FileReader();
      rd.onloadend = () => {
        const s = String(rd.result || '');
        resolve(s.indexOf(',') >= 0 ? s.split(',')[1] : s);
      };
      rd.readAsDataURL(rec.blob);
    });
    const data = Object.assign({}, rec, {
      audioBase64: b64,
      audioMime: rec.blob.type || 'audio/webm'
    });
    delete data.blob;

    const meta = {
      name: `KidsReading_${rec.storyTitle}_${rec.label}_${rec.id}.json`,
      mimeType: 'application/json'
    };
    if (cfg.folderId) meta.parents = [cfg.folderId];

    const bd = '-------314159265358979';
    const body =
      `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}` +
      `\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${bd}--`;

    const res = await driveFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/related; boundary=' + bd },
        body
      }
    );
    return res.ok;
  }

  async function listCloudRecordingIds() {
    const pq = cfg.folderId ? `'${cfg.folderId}' in parents and ` : '';
    const q = encodeURIComponent(
      `${pq}name contains 'KidsReading_' and mimeType='application/json' and trashed=false`
    );
    const r = await driveFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1000`
    );
    const files = (await r.json()).files || [];
    const ids = new Set();
    files.forEach(f => {
      const m = f.name.match(/^KidsReading_.*_([^_]+)\.json$/);
      if (m) ids.add(m[1]);
    });
    return { ids, files };
  }

  /* ==================== 自動同步 ==================== */

  function startAutoSync() {
    stopAutoSync();
    if (!autoSync.enabled) return;
    if (!state.authorized) return;
    const ms = Math.max(1, Number(autoSync.intervalMin) || 5) * 60 * 1000;
    autoSyncTimer = setInterval(() => {
      if (state.authorized && tokenValid() && !state.syncing) {
        performAutoSync();
      }
    }, ms);
    // 启动后 3 秒先跑一次，尽快对齐云端
    setTimeout(() => {
      if (state.authorized && tokenValid() && !state.syncing) performAutoSync();
    }, 3000);
    console.log(`[GDrive] 自動同步已啟動，間隔 ${autoSync.intervalMin} 分鐘`);
  }
  function stopAutoSync() {
    if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
  }

  async function performAutoSync() {
    if (state.syncing) return;
    if (!state.authorized || !tokenValid()) return;
    state.syncing = true;
    renderManagerSlot();
    try {
      setStatus('🔄 自動同步：檢查雲端…', 'info');
      const all = await ParentVoice.getAllRecordings();
      const { ids: cloudIds } = await listCloudRecordingIds();
      const toUpload = all.filter(r => !cloudIds.has(r.id));
      if (toUpload.length === 0) {
        setStatus('🔄 自動同步：雲端已是最新', 'success');
        return;
      }
      setStatus(`🔄 自動同步：上傳 ${toUpload.length} 筆…`, 'info');
      let ok = 0, fail = 0;
      for (const rec of toUpload) {
        try { if (await uploadOneRecording(rec)) ok++; else fail++; }
        catch (e) { fail++; }
      }
      setStatus(`🔄 自動同步完成：成功 ${ok}，失敗 ${fail}`, fail ? 'warn' : 'success');
      if (ok > 0 && typeof renderManagerList === 'function') renderManagerList();
    } catch (e) {
      setStatus('🔄 自動同步失敗：' + e.message, 'error');
    } finally {
      state.syncing = false;
      renderManagerSlot();
    }
  }

  async function triggerManualSyncNow() {
    if (!state.authorized) { setStatus('請先授權', 'warn'); return; }
    await performAutoSync();
  }

  /* ==================== 登出 ==================== */

  async function handleLogout() {
    const confirmed = await new Promise(resolve => {
      if (typeof CustomUI !== 'undefined' && CustomUI.confirm) {
        Promise.resolve(CustomUI.confirm({
          title: '登出 Google Drive',
          message: '將清除本機授權並嘗試撤銷 Google 授權。是否繼續？'
        })).then(v => resolve(!!v));
      } else {
        resolve(window.confirm('確定登出 Google Drive？\n將清除本機授權，並嘗試撤銷 Google 授權。'));
      }
    });
    if (!confirmed) return;

    stopAutoSync();
    try {
      if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(accessToken, () => {});
      }
    } catch (e) { /* 撤銷失敗不影響本地清理 */ }

    accessToken = null;
    tokenClient = null;
    tokenClientKey = '';
    clearCachedToken();
    state.authorized = false;
    saveAutoSync({ enabled: false });
    renderManagerSlot();
    setStatus('👋 已登出 Google Drive', 'success');
  }

  /* ==================== 手動授權 ==================== */

  async function triggerManualAuth() {
    const cid = getClientId();
    if (!cid) { setStatus('⚠️ 找不到 localStorage.GOOGLE_CLIENT_ID', 'error'); return; }
    setStatus('正在開啟 Google 授權視窗…', 'info');
    try {
      await requestToken('consent', 120000);
      setStatus('✅ 已授權 Google Drive', 'success');
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/invalid_scope/i.test(msg)) {
        setStatus('❌ invalid_scope：請在 Console 啟用 Drive API 並在同意屏幕添加 drive.file', 'error');
      } else if (/popup/i.test(msg)) {
        setStatus('授權彈窗被攔截，請允許彈窗後重試', 'error');
      } else {
        setStatus('授權失敗：' + msg, 'error');
      }
      state.authorized = false;
      renderManagerSlot();
    }
  }

  /* ==================== 資料夾 ==================== */

  async function pickFolder() {
    try {
      setStatus('⏳ 讀取 Drive 資料夾…', 'info');
      let folders = [];
      try {
        const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and trashed=false");
        const r = await driveFetch(
          'https://www.googleapis.com/drive/v3/files' +
          `?q=${q}&fields=files(id,name)&orderBy=name&pageSize=50`
        );
        if (r.ok) folders = (await r.json()).files || [];
      } catch (e) {}
      const name = await CustomUI.showPrompt({
        title: '📁 選擇或新建 Drive 資料夾',
        desc: folders.length ? '點選現有資料夾或輸入新名稱：' : '直接輸入新名稱新建：',
        defaultValue: cfg.folderName === '預設根目錄' ? '快樂小讀者備份' : cfg.folderName,
        suggestions: folders.map(f => f.name).slice(0, 8)
      });
      if (!name || !name.trim()) return;
      const hit = folders.find(f => f.name === name.trim());
      if (hit) {
        saveCfg({ folderId: hit.id, folderName: hit.name });
        renderManagerSlot();
        setStatus('📁 已選定：' + hit.name, 'success');
        return;
      }
      const cr = await driveFetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), mimeType: 'application/vnd.google-apps.folder' })
      });
      const doc = await cr.json();
      if (doc.id) {
        saveCfg({ folderId: doc.id, folderName: doc.name });
        renderManagerSlot();
        setStatus('🎉 已建立：' + doc.name, 'success');
      }
    } catch (e) { setStatus('資料夾操作失敗：' + e.message, 'error'); }
  }

  /* ==================== 手動上傳 / 載入 ==================== */

  async function uploadSelected() {
    const ids = Array.from(document.querySelectorAll('.rec-batch-chk:checked')).map(e => e.value);
    if (!ids.length) return setStatus('⚠️ 請先勾選要上傳的錄音', 'warn');
    if (state.uploading) return;
    state.uploading = true;
    renderManagerSlot();
    try {
      const recs = (await ParentVoice.getAllRecordings()).filter(r => ids.includes(r.id));
      setStatus(`☁️ 正在上傳 ${recs.length} 筆錄音…`, 'info');
      let ok = 0;
      for (const rec of recs) {
        try { if (await uploadOneRecording(rec)) ok++; } catch (e) {}
      }
      setStatus(`✅ 已成功上傳 ${ok} / ${recs.length} 筆`, 'success');
    } catch (e) { setStatus('上傳失敗：' + e.message, 'error'); }
    finally { state.uploading = false; renderManagerSlot(); }
  }

  async function loadFromDrive() {
    try {
      setStatus('⏳ 搜尋雲端錄音中…', 'info');
      const { files } = await listCloudRecordingIds();
      if (!files.length) return setStatus('ℹ️ 資料夾內沒有錄音備份', 'warn');
      setStatus(`✅ 找到 ${files.length} 筆雲端錄音`, 'success');
      const box = document.getElementById('gdrive-cloud-files');
      if (box) {
        box.innerHTML =
          `<div style="font-size:13px;font-weight:bold;color:#0369A1;margin:8px 0 4px;">☁️ 點擊載入到本機：</div>` +
          files.map(f => `<div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:6px 10px;border-radius:10px;margin-bottom:4px;border:1px solid #BAE6FD;gap:6px;"><span style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.name.replace(/^KidsReading_|\.json$/g, '')}</span><button type="button" class="btn-mini" style="background:#0284C7;color:#fff;flex-shrink:0;" data-gd-import="${f.id}">⬇️ 載入</button></div>`).join('');
      }
    } catch (e) { setStatus('讀取列表失敗：' + e.message, 'error'); }
  }

  async function importOne(fid) {
    try {
      setStatus('⏳ 正在下載錄音…', 'info');
      const r = await driveFetch(`https://www.googleapis.com/drive/v3/files/${fid}?alt=media`);
      const p = await r.json();
      if (p && p.audioBase64) {
        const bin = atob(p.audioBase64), arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        await ParentVoice.importRawRecord({
          id: p.id || ('rec_' + Date.now()),
          storyId: p.storyId, storyTitle: p.storyTitle,
          langId: p.langId, langLabel: p.langLabel,
          label: p.label,
          blob: new Blob([arr], { type: p.audioMime || 'audio/webm' }),
          timings: p.timings || {},
          createdAt: p.createdAt || Date.now()
        });
        setStatus(`🎉 已載入「${p.storyTitle}」！`, 'success');
        if (typeof renderManagerList === 'function') renderManagerList();
      }
    } catch (e) { setStatus('載入失敗：' + e.message, 'error'); }
  }

  /* ==================== UI ==================== */

  function renderManagerSlot() {
    const slot = document.getElementById('gdrive-plugin-slot');
    if (!slot) return;
    const cid = getClientId();
    const isAuthed = state.authorized && tokenValid();
    const statusColor = lastStatusTone === 'error' ? '#E11D48'
      : (lastStatusTone === 'success' ? '#059669'
      : (lastStatusTone === 'warn' ? '#D97706' : '#475569'));

    const intervalOptions = [1, 5, 15, 30, 60].map(m =>
      `<option value="${m}" ${Number(autoSync.intervalMin) === m ? 'selected' : ''}>${m} 分鐘</option>`
    ).join('');

    slot.innerHTML = `<div style="background:#F0F9FF;border:2px solid #BAE6FD;border-radius:16px;padding:10px 12px;margin-bottom:10px;text-align:left;flex-shrink:0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;">
        <span style="font-size:14px;font-weight:bold;color:#0369A1;">☁️ Google Drive 雲端同步</span>
        <button type="button" class="btn-mini" style="background:#fff;border:1px solid #CBD5E1;color:#475569;" data-gd-act="pick">📁 ${cfg.folderName}</button>
      </div>

      ${!cid ? `<div style="font-size:12px;color:#E11D48;font-weight:bold;margin-bottom:6px;">⚠️ 尚未偵測到 localStorage.GOOGLE_CLIENT_ID</div>` : ''}

      ${cid && !isAuthed ? `<button type="button" class="btn-mini" style="width:100%;background:#4F46E5;color:#fff;padding:8px;font-weight:bold;margin-bottom:6px;" data-gd-act="auth">🔑 授權 Google Drive</button>` : ''}

      ${isAuthed ? `
        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <button type="button" class="btn-mini" style="flex:1;background:#0284C7;color:#fff;padding:8px;" data-gd-act="upload" ${state.uploading ? 'disabled' : ''}>⬆️ 上傳勾選</button>
          <button type="button" class="btn-mini" style="flex:1;background:#10B981;color:#fff;padding:8px;" data-gd-act="load">⬇️ 從 Drive 載入</button>
        </div>

        <div style="background:#fff;border:1px solid #BAE6FD;border-radius:10px;padding:8px;margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#0F172A;cursor:pointer;">
              <input type="checkbox" data-gd-act="toggle-autosync" ${autoSync.enabled ? 'checked' : ''}>
              <span>🔁 自動同步</span>
              ${state.syncing ? '<span style="font-size:11px;color:#D97706;">（同步中…）</span>' : ''}
            </label>
            <select data-gd-act="autosync-interval" style="font-size:11px;border:1px solid #CBD5E1;border-radius:6px;padding:2px 4px;color:#334155;background:#fff;">${intervalOptions}</select>
          </div>
          <button type="button" class="btn-mini" style="width:100%;background:#F59E0B;color:#fff;padding:6px;font-size:11px;" data-gd-act="sync-now" ${state.syncing ? 'disabled' : ''}>⚡ 立即同步一次</button>
          <div style="font-size:11px;color:#64748B;margin-top:6px;">開啟後會在背景比對本地與雲端，僅上傳雲端缺的錄音。</div>
        </div>

        <button type="button" class="btn-mini" style="width:100%;background:#fff;border:1px solid #FECACA;color:#B91C1C;padding:7px;font-size:11px;" data-gd-act="logout">👋 登出 Google Drive</button>
      ` : ''}

      <div id="gdrive-status-line" style="font-size:12px;margin-top:6px;display:${lastStatusMsg ? 'block' : 'none'};color:${statusColor};">${lastStatusMsg}</div>
      <div id="gdrive-cloud-files"></div>
    </div>`;
  }

  /* ==================== 事件 ==================== */

  document.body.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-gd-act]');
    if (actBtn) {
      const a = actBtn.dataset.gdAct;
      if (a === 'auth') triggerManualAuth();
      else if (a === 'pick') pickFolder();
      else if (a === 'upload') uploadSelected();
      else if (a === 'load') loadFromDrive();
      else if (a === 'logout') handleLogout();
      else if (a === 'sync-now') triggerManualSyncNow();
      else if (a === 'toggle-autosync') {
        const checked = actBtn.checked;
        saveAutoSync({ enabled: checked });
        if (checked) {
          if (!state.authorized) {
            setStatus('請先授權再開啟自動同步', 'warn');
            saveAutoSync({ enabled: false });
          } else {
            setStatus(`🔁 自動同步已開啟（每 ${autoSync.intervalMin} 分鐘）`, 'success');
            startAutoSync();
          }
        } else {
          setStatus('🔁 自動同步已關閉', 'warn');
          stopAutoSync();
        }
        renderManagerSlot();
      }
    }
    const impBtn = e.target.closest('[data-gd-import]');
    if (impBtn) importOne(impBtn.dataset.gdImport);
  });

  document.body.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-gd-act="autosync-interval"]');
    if (sel) {
      const v = Math.max(1, Number(sel.value) || 5);
      saveAutoSync({ intervalMin: v });
      if (autoSync.enabled && state.authorized) {
        startAutoSync();
        setStatus(`🔁 間隔已改為 ${v} 分鐘`, 'success');
      }
    }
  });

  /* ==================== 掛載 ==================== */

  return {
    mount: () => { renderManagerSlot(); tryRestoreSession(); },
    unmount: () => {
      stopAutoSync();
      state.authorized = false;
      state.syncing = false;
      accessToken = null;
      tokenClient = null;
      tokenClientKey = '';
      gisScriptPromise = null;
      tokenWaiters.forEach(w => { try { w.reject(new Error('外掛已卸載')); } catch (e) {} });
      tokenWaiters = [];
      renewPromise = null;
      restorePromise = null;
      tokenExpiresAt = 0;
      silentCooldownUntil = 0;
      const s = document.getElementById('gdrive-plugin-slot');
      if (s) s.innerHTML = '';
    },
    onManagerRender: renderManagerSlot
  };
})());
