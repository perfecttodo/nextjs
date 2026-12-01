PluginManager.define('gdrive', (() => {
  'use strict';

  const NS = 'reading_gdrive_';
  const KEY_TOKEN = NS + 'token';
  const KEY_CFG = NS + 'cfg_v1';
  const KEY_USER_HINT = NS + 'user_hint'; // 用于静默续期的提示邮箱

  // 硬编码 scope，避免 invalid_scope
  const FIXED_SCOPES = 'https://www.googleapis.com/auth/drive.file';
  const SCOPE_VERSION = 'v3-persistent'; // 版本号更新，使旧 token 失效

  // 启动时清理旧版本的非持久化 token
  try {
    const oldToken = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
    if (oldToken && oldToken.scopeVersion !== SCOPE_VERSION) {
      localStorage.removeItem(KEY_TOKEN);
      console.log('[GDrive] 旧版本 token 已清除，将使用持久化新版本');
    }
  } catch (e) {}

  const state = { authorized: false, uploading: false };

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
  let firstInteractionHandler = null;

  let cfg = Object.assign(
    { folderId: '', folderName: '預設根目錄' },
    JSON.parse(localStorage.getItem(KEY_CFG) || '{}')
  );
  function saveCfg(patch) {
    cfg = Object.assign({}, cfg, patch);
    try { localStorage.setItem(KEY_CFG, JSON.stringify(cfg)); } catch (e) {}
  }

  /* ==================== 诊断日志 ==================== */

  (function printDiagnostics() {
    const cid = (localStorage.getItem('GOOGLE_CLIENT_ID') || '').trim();
    const hint = localStorage.getItem(KEY_USER_HINT) || '(未设置)';
    console.log('%c[GDrive 持久化诊断]', 'color:#4F46E5;font-weight:bold', {
      origin: window.location.origin,
      clientId: cid || '(空)',
      clientIdValid: /\.apps\.googleusercontent\.com$/.test(cid),
      scope: FIXED_SCOPES,
      scopeVersion: SCOPE_VERSION,
      userHint: hint,
      cachedToken: !!localStorage.getItem(KEY_TOKEN)
    });
  })();

  /* ==================== 設定 ==================== */

  function getClientId() {
    try { return (localStorage.getItem('GOOGLE_CLIENT_ID') || '').trim(); }
    catch (e) { return ''; }
  }

  function getScopes() {
    return FIXED_SCOPES;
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

  /* ==================== Token 持久化（核心） ==================== */

  function saveToken(token, expiresInSec) {
    // 提前 60 秒过期，确保不会用到临界 token
    tokenExpiresAt = Date.now() + (expiresInSec || 3600) * 1000 - 60000;
    try {
      localStorage.setItem(KEY_TOKEN, JSON.stringify({
        token,
        expiresAt: tokenExpiresAt,
        scopeVersion: SCOPE_VERSION,
        savedAt: Date.now()
      }));
      console.log(`[GDrive] Token 已持久化，有效期至 ${new Date(tokenExpiresAt).toLocaleString()}`);
    } catch (e) {
      console.warn('[GDrive] Token 持久化失败:', e);
    }
  }

  function loadCachedToken() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY_TOKEN) || 'null');
      if (!saved || !saved.token) return null;
      if (saved.scopeVersion !== SCOPE_VERSION) {
        localStorage.removeItem(KEY_TOKEN);
        return null;
      }
      if (saved.expiresAt <= Date.now()) {
        // 已过期，保留记录用于静默续期
        return null;
      }
      tokenExpiresAt = saved.expiresAt;
      console.log(`[GDrive] 从缓存加载 Token，有效期至 ${new Date(tokenExpiresAt).toLocaleString()}`);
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
    if (window.google && window.google.accounts && window.google.accounts.oauth2) {
      return Promise.resolve();
    }
    if (gisScriptPromise) return gisScriptPromise;
    gisScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => { gisScriptPromise = null; reject(new Error('無法載入 Google Identity Services')); };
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
          console.error('[GDrive] OAuth callback error:', response);
          waiters.forEach(w => w.reject(new Error(response.error_description || response.error)));
          return;
        }
        accessToken = response.access_token;
        saveToken(accessToken, response.expires_in);
        state.authorized = true;
        silentCooldownUntil = 0;
        renderManagerSlot();
        waiters.forEach(w => w.resolve(accessToken));
      },
      error_callback: (err) => {
        const waiters = tokenWaiters; tokenWaiters = [];
        console.error('[GDrive] OAuth error_callback:', err);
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

      const params = Object.assign({
        prompt: promptMode === 'consent' ? 'consent' : ''
      }, extraParams);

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

  /* ==================== 静默续期（核心） ==================== */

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
        // ★ 关键：尝试使用用户邮箱 hint 进行静默续期
        const hint = localStorage.getItem(KEY_USER_HINT) || undefined;
        const extra = hint ? { hint } : {};
        const token = await requestToken('', 15000, extra);
        setStatus('✅ Google Drive 授權已自動續期', 'success');
        return token;
      } catch (e) {
        silentCooldownUntil = Date.now() + 60000;
        throw e;
      }
    })().finally(() => { renewPromise = null; });
    return renewPromise;
  }

  // ★ 监听首次用户交互，触发静默续期
  function setupFirstInteractionRenewal() {
    if (firstInteractionHandler) return; // 避免重复绑定
    firstInteractionHandler = async () => {
      // 移除监听器，只触发一次
      document.removeEventListener('click', firstInteractionHandler);
      document.removeEventListener('keydown', firstInteractionHandler);
      document.removeEventListener('touchstart', firstInteractionHandler);
      firstInteractionHandler = null;

      // 如果 token 仍然有效，无需续期
      if (tokenValid()) return;
      console.log('[GDrive] 检测到用户交互，尝试静默续期…');
      try {
        await renewTokenSilently();
      } catch (e) {
        // 静默续期失败，不打扰用户；UI 会显示未授权状态
        console.log('[GDrive] 交互时静默续期失败:', e.message);
      }
    };
    document.addEventListener('click', firstInteractionHandler);
    document.addEventListener('keydown', firstInteractionHandler);
    document.addEventListener('touchstart', firstInteractionHandler);
  }

  async function ensureAuthorized() {
    if (restorePromise) { try { await restorePromise; } catch (e) {} }
    if (tokenValid()) return accessToken;

    // 尝试从缓存加载
    const cached = loadCachedToken();
    if (cached) {
      accessToken = cached;
      state.authorized = true;
      renderManagerSlot();
      return accessToken;
    }

    // 尝试静默续期
    try {
      return await renewTokenSilently();
    } catch (e) {
      state.authorized = false;
      renderManagerSlot();
      setStatus('授權已過期或未授權，請點擊「授權 Google Drive」', 'warn');
      // 设置交互监听，以便用户下次点击时自动尝试续期
      setupFirstInteractionRenewal();
      throw new Error('請先點擊「授權 Google Drive」完成授權');
    }
  }

  async function tryRestoreSession() {
    const clientId = getClientId();
    if (!clientId) { renderManagerSlot(); return false; }

    // 1. 先尝试从缓存加载
    const cached = loadCachedToken();
    if (cached) {
      accessToken = cached;
      state.authorized = true;
      renderManagerSlot();
      console.log('[GDrive] 已从缓存恢复授权');
      return true;
    }

    // 2. 缓存无效，设置交互监听以进行静默续期
    state.authorized = false;
    renderManagerSlot();
    setupFirstInteractionRenewal();
    console.log('[GDrive] 未找到有效缓存，将在用户下次交互时尝试静默续期');
    return false;
  }

  /* ==================== 网络层 ==================== */

  const NET_RETRY_DELAYS = [1000, 3000];
  const CONNECT_TIMEOUT = 30000;
  function isNetFetchError(e) { return e instanceof TypeError || (e && e.name === 'AbortError'); }
  function netFailError() { return new Error('無法連接 Google Drive（網路/代理問題），自動重試仍失敗'); }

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
        setStatus(`網路波動，${NET_RETRY_DELAYS[attempt] / 1000}s 後自動重試…`, 'warn');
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

  /* ==================== 操作 ==================== */

  async function triggerManualAuth() {
    const cid = getClientId();
    if (!cid) { setStatus('⚠️ 找不到 localStorage.GOOGLE_CLIENT_ID', 'error'); return; }
    setStatus('正在開啟 Google 授權視窗…', 'info');
    try {
      // 手动授权时，可尝试从 hint 预填邮箱
      const hint = localStorage.getItem(KEY_USER_HINT) || undefined;
      const extra = hint ? { hint } : {};
      await requestToken('consent', 120000, extra);
      setStatus('✅ 已授權 Google Drive', 'success');
      // 授权成功后，保存用户邮箱作为后续静默续期的 hint
      // 注意：这里无法直接获取邮箱，需在回调中处理或由用户手动设置
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/invalid_scope/i.test(msg)) {
        setStatus('❌ invalid_scope：請到 Google Cloud Console 啟用 Drive API 並在同意屏幕添加 drive.file', 'error');
      } else if (/popup/i.test(msg)) {
        setStatus('授權彈窗被攔截或被關閉，請允許彈窗後重試', 'error');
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
          'https://www.googleapis.com/drive/v3/files' +
          `?q=${q}&fields=files(id,name)&orderBy=name&pageSize=50`
        );
        if (r.ok) folders = (await r.json()).files || [];
      } catch (e) {}
      const name = await CustomUI.showPrompt({
        title: '📁 選擇或新建 Drive 資料夾',
        desc: folders.length
          ? '點選現有資料夾或輸入新名稱：'
          : '目前沒有本應用建立的資料夾，直接輸入名稱新建：',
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

  async function uploadSelected() {
    const ids = Array.from(document.querySelectorAll('.rec-batch-chk:checked')).map(e => e.value);
    if (!ids.length) return setStatus('⚠️ 請先勾選要上傳的錄音', 'warn');
    if (state.uploading) return;
    state.uploading = true;
    try {
      const recs = (await ParentVoice.getAllRecordings()).filter(r => ids.includes(r.id));
      setStatus(`☁️ 正在上傳 ${recs.length} 筆錄音…`, 'info');
      let ok = 0;
      for (const rec of recs) {
        const b64 = await new Promise(resolve => {
          const rd = new FileReader();
          rd.onloadend = () => {
            const s = String(rd.result || '');
            resolve(s.indexOf(',') >= 0 ? s.split(',')[1] : s);
          };
          rd.readAsDataURL(rec.blob);
        });
        const data = Object.assign({}, rec, { audioBase64: b64, audioMime: rec.blob.type || 'audio/webm' });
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
        if (res.ok) ok++;
      }
      setStatus(`✅ 已成功上傳 ${ok} / ${recs.length} 筆錄音！`, 'success');
    } catch (e) { setStatus('上傳失敗：' + e.message, 'error'); }
    finally { state.uploading = false; }
  }

  async function loadFromDrive() {
    try {
      setStatus('⏳ 搜尋雲端錄音中…', 'info');
      const pq = cfg.folderId ? `'${cfg.folderId}' in parents and ` : '';
      const q = encodeURIComponent(`${pq}name contains 'KidsReading_' and mimeType='application/json' and trashed=false`);
      const r = await driveFetch(
        'https://www.googleapis.com/drive/v3/files' +
        `?q=${q}&fields=files(id,name)&orderBy=createdTime desc&pageSize=30`
      );
      const files = (await r.json()).files || [];
      if (!files.length) return setStatus('ℹ️ 資料夾內沒有錄音備份檔', 'warn');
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
          storyId: p.storyId,
          storyTitle: p.storyTitle,
          langId: p.langId,
          langLabel: p.langLabel,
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

  function renderManagerSlot() {
    const slot = document.getElementById('gdrive-plugin-slot');
    if (!slot) return;
    const cid = getClientId();
    const isAuthed = state.authorized && tokenValid();
    const statusColor = lastStatusTone === 'error' ? '#E11D48'
      : (lastStatusTone === 'success' ? '#059669'
      : (lastStatusTone === 'warn' ? '#D97706' : '#475569'));

    slot.innerHTML = `<div style="background:#F0F9FF;border:2px solid #BAE6FD;border-radius:16px;padding:10px 12px;margin-bottom:10px;text-align:left;flex-shrink:0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;">
        <span style="font-size:14px;font-weight:bold;color:#0369A1;">☁️ Google Drive 雲端同步</span>
        <button type="button" class="btn-mini" style="background:#fff;border:1px solid #CBD5E1;color:#475569;" data-gd-act="pick">📁 ${cfg.folderName}</button>
      </div>
      ${!cid ? `<div style="font-size:12px;color:#E11D48;font-weight:bold;margin-bottom:6px;">⚠️ 尚未偵測到 localStorage.GOOGLE_CLIENT_ID</div>` : ''}
      ${cid && !isAuthed ? `<button type="button" class="btn-mini" style="width:100%;background:#4F46E5;color:#fff;padding:8px;font-weight:bold;margin-bottom:6px;" data-gd-act="auth">🔑 授權 Google Drive</button>` : ''}
      ${isAuthed ? `<div style="display:flex;gap:8px;">
        <button type="button" class="btn-mini" style="flex:1;background:#0284C7;color:#fff;padding:8px;" data-gd-act="upload">⬆️ 上傳勾選</button>
        <button type="button" class="btn-mini" style="flex:1;background:#10B981;color:#fff;padding:8px;" data-gd-act="load">⬇️ 從 Drive 載入</button>
      </div>` : ''}
      <div id="gdrive-status-line" style="font-size:12px;margin-top:6px;display:${lastStatusMsg ? 'block' : 'none'};color:${statusColor};">${lastStatusMsg}</div>
      <div id="gdrive-cloud-files"></div>
    </div>`;
  }

  document.body.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-gd-act]');
    if (actBtn) {
      const a = actBtn.dataset.gdAct;
      if (a === 'auth') triggerManualAuth();
      else if (a === 'pick') pickFolder();
      else if (a === 'upload') uploadSelected();
      else if (a === 'load') loadFromDrive();
    }
    const impBtn = e.target.closest('[data-gd-import]');
    if (impBtn) importOne(impBtn.dataset.gdImport);
  });

  return {
    mount: () => { renderManagerSlot(); tryRestoreSession(); },
    unmount: () => {
      state.authorized = false;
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
      if (firstInteractionHandler) {
        document.removeEventListener('click', firstInteractionHandler);
        document.removeEventListener('keydown', firstInteractionHandler);
        document.removeEventListener('touchstart', firstInteractionHandler);
        firstInteractionHandler = null;
      }
      const s = document.getElementById('gdrive-plugin-slot');
      if (s) s.innerHTML = '';
    },
    onManagerRender: renderManagerSlot
  };
})());
