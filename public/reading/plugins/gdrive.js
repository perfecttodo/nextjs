PluginManager.define('gdrive', (() => {
  const CFG_KEY = 'reading_gdrive_cfg_v1';
  const DEFAULT_CID = '://googleusercontent.com';
  const SCOPES = 'https://googleapis.com https://googleapis.com';
  let cfg = Object.assign({ clientId: DEFAULT_CID, folderId: '', folderName: '預設根目錄' }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
  if (!cfg.clientId) cfg.clientId = DEFAULT_CID;
  let token = null;
  const save = (p) => { cfg = Object.assign({}, cfg, p); localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); };

  function loadGIS() {
    return new Promise((res, rej) => {
      if (window.google?.accounts?.oauth2) return res();
      if (!document.querySelector('script[src*="://google.com"]')) {
        const s = document.createElement('script'); s.src = 'https://://google.com'; s.async = true; document.head.appendChild(s);
      }
      let tries = 0;
      const t = setInterval(() => {
        if (window.google?.accounts?.oauth2) { clearInterval(t); res(); }
        else if (++tries > 40) { clearInterval(t); rej(new Error('GIS timeout')); }
      }, 150);
    });
  }

  async function auth() {
    if (token) return token;
    try { await loadGIS(); } catch (e) { CustomUI.showToast('⚠️ 無法載入 Google 授權腳本，請檢查網路或廣告攔截器'); return null; }
    return new Promise((resolve) => {
      window.google.accounts.oauth2.initTokenClient({ client_id: cfg.clientId, scope: SCOPES, callback: (r) => { token = r?.access_token || null; resolve(token); } }).requestAccessToken({ prompt: 'select_account' });
    });
  }

  async function pickFolder() {
    const tk = await auth(); if (!tk) return;
    CustomUI.showToast('⏳ 讀取 Drive 資料夾...');
    const r = await fetch("https://googleapis.com' and trashed=false&fields=files(id,name)&pageSize=30", { headers: { Authorization: 'Bearer ' + tk } });
    const folders = (await r.json()).files || [];
    const name = await CustomUI.showPrompt({ title: '📁 選擇或新建 Drive 資料夾', desc: '點選現有資料夾或輸入新名稱：', defaultValue: cfg.folderName === '預設根目錄' ? '快樂小讀者備份' : cfg.folderName, suggestions: folders.map(f => f.name).slice(0, 8) });
    if (!name || !name.trim()) return;
    const hit = folders.find(f => f.name === name.trim());
    if (hit) { save({ folderId: hit.id, folderName: hit.name }); renderManagerSlot(); return CustomUI.showToast('📁 已選定：' + hit.name); }
    const cr = await fetch('https://googleapis.com', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.trim(), mimeType: 'application/vnd.google-apps.folder' }) });
    const doc = await cr.json();
    if (doc.id) { save({ folderId: doc.id, folderName: doc.name }); renderManagerSlot(); CustomUI.showToast('🎉 已建立：' + doc.name); }
  }

  async function uploadSelected() {
    const ids = Array.from(document.querySelectorAll('.rec-batch-chk:checked')).map(e => e.value);
    if (!ids.length) return CustomUI.showToast('⚠️ 請先勾選要上傳的錄音');
    const tk = await auth(); if (!tk) return;
    const recs = (await ParentVoice.getAllRecordings()).filter(r => ids.includes(r.id));
    CustomUI.showToast('☁️ 正在上傳 ' + recs.length + ' 筆錄音...');
    let ok = 0;
    for (const rec of recs) {
      const b64 = await new Promise(r => { const rd = new FileReader(); rd.onloadend = () => r(rd.result.split(',')[1]); rd.readAsDataURL(rec.blob); });
      const data = Object.assign({}, rec, { audioBase64: b64, audioMime: rec.blob.type || 'audio/webm' }); delete data.blob;
      const meta = { name: `KidsReading_${rec.storyTitle}_${rec.label}_${rec.id}.json`, mimeType: 'application/json' };
      if (cfg.folderId) meta.parents = [cfg.folderId];
      const bd = '-------314159265358979';
      const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${bd}--`;
      const res = await fetch('https://googleapis.com', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'multipart/related; boundary=' + bd }, body });
      if (res.ok) ok++;
    }
    CustomUI.showToast('✅ 已成功上傳 ' + ok + ' 筆錄音！');
  }

  async function loadFromDrive() {
    const tk = await auth(); if (!tk) return;
    CustomUI.showToast('⏳ 搜尋雲端錄音中...');
    const pq = cfg.folderId ? `'${cfg.folderId}' in parents and ` : '';
    const q = encodeURIComponent(`${pq}name contains 'KidsReading_' and mimeType='application/json' and trashed=false`);
    const r = await fetch(`https://googleapis.com?q=${q}&fields=files(id,name)&orderBy=createdTime desc&pageSize=30`, { headers: { Authorization: 'Bearer ' + tk } });
    const files = (await r.json()).files || [];
    if (!files.length) return CustomUI.showToast('ℹ️ 資料夾內沒有錄音備份檔');
    document.getElementById('gdrive-cloud-files').innerHTML = `<div style="font-size:13px;font-weight:bold;color:#0369A1;margin:6px 0;">☁️ 點擊載入到本機：</div>` + files.map(f => `<div style="display:flex;justify-content:space-between;align-items:center;background:#fff;padding:6px 10px;border-radius:10px;margin-bottom:4px;border:1px solid #BAE6FD;gap:6px;"><span style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${f.name.replace(/^KidsReading_|\.json$/g, '')}</span><button type="button" class="btn-mini" style="background:#0284C7;color:#fff;flex-shrink:0;" data-gd-import="${f.id}">⬇️ 載入</button></div>`).join('');
  }

  async function importOne(fid) {
    if (!token) return;
    const r = await fetch(`https://googleapis.com/${fid}?alt=media`, { headers: { Authorization: 'Bearer ' + token } });
    const p = await r.json();
    if (p && p.audioBase64) {
      const bin = atob(p.audioBase64), arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      await ParentVoice.importRawRecord({ id: p.id || ('rec_' + Date.now()), storyId: p.storyId, storyTitle: p.storyTitle, langId: p.langId, langLabel: p.langLabel, label: p.label, blob: new Blob([arr], { type: p.audioMime || 'audio/webm' }), timings: p.timings || {}, createdAt: p.createdAt || Date.now() });
      CustomUI.showToast(`🎉 已載入「${p.storyTitle}」！`);
      if (typeof renderManagerList === 'function') renderManagerList();
    }
  }

  function renderManagerSlot() {
    const slot = document.getElementById('gdrive-plugin-slot'); if (!slot) return;
    slot.innerHTML = `<div style="background:#F0F9FF;border:2px solid #BAE6FD;border-radius:16px;padding:10px 12px;margin-bottom:10px;text-align:left;flex-shrink:0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><span style="font-size:14px;font-weight:bold;color:#0369A1;">☁️ Google Drive 雲端同步</span><button type="button" class="btn-mini" style="background:#fff;border:1px solid #CBD5E1;color:#475569;" data-gd-act="pick">📁 ${cfg.folderName}</button></div><div style="display:flex;gap:8px;"><button type="button" class="btn-mini" style="flex:1;background:#0284C7;color:#fff;padding:8px;" data-gd-act="upload">⬆️ 上傳勾選</button><button type="button" class="btn-mini" style="flex:1;background:#10B981;color:#fff;padding:8px;" data-gd-act="load">⬇️ 從 Drive 載入</button></div><div id="gdrive-cloud-files"></div></div>`;
  }

  document.body.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-gd-act]');
    if (actBtn) { const a = actBtn.dataset.gdAct; if (a === 'pick') pickFolder(); else if (a === 'upload') uploadSelected(); else if (a === 'load') loadFromDrive(); }
    const impBtn = e.target.closest('[data-gd-import]');
    if (impBtn) importOne(impBtn.dataset.gdImport);
  });

  return { mount: renderManagerSlot, unmount: () => { const s = document.getElementById('gdrive-plugin-slot'); if (s) s.innerHTML = ''; }, onManagerRender: renderManagerSlot };
})());
