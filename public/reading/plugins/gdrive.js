PluginManager.define('gdrive', (() => {
  'use strict';

  const NS = 'reading_gdrive_';
  const KEY_TOKEN = NS + 'token';
  const KEY_CFG = NS + 'cfg_v1';
  const KEY_AUTOSYNC = NS + 'autosync_v1';
  const KEY_UI = NS + 'ui_v1';

  const FIXED_SCOPES = 'https://www.googleapis.com/auth/drive.file';
  const SCOPE_VERSION = 'v5-cloud-stream';
  const BLOB_CACHE_SIZE = 5;

  try {
    const t = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
    if (t && t.scopeVersion !== SCOPE_VERSION) localStorage.removeItem(KEY_TOKEN);
  } catch (e) {}

  const state = {
    authorized: false,
    uploading: false,
    syncing: false,
    injecting: false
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

  // 面板折叠状态（默认展开）
  let uiState = Object.assign(
    { collapsed: false },
    JSON.parse(localStorage.getItem(KEY_UI) || '{}')
  );
  function saveUI(patch) {
    uiState = Object.assign({}, uiState, patch);
    try { localStorage.setItem(KEY_UI, JSON.stringify(uiState)); } catch (e) {}
  }

  /* ==================== LRU Blob 緩存 ==================== */

  const blobCache = new Map();
  function getCachedBlob(fileId) {
    if (!blobCache.has(fileId)) return null;
    const blob = blobCache.get(fileId);
    blobCache.delete(fileId);
    blobCache.set(fileId, blob);
    return blob;
  }
  function setCachedBlob(fileId, blob) {
    if (!blob) return;
    if (blobCache.has(fileId)) blobCache.delete(fileId);
    blobCache.set(fileId, blob);
    while (blobCache.size > BLOB_CACHE_SIZE) {
      const first = blobCache.keys().next().value;
      blobCache.delete(first);
    }
  }
  function clearBlobCache() { blobCache.clear(); }

  let activeRec = null;
  function revokeActiveRecUrl() {
    if (activeRec && activeRec.url) {
      try { URL.revokeObjectURL(activeRec.url); } catch (e) {}
      try { delete activeRec.url; } catch (e) { activeRec.url = null; }
    }
    activeRec = null;
  }

  /* ==================== 雲端錄音注入 ==================== */

  let cloudRecordings = [];
  let originalGetAll = null;
  let originalActivate = null;

  function installInterceptors() {
    if (!window.ParentVoice) return false;
    if (originalGetAll) return true;

    originalGetAll = window.ParentVoice.getAllRecordings.bind(window.ParentVoice);
    originalActivate = window.ParentVoice.activateRecord.bind(window.ParentVoice);

    window.ParentVoice.getAllRecordings = async function () {
      const local = await originalGetAll();
      if (!cloudRecordings.length) return local;
      const localIds = new Set(local.map(r => String(r.id)));
      const extra = cloudRecordings.filter(r => !localIds.has(String(r.id)));
      return local.concat(extra);
    };

    window.ParentVoice.activateRecord = async function (rec) {
      if (rec && rec.driveFileId) {
        if (!rec.url) {
          try { await ensureDriveUrl(rec); }
          catch (e) {
            setStatus('雲端錄音載入失敗：' + e.message, 'error');
            throw e;
          }
        }
        if (activeRec && activeRec !== rec) revokeActiveRecUrl();
        activeRec = rec;
      }
      return originalActivate(rec);
    };

    console.log('[GDrive] ParentVoice 攔截已安裝');
    return true;
  }

  function uninstallInterceptors() {
    if (!window.ParentVoice) return;
    if (originalGetAll) {
      window.ParentVoice.getAllRecordings = originalGetAll;
      originalGetAll = null;
    }
    if (originalActivate) {
      window.ParentVoice.activateRecord = originalActivate;
      originalActivate = null;
    }
  }

  function tryInstallInterceptors(retries) {
    if (installInterceptors()) return;
    if (retries <= 0) {
      console.warn('[GDrive] ParentVoice 遲遲未就緒，無法安裝攔截器');
      return;
    }
    setTimeout(() => tryInstallInterceptors(retries - 1), 300);
  }

  async function ensureDriveUrl(rec) {
    const fileId = rec.driveFileId;
    let blob = getCachedBlob(fileId);
    if (blob) {
      setStatus('▶️ 從緩存載入「' + (rec.storyTitle || '') + '」', 'info');
    } else {
      setStatus('⏳ 從 Drive 串流「' + (rec.storyTitle || '') + '」…', 'info');
      const res = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`
      );
      if (!res.ok) throw new Error('下載失敗 HTTP ' + res.status);
      const p = await res.json();
      if (!p || !p.audioBase64) throw new Error('雲端檔案格式不正確');
      const bin = atob(p.audioBase64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      blob = new Blob([arr], { type: p.audioMime || 'audio/webm' });
      setCachedBlob(fileId, blob);
    }
    rec.url = URL.createObjectURL(blob);
  }

  /* ==================== 設定 ==================== */

  function getClientId() {
    try { return (localStorage.getItem('GOOGLE_CLIENT_ID') || '').trim(); }
    catch (e) { return ''; }
  }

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
        token, expiresAt: tokenExpiresAt, scopeVersion: SCOPE_VERSION, savedAt: Date.now()
      }));
    } catch (e) {}
  }
  function loadCachedToken() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
      if (!s || !s.token) return null;
      if (s.scopeVersion !== SCOPE_VERSION) { localStorage.removeItem(KEY_TOKEN); return null; }
      if (s.expiresAt <= Date.now()) return null;
      tokenExpiresAt = s.expiresAt;
      return s.token;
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
    const key = clientId + '|' + FIXED_SCOPES;
    if (tokenClient && tokenClientKey === key) return tokenClient;
    await loadGisScript();
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: FIXED_SCOPES,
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
        const t = (err && err.type) || 'unknown';
        const m = t === 'popup_closed' ? 'popup_closed'
                : t === 'popup_failed_to_open' ? 'popup_blocked'
                : ((err && err.message) || t);
        waiters.forEach(w => w.reject(new Error(m)));
      }
    });
    tokenClientKey = key;
    return tokenClient;
  }

  function requestToken(promptMode, timeoutMs) {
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
      ensureTokenClient().then(() => {
        try { tokenClient.requestAccessToken({ prompt: promptMode === 'consent' ? 'consent' : '' }); }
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
    if (!getClientId()) { renderManagerSlot(); return false; }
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
      throw new Error('Token expired');
    }
    return res;
  }

  /* ==================== 上傳 ==================== */

  async function uploadOneRecording(rec) {
    const b64 = await new Promise(resolve => {
      const rd = new FileReader();
      rd.onloadend = () => {
        const s = String(rd.result || '');
        resolve(s.indexOf(',') >= 0 ? s.split(',')[1] : s);
      };
      rd.readAsDataURL(rec.blob);
    });

    const content = { audioBase64: b64, audioMime: rec.blob.type || 'audio/webm' };

    const meta = {
      name: `KidsReading_${rec.storyTitle}_${rec.label}_${rec.id}.json`,
      mimeType: 'application/json',
      appProperties: {
        recId: String(rec.id),
        storyId: String(rec.storyId || ''),
        storyTitle: String(rec.storyTitle || '').slice(0, 4000),
        langId: String(rec.langId || ''),
        langLabel: String(rec.langLabel || ''),
        label: String(rec.label || ''),
        createdAt: String(rec.createdAt || Date.now())
      }
    };
    if (cfg.folderId) meta.parents = [cfg.folderId];

    const bd = '-------314159265358979';
    const body =
      `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}` +
      `\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(content)}\r\n--${bd}--`;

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

  async function uploadSelected() {
    const ids = Array.from(document.querySelectorAll('.rec-batch-chk:checked')).map(e => e.value);
    if (!ids.length) return setStatus('⚠️ 請先勾選要上傳的錄音', 'warn');
    if (state.uploading) return;
    state.uploading = true;
    renderManagerSlot();
    try {
      const recs = (await ParentVoice.getAllRecordings()).filter(
        r => ids.includes(r.id) && !r.driveFileId
      );
      if (!recs.length) return setStatus('⚠️ 勾選的都是雲端錄音，無需上傳', 'warn');
      setStatus(`☁️ 正在上傳 ${recs.length} 筆錄音…`, 'info');
      let ok = 0;
      for (const rec of recs) {
        try { if (await uploadOneRecording(rec)) ok++; } catch (e) {}
      }
      setStatus(`✅ 已上傳 ${ok} / ${recs.length} 筆`, 'success');
    } catch (e) { setStatus('上傳失敗：' + e.message, 'error'); }
    finally { state.uploading = false; renderManagerSlot(); }
  }

  /* ==================== 注入雲端錄音 ==================== */

  async function listCloudFiles() {
    const pq = cfg.folderId ? `'${cfg.folderId}' in parents and ` : '';
    const q = encodeURIComponent(
      `${pq}name contains 'KidsReading_' and mimeType='application/json' and trashed=false`
    );
    const r = await driveFetch(
      'https://www.googleapis.com/drive/v3/files' +
      `?q=${q}&fields=files(id,name,appProperties,createdTime,size)&orderBy=createdTime desc&pageSize=200`
    );
    const data = await r.json();
    return data.files || [];
  }

  function recordFromDriveFile(f) {
    const ap = f.appProperties || {};
    let recId = ap.recId || null;
    let storyTitle = ap.storyTitle || '';
    let label = ap.label || '';
    if (!recId) {
      const m = f.name.match(/^KidsReading_(.*)_([^_]+)\.json$/);
      if (!m) return null;
      storyTitle = storyTitle || m[1];
      label = label || m[2];
      recId = 'drive_' + f.id;
    }
    return {
      id: recId,
      storyId: ap.storyId || '',
      storyTitle: storyTitle || f.name,
      langId: ap.langId || '',
      langLabel: ap.langLabel || '',
      label: label || '',
      createdAt: Number(ap.createdAt) || new Date(f.createdTime || Date.now()).getTime(),
      driveFileId: f.id,
      isCloud: true,
      blob: null,
      timings: {},
      size: Number(f.size) || 0
    };
  }

  async function injectCloudRecordings() {
    if (state.injecting) return;
    if (!originalGetAll) {
      setStatus('⚠️ ParentVoice 尚未就緒，請稍後再試', 'warn');
      return;
    }
    state.injecting = true;
    renderManagerSlot();
    try {
      setStatus('⏳ 讀取雲端錄音列表（僅元數據，不下載音頻）…', 'info');
      const files = await listCloudFiles();
      const local = await originalGetAll();
      const localIds = new Set(local.map(x => String(x.id)));

      const next = [];
      let skipped = 0;
      for (const f of files) {
        const rec = recordFromDriveFile(f);
        if (!rec) { skipped++; continue; }
        if (localIds.has(String(rec.id))) { skipped++; continue; }
        next.push(rec);
      }
      cloudRecordings = next;

      setStatus(
        `✅ 已注入 ${next.length} 筆雲端錄音` +
        (skipped ? `（跳過 ${skipped} 筆已在本地）` : '') +
        '，本機零佔用，播放時按需串流',
        'success'
      );
      if (typeof renderManagerList === 'function') renderManagerList();
    } catch (e) {
      setStatus('注入失敗：' + e.message, 'error');
    } finally {
      state.injecting = false;
      renderManagerSlot();
    }
  }

  /* ==================== 自動同步 ==================== */

  function startAutoSync() {
    stopAutoSync();
    if (!autoSync.enabled || !state.authorized) return;
    const ms = Math.max(1, Number(autoSync.intervalMin) || 5) * 60 * 1000;
    autoSyncTimer = setInterval(() => {
      if (state.authorized && tokenValid() && !state.syncing) performAutoSync();
    }, ms);
    setTimeout(() => {
      if (state.authorized && tokenValid() && !state.syncing) performAutoSync();
    }, 3000);
    console.log(`[GDrive] 自動同步已啟動，間隔 ${autoSync.intervalMin} 分鐘`);
  }
  function stopAutoSync() {
    if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
  }

  async function performAutoSync() {
    if (state.syncing || !state.authorized || !tokenValid()) return;
    state.syncing = true;
    renderManagerSlot();
    try {
      setStatus('🔄 自動同步：檢查雲端…', 'info');
      const all = await ParentVoice.getAllRecordings();
      const localOnly = all.filter(r => !r.driveFileId);
      const files = await listCloudFiles();
      const cloudIds = new Set();
      for (const f of files) {
        const ap = f.appProperties || {};
        if (ap.recId) cloudIds.add(String(ap.recId));
      }
      const toUpload = localOnly.filter(r => !cloudIds.has(String(r.id)));
      if (!toUpload.length) {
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
    const ok = typeof CustomUI !== 'undefined' && CustomUI.confirm
      ? await Promise.resolve(CustomUI.confirm({
          title: '登出 Google Drive',
          message: '將清除本機授權並嘗試撤銷 Google 授權，是否繼續？'
        }))
      : window.confirm('確定登出 Google Drive？');
    if (!ok) return;

    stopAutoSync();
    try {
      if (accessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
        window.google.accounts.oauth2.revoke(accessToken, () => {});
      }
    } catch (e) {}

    revokeActiveRecUrl();
    clearBlobCache();
    cloudRecordings = [];
    accessToken = null;
    tokenClient = null;
    tokenClientKey = '';
    clearCachedToken();
    state.authorized = false;
    saveAutoSync({ enabled: false });
    if (typeof renderManagerList === 'function') renderManagerList();
    renderManagerSlot();
    setStatus('👋 已登出 Google Drive', 'success');
  }

  /* ==================== 手動授權 / 資料夾 ==================== */

  async function triggerManualAuth() {
    if (!getClientId()) { setStatus('⚠️ 找不到 GOOGLE_CLIENT_ID', 'error'); return; }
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

  async function pickFolder() {
    try {
      setStatus('⏳ 讀取 Drive 資料夾…', 'info');
      let folders = [];
      try {
        const q = encodeURIComponent("mimeType='application/vnd.google-apps.folder' and trashed=false");
        const r = await driveFetch(
          `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&orderBy=name&pageSize=50`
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

    const body = `
      ${!cid ? `<div style="font-size:12px;color:#E11D48;font-weight:bold;margin-bottom:6px;">⚠️ 尚未偵測到 localStorage.GOOGLE_CLIENT_ID</div>` : ''}

      ${cid && !isAuthed ? `<button type="button" class="btn-mini" style="width:100%;background:#4F46E5;color:#fff;padding:8px;font-weight:bold;margin-bottom:6px;" data-gd-act="auth">🔑 授權 Google Drive</button>` : ''}

      ${isAuthed ? `
        <div style="display:flex;gap:8px;margin-bottom:8px;">
          <button type="button" class="btn-mini" style="flex:1;background:#0284C7;color:#fff;padding:8px;" data-gd-act="upload" ${state.uploading ? 'disabled' : ''}>⬆️ 上傳勾選</button>
          <button type="button" class="btn-mini" style="flex:1;background:#8B5CF6;color:#fff;padding:8px;" data-gd-act="inject" ${state.injecting ? 'disabled' : ''}>🔗 注入雲端錄音</button>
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
          <div style="font-size:11px;color:#64748B;margin-top:6px;">比對本地與雲端，僅上傳雲端缺的錄音。</div>
        </div>

        <button type="button" class="btn-mini" style="width:100%;background:#fff;border:1px solid #FECACA;color:#B91C1C;padding:7px;font-size:11px;" data-gd-act="logout">👋 登出 Google Drive</button>
      ` : ''}

      <div id="gdrive-status-line" style="font-size:12px;margin-top:6px;display:${lastStatusMsg ? 'block' : 'none'};color:${statusColor};">${lastStatusMsg}</div>
    `;

    slot.innerHTML = `<div style="background:#F0F9FF;border:2px solid #BAE6FD;border-radius:16px;padding:10px 12px;margin-bottom:10px;text-align:left;flex-shrink:0;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <span style="font-size:14px;font-weight:bold;color:#0369A1;">☁️ Google Drive 雲端同步</span>
        <div style="display:flex;gap:4px;align-items:center;">
          <button type="button" class="btn-mini" style="background:#fff;border:1px solid #CBD5E1;color:#475569;" data-gd-act="pick">📁 ${cfg.folderName}</button>
          <button type="button" class="btn-mini" style="background:#fff;border:1px solid #CBD5E1;color:#475569;padding:4px 8px;font-size:13px;line-height:1;" data-gd-act="toggle-collapse" title="${uiState.collapsed ? '展開' : '收起'}">${uiState.collapsed ? '▸' : '▾'}</button>
        </div>
      </div>
      <div style="display:${uiState.collapsed ? 'none' : 'block'};margin-top:8px;">${body}</div>
    </div>`;
  }

  /* ==================== 事件 ==================== */

  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gd-act]');
    if (btn) {
      const a = btn.dataset.gdAct;
      if (a === 'auth') triggerManualAuth();
      else if (a === 'pick') pickFolder();
      else if (a === 'upload') uploadSelected();
      else if (a === 'inject') injectCloudRecordings();
      else if (a === 'logout') handleLogout();
      else if (a === 'sync-now') triggerManualSyncNow();
      else if (a === 'toggle-collapse') {
        saveUI({ collapsed: !uiState.collapsed });
        renderManagerSlot();
      }
      else if (a === 'toggle-autosync') {
        const checked = btn.checked;
        if (checked && !state.authorized) {
          setStatus('請先授權再開啟自動同步', 'warn');
          saveAutoSync({ enabled: false });
          renderManagerSlot();
          return;
        }
        saveAutoSync({ enabled: checked });
        if (checked) {
          setStatus(`🔁 自動同步已開啟（每 ${autoSync.intervalMin} 分鐘）`, 'success');
          startAutoSync();
        } else {
          setStatus('🔁 自動同步已關閉', 'warn');
          stopAutoSync();
        }
        renderManagerSlot();
      }
    }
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

  /* ==================== 掛載 / 卸載 ==================== */

  return {
    mount: () => {
      renderManagerSlot();
      tryInstallInterceptors(20);
      tryRestoreSession();
    },
    unmount: () => {
      stopAutoSync();
      uninstallInterceptors();
      revokeActiveRecUrl();
      clearBlobCache();
      cloudRecordings = [];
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
