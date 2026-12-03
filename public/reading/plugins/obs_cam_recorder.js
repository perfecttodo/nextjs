PluginManager.define('obs_cam_recorder', (() => {
  'use strict';

  const CFG_KEY = 'reading_obs_cam_cfg_v2';
  const BOX_POS_KEY = 'reading_obs_cam_box_v1';

  let obs = null;
  let obsConnected = false;
  let isObsRecording = false;
  let camStream = null;
  let floatBox = null;
  let videoEl = null;
  let statusBadge = null;
  let tempHiddenByHotkey = false;
  let isRecordingHotkey = false;

  function getCfg() {
    try {
      return Object.assign({
        wsUrl: 'ws://127.0.0.1:4455',
        wsPwd: '',
        autoConnect: true,
        mirror: true,
        onlyInTask: true,
        toggleKey: 'Control'
      }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
    } catch (e) {
      return { wsUrl: 'ws://127.0.0.1:4455', wsPwd: '', autoConnect: true, mirror: true, onlyInTask: true, toggleKey: 'Control' };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function isTaskActive() {
    const readActive = (typeof isReadingAlong !== 'undefined' && !!isReadingAlong);
    const quizActive = !!document.getElementById('quiz-exam-dock');
    return readActive || quizActive;
  }

  function sanitizeFilename(name) {
    return String(name || 'Record')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 80) || 'StoryRecord';
  }

  function buildRecordBaseName(suffix = '') {
    let userName = '寶寶';
    try {
      if (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) {
        const m = FamilyManager.getActiveMember();
        userName = (FamilyManager.getDisplayName ? FamilyManager.getDisplayName(m) : m.name) || '寶寶';
      }
    } catch (e) {}

    let storyTitle = '故事朗讀';
    try {
      const st = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (st) {
        storyTitle = (typeof getDisplayTitle === 'function' ? getDisplayTitle(st) : (st.title_hk || st.title || st.id)) || '故事朗讀';
      }
    } catch (e) {}

    const raw = suffix ? `${userName}_${storyTitle}_${suffix}` : `${userName}_${storyTitle}`;
    return sanitizeFilename(raw);
  }

  function loadObsSdk() {
    if (window.OBSWebSocket) return Promise.resolve(window.OBSWebSocket);
    return new Promise((resolve, reject) => {
      const candidates = ['./obs-ws.global.js', '../obs-ws.global.js', '/obs-ws.global.js', 'https://jsdelivr.net'];
      let idx = 0;
      const tryNext = () => {
        if (window.OBSWebSocket) { resolve(window.OBSWebSocket); return; }
        if (idx >= candidates.length) { reject(new Error('無法載入 obs-ws.global.js')); return; }
        const s = document.createElement('script');
        s.src = candidates[idx++];
        s.onload = () => window.OBSWebSocket ? resolve(window.OBSWebSocket) : tryNext();
        s.onerror = () => tryNext();
        document.head.appendChild(s);
      };
      tryNext();
    });
  }

  async function ensureObsConnected(silent = false) {
    if (obsConnected && obs) return true;
    const cfg = getCfg();
    try {
      const OBSCls = await loadObsSdk();
      if (!obs) {
        obs = new OBSCls();
        obs.on('ConnectionClosed', () => { obsConnected = false; isObsRecording = false; updateFloatStatus(); });
      }
      await obs.connect(cfg.wsUrl.trim() || 'ws://127.0.0.1:4455', cfg.wsPwd || undefined);
      obsConnected = true;
      updateFloatStatus();
      if (!silent && typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('✅ OBS 已成功連線！');
      return true;
    } catch (err) {
      obsConnected = false;
      updateFloatStatus();
      if (!silent && typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('⚠️ OBS 連線失敗：' + (err.message || '請檢查 OBS WebSocket'));
      return false;
    }
  }

  async function startObsRecordForTask(taskTag = '') {
    if (isObsRecording) return;
    const ok = await ensureObsConnected(true);
    if (!ok) return;
    const fileName = buildRecordBaseName(taskTag);
    try {
      await obs.call('SetProfileParameter', { parameterCategory: 'Output', parameterName: 'FilenameFormatting', parameterValue: fileName });
      await obs.call('StartRecord');
      isObsRecording = true;
      updateFloatStatus(fileName);
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('🔴 OBS 開始錄製：' + fileName);
    } catch (err) {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('⚠️ OBS 啟動錄製失敗：' + (err.message || ''));
    }
  }

  async function stopObsRecordForTask() {
    if (!isObsRecording || !obsConnected || !obs) return;
    try {
      const res = await obs.call('StopRecord');
      isObsRecording = false;
      updateFloatStatus();
      const savedPath = res && res.outputPath ? res.outputPath.split(/[\\/]/).pop() : '';
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('⏹️ OBS 錄製已保存' + (savedPath ? '：' + savedPath : ''));
    } catch (err) {
      isObsRecording = false;
      updateFloatStatus();
    }
  }
  function updateFloatStatus(recName = '') {
    if (!statusBadge) return;
    if (isObsRecording) {
      statusBadge.textContent = '🔴 REC' + (recName ? ' · ' + recName : '');
      statusBadge.style.background = 'rgba(220, 38, 38, 0.92)';
      if (floatBox) floatBox.style.borderColor = '#EF4444';
    } else if (obsConnected) {
      statusBadge.textContent = '🟢 OBS 就緒';
      statusBadge.style.background = 'rgba(15, 23, 42, 0.72)';
      if (floatBox) floatBox.style.borderColor = '#F59E0B';
    } else {
      statusBadge.textContent = '📹 攝像頭預覽';
      statusBadge.style.background = 'rgba(15, 23, 42, 0.72)';
      if (floatBox) floatBox.style.borderColor = '#F59E0B';
    }
  }

  async function startCameraPreview() {
    if (!videoEl || camStream) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d.kind === 'videoinput');
      const virtualCam = videoInputs.find(d => /iriun|camo|virtual|obs/i.test(d.label));
      const constraints = virtualCam
        ? { video: { deviceId: { exact: virtualCam.deviceId }, width: { ideal: 640 }, height: { ideal: 360 } }, audio: false }
        : { video: { width: { ideal: 640 }, height: { ideal: 360 } }, audio: false };
      camStream = await navigator.mediaDevices.getUserMedia(constraints);
      videoEl.srcObject = camStream;
    } catch (err) {
      if (statusBadge) statusBadge.textContent = '⚠️ 無攝像頭權限';
    }
  }

  function stopCameraPreview() {
    if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
    if (videoEl) videoEl.srcObject = null;
  }

  function syncCameraVisibility() {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('obs_cam_recorder')) return;
    const cfg = getCfg();
    const shouldShow = !tempHiddenByHotkey && (!cfg.onlyInTask || isTaskActive());
    if (shouldShow) {
      createFloatingCamBox();
      if (floatBox) floatBox.style.display = 'block';
      startCameraPreview();
    } else {
      stopCameraPreview();
      if (floatBox) floatBox.style.display = 'none';
    }
  }

  function createFloatingCamBox() {
    if (document.getElementById('obs-cam-float-box')) return;
    let savedRect = null;
    try { savedRect = JSON.parse(localStorage.getItem(BOX_POS_KEY) || 'null'); } catch (e) {}

    const box = document.createElement('div');
    box.id = 'obs-cam-float-box';
    const initW = (savedRect && savedRect.w) ? savedRect.w : 220;
    const initH = (savedRect && savedRect.h) ? savedRect.h : 132;
    box.style.cssText = 'position:fixed;z-index:9600;width:' + initW + 'px;height:' + initH + 'px;min-width:130px;min-height:84px;max-width:90vw;max-height:80vh;border-radius:16px;overflow:hidden;border:2.5px solid #F59E0B;background:#0F172A;box-shadow:0 12px 30px rgba(15,23,42,0.32);touch-action:none;user-select:none;cursor:grab;';

    if (savedRect && typeof savedRect.left === 'number' && typeof savedRect.top === 'number') {
      box.style.left = Math.min(window.innerWidth - 100, Math.max(6, savedRect.left)) + 'px';
      box.style.top = Math.min(window.innerHeight - 70, Math.max(6, savedRect.top)) + 'px';
    } else {
      box.style.right = '14px';
      box.style.bottom = '96px';
    }

    const topBar = document.createElement('div');
    topBar.style.cssText = 'position:absolute;top:0;left:0;right:0;height:28px;z-index:3;display:flex;align-items:center;justify-content:space-between;padding:0 8px;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,0.6),transparent);';

    statusBadge = document.createElement('span');
    statusBadge.style.cssText = 'font-size:11px;font-weight:800;color:#FFFFFF;padding:2px 7px;border-radius:99px;background:rgba(15,23,42,0.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:78%;';
    statusBadge.textContent = '📹 攝像頭預覽';

    const mirrorBtn = document.createElement('button');
    mirrorBtn.type = 'button';
    mirrorBtn.title = '水平翻轉';
    mirrorBtn.textContent = '⇄';
    mirrorBtn.style.cssText = 'pointer-events:auto;border:none;background:rgba(255,255,255,0.25);color:#fff;border-radius:6px;font-size:11px;padding:1px 6px;cursor:pointer;';

    topBar.appendChild(statusBadge);
    topBar.appendChild(mirrorBtn);

    videoEl = document.createElement('video');
    videoEl.id = 'obs-cam-video';
    videoEl.autoplay = true; videoEl.playsInline = true; videoEl.muted = true;
    const cfg = getCfg();
    videoEl.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;transform:' + (cfg.mirror ? 'scaleX(-1)' : 'none') + ';';

    mirrorBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    mirrorBtn.onclick = (e) => {
      e.stopPropagation();
      const nextMirror = !getCfg().mirror;
      saveCfg({ mirror: nextMirror });
      videoEl.style.transform = nextMirror ? 'scaleX(-1)' : 'none';
    };

    box.appendChild(videoEl);
    box.appendChild(topBar);

    // 四周與四角 8 向縮放手柄
    const dirs = [
      { d: 'n',  css: 'top:0;left:12px;right:12px;height:8px;cursor:ns-resize;' },
      { d: 's',  css: 'bottom:0;left:12px;right:12px;height:8px;cursor:ns-resize;' },
      { d: 'w',  css: 'left:0;top:12px;bottom:12px;width:8px;cursor:ew-resize;' },
      { d: 'e',  css: 'right:0;top:12px;bottom:12px;width:8px;cursor:ew-resize;' },
      { d: 'nw', css: 'top:0;left:0;width:14px;height:14px;cursor:nwse-resize;' },
      { d: 'ne', css: 'top:0;right:0;width:14px;height:14px;cursor:nesw-resize;' },
      { d: 'sw', css: 'bottom:0;left:0;width:14px;height:14px;cursor:nesw-resize;' },
      { d: 'se', css: 'bottom:0;right:0;width:16px;height:16px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,rgba(245,158,11,0.9) 54%);' }
    ];
    dirs.forEach(({ d, css }) => {
      const h = document.createElement('div');
      h.dataset.resizeDir = d;
      h.style.cssText = 'position:absolute;z-index:5;' + css;
      box.appendChild(h);
    });

    document.body.appendChild(box);
    floatBox = box;

    const persistBox = () => {
      const r = box.getBoundingClientRect();
      try { localStorage.setItem(BOX_POS_KEY, JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) })); } catch (e) {}
    };

    let action = null, resizeDir = '', startX = 0, startY = 0, origL = 0, origT = 0, origW = 0, origH = 0;

    box.addEventListener('pointerdown', (e) => {
      if (e.target === mirrorBtn) return;
      const r = box.getBoundingClientRect();
      box.style.right = 'auto'; box.style.bottom = 'auto';
      box.style.left = r.left + 'px'; box.style.top = r.top + 'px';
      origL = r.left; origT = r.top; origW = r.width; origH = r.height;
      startX = e.clientX; startY = e.clientY;

      const dir = e.target.dataset && e.target.dataset.resizeDir;
      if (dir) {
        action = 'resize';
        resizeDir = dir;
      } else {
        action = 'move';
        box.style.cursor = 'grabbing';
      }
      box.setPointerCapture(e.pointerId);
    });

    window.addEventListener('pointermove', (e) => {
      if (!action) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const minW = 130, minH = 84, maxW = window.innerWidth * 0.9, maxH = window.innerHeight * 0.8;

      if (action === 'move') {
        box.style.left = Math.max(0, Math.min(window.innerWidth - box.offsetWidth, origL + dx)) + 'px';
        box.style.top = Math.max(0, Math.min(window.innerHeight - box.offsetHeight, origT + dy)) + 'px';
      } else if (action === 'resize') {
        let nextL = origL, nextT = origT, nextW = origW, nextH = origH;
        if (resizeDir.includes('e')) nextW = Math.max(minW, Math.min(maxW, origW + dx));
        if (resizeDir.includes('s')) nextH = Math.max(minH, Math.min(maxH, origH + dy));
        if (resizeDir.includes('w')) {
          const w = Math.max(minW, Math.min(maxW, origW - dx));
          nextL = origL + (origW - w);
          nextW = w;
        }
        if (resizeDir.includes('n')) {
          const h = Math.max(minH, Math.min(maxH, origH - dy));
          nextT = origT + (origH - h);
          nextH = h;
        }
        box.style.left = Math.max(0, nextL) + 'px';
        box.style.top = Math.max(0, nextT) + 'px';
        box.style.width = nextW + 'px';
        box.style.height = nextH + 'px';
      }
    });

    window.addEventListener('pointerup', () => {
      if (action) {
        action = null;
        box.style.cursor = 'grab';
        persistBox();
      }
    });
  }
  function injectObsSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('obs-cam-subopt')) return;
    const btn = body.querySelector("button[onclick*='obs_cam_recorder']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const cfg = getCfg();
    const sub = document.createElement('div');
    sub.id = 'obs-cam-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:7px;';
    sub.innerHTML =
      '<label for="obs-chk-only-task" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0;">' +
        '<input type="checkbox" id="obs-chk-only-task" ' + (cfg.onlyInTask ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" />' +
        '<span>🎥 僅在「自己讀 / 測驗」時開啟攝像頭</span>' +
      '</label>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
        '<span style="font-size:12px;font-weight:bold;color:#78350F;">⌨️ 臨時隱藏/顯示快捷鍵</span>' +
        '<button type="button" id="obs-btn-hotkey" style="padding:3px 10px;border-radius:8px;border:1px solid #F59E0B;background:#FFFFFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">' + (cfg.toggleKey || 'Control') + '</button>' +
      '</div>' +
      '<div style="display:flex;gap:6px;align-items:center;">' +
        '<input id="obs-cfg-url" type="text" value="' + cfg.wsUrl + '" placeholder="ws://127.0.0.1:4455" style="flex:1;padding:5px 8px;border-radius:8px;border:1px solid #FDE68A;font-size:12px;" />' +
        '<input id="obs-cfg-pwd" type="password" value="' + cfg.wsPwd + '" placeholder="OBS密碼(可空)" style="width:92px;padding:5px 8px;border-radius:8px;border:1px solid #FDE68A;font-size:12px;" />' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
        '<span style="font-size:11px;color:#92400E;">🎬 自動保存為「用戶名_故事名」</span>' +
        '<button type="button" id="obs-btn-test-conn" style="padding:4px 10px;border-radius:8px;border:none;background:#F59E0B;color:#fff;font-size:11px;font-weight:bold;cursor:pointer;flex-shrink:0;">🔌 連接 OBS</button>' +
      '</div>';
    row.insertAdjacentElement('afterend', sub);

    sub.querySelector('#obs-chk-only-task').onchange = (e) => {
      saveCfg({ onlyInTask: e.target.checked });
      syncCameraVisibility();
    };
    const hkBtn = sub.querySelector('#obs-btn-hotkey');
    hkBtn.onclick = () => {
      isRecordingHotkey = true;
      hkBtn.textContent = '請按任意鍵...';
      hkBtn.style.background = '#FEF3C7';
    };
    sub.querySelector('#obs-cfg-url').onchange = (e) => saveCfg({ wsUrl: e.target.value.trim() });
    sub.querySelector('#obs-cfg-pwd').onchange = (e) => saveCfg({ wsPwd: e.target.value });
    sub.querySelector('#obs-btn-test-conn').onclick = async () => {
      saveCfg({ wsUrl: sub.querySelector('#obs-cfg-url').value.trim(), wsPwd: sub.querySelector('#obs-cfg-pwd').value });
      await ensureObsConnected(false);
    };
  }

  // 全局快捷鍵監聽（支援單按 Ctrl 等修飾鍵：在 keydown 無組合鍵時觸發，或設置新快捷鍵）
  let modKeyClean = false;
  window.addEventListener('keydown', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('obs_cam_recorder')) return;
    if (isRecordingHotkey) {
      e.preventDefault();
      isRecordingHotkey = false;
      const keyName = e.key === ' ' ? 'Space' : e.key;
      saveCfg({ toggleKey: keyName });
      const hkBtn = document.getElementById('obs-btn-hotkey');
      if (hkBtn) { hkBtn.textContent = keyName; hkBtn.style.background = '#FFFFFF'; }
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) CustomUI.showToast('⌨️ 攝像頭快捷鍵已設為：' + keyName);
      return;
    }
    const targetKey = getCfg().toggleKey || 'Control';
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(targetKey)) {
      modKeyClean = (e.key === targetKey);
    } else if (e.key.toLowerCase() === targetKey.toLowerCase() && !e.repeat) {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      tempHiddenByHotkey = !tempHiddenByHotkey;
      syncCameraVisibility();
    }
  }, true);

  window.addEventListener('keyup', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('obs_cam_recorder')) return;
    const targetKey = getCfg().toggleKey || 'Control';
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(targetKey) && e.key === targetKey && modKeyClean) {
      modKeyClean = false;
      tempHiddenByHotkey = !tempHiddenByHotkey;
      syncCameraVisibility();
    }
  }, true);

  document.addEventListener('click', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('obs_cam_recorder')) return;
    const readBtn = e.target.closest('#btn-read-along');
    if (readBtn) {
      setTimeout(() => {
        syncCameraVisibility();
        if (typeof isReadingAlong !== 'undefined' && isReadingAlong) startObsRecordForTask('朗讀');
        else if (isObsRecording) stopObsRecordForTask();
      }, 120);
      return;
    }
    const quizBtn = e.target.closest('#btn-story-quiz');
    if (quizBtn) {
      setTimeout(() => {
        syncCameraVisibility();
        const dock = document.getElementById('quiz-exam-dock');
        if (dock && !isObsRecording) startObsRecordForTask('測驗');
        else if (!dock && isObsRecording) stopObsRecordForTask();
      }, 120);
      return;
    }
    if (e.target.closest('#qz-btn-submit, #qz-btn-done, #qz-btn-exit, #btn-back')) {
      setTimeout(() => {
        syncCameraVisibility();
        if (!isTaskActive() && isObsRecording) stopObsRecordForTask();
      }, 150);
    }
  }, true);

  return {
    mount: () => {
      tempHiddenByHotkey = false;
      injectObsSubSettings();
      syncCameraVisibility();
      if (getCfg().autoConnect) ensureObsConnected(true);
    },
    unmount: () => {
      if (isObsRecording) stopObsRecordForTask();
      stopCameraPreview();
      document.querySelectorAll('#obs-cam-float-box').forEach(el => {
        const v = el.querySelector('video');
        if (v && v.srcObject) {
          try { v.srcObject.getTracks().forEach(t => t.stop()); } catch (e) {}
          v.srcObject = null;
        }
        el.remove();
      });
      floatBox = null; videoEl = null; statusBadge = null;
      const sub = document.getElementById('obs-cam-subopt');
      if (sub) sub.remove();
    },
    onSettingsRender: () => { injectObsSubSettings(); },
    onStoryComplete: () => {
      if (isObsRecording) stopObsRecordForTask();
      setTimeout(syncCameraVisibility, 500);
    }
  };
})());
