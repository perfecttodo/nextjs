const PluginManager = (() => {

  // ==================== 測驗母子插件樹狀聚合與參數折疊優化 ====================
  function organizeQuizPluginTree() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;

    const parentBtn = body.querySelector("button[onclick*=\"'quiz_exam'\"]");
    const parentRow = parentBtn ? parentBtn.closest('.setting-row') : null;
    if (!parentRow) return;

    const childIds = ['quiz_fill_blank', 'handwriting_practice', 'quiz_audio_match'];
    const childRows = [];
    childIds.forEach(cid => {
      const btn = body.querySelector(`button[onclick*="'${cid}'"]`);
      const r = btn ? btn.closest('.setting-row') : null;
      if (r) childRows.push({ id: cid, row: r, btn });
    });
    if (childRows.length === 0) return;

    const parentOn = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled('quiz_exam') : true;
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk'; const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk'; const lang = vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    const t = (hk, cn, en) => lang === 'en' ? en : (lang === 'cn' ? cn : hk);

    // 建立樹狀子插件容器
    let treeBox = document.getElementById('quiz-children-tree-box');
    if (!treeBox) {
      treeBox = document.createElement('div');
      treeBox.id = 'quiz-children-tree-box';
      parentRow.insertAdjacentElement('afterend', treeBox);
    }

    treeBox.style.cssText = [
      'margin: -4px 0 12px 14px',
      'padding: 8px 10px',
      'border-left: 3px solid ' + (parentOn ? '#F59E0B' : '#CBD5E1'),
      'border-radius: 0 12px 12px 0',
      'background: ' + (parentOn ? '#FFFBEB' : '#F8FAFC'),
      'opacity: ' + (parentOn ? '1' : '0.58'),
      'display: flex',
      'flex-direction: column',
      'gap: 6px',
      'transition: all 0.2s ease'
    ].join(';');

    let headerHint = treeBox.querySelector('.qz-tree-hdr');
    if (!headerHint) {
      headerHint = document.createElement('div');
      headerHint.className = 'qz-tree-hdr';
      treeBox.appendChild(headerHint);
    }
    const enabledCnt = childRows.filter(c => PluginManager.isEnabled && PluginManager.isEnabled(c.id)).length;
    headerHint.style.cssText = 'font-size:11px;font-weight:800;color:' + (parentOn ? '#B45309' : '#64748B') + ';display:flex;justify-content:space-between;align-items:center;padding-bottom:2px;';
    headerHint.innerHTML = '<span>↳ ' + t('測驗子項目（自由選順序，全部完成即過關）', '测验子项目（自由选顺序，全部完成即过关）', 'Quiz Sub-Modules (Any order, complete all)') + '</span>' +
      '<span style="background:' + (parentOn ? '#FEF3C7' : '#E2E8F0') + ';padding:1px 7px;border-radius:99px;">' + (parentOn ? (enabledCnt + '/' + childRows.length + ' ' + t('啟用', '启用', 'On')) : t('隨總開關暫停', '随总开关暂停', 'Paused')) + '</span>';

    childRows.forEach(({ id, row }) => {
      // 樣式緊湊化：縮減子插件卡片內距並接入樹狀容器
      row.style.margin = '0';
      row.style.padding = '8px 10px';
      row.style.borderRadius = '10px';
      row.style.background = '#FFFFFF';
      row.style.border = '1px solid ' + (parentOn ? '#FDE68A' : '#E2E8F0');
      row.style.pointerEvents = parentOn ? 'auto' : 'none';
      treeBox.appendChild(row);

      // 檢查該子插件是否有對應的 subopt 參數面板（如 quiz-plugin-subopt / hw-plugin-subopt），若有則加上折疊按鈕
      const subId = id === 'quiz_fill_blank' ? 'quiz-plugin-subopt' : (id === 'handwriting_practice' ? 'hw-plugin-subopt' : 'qam-plugin-subopt');
      const subEl = document.getElementById(subId);
      if (subEl) {
        subEl.style.margin = '2px 0 2px 0';
        treeBox.appendChild(subEl);

        let gearBtn = row.querySelector('.qz-sub-gear');
        if (!gearBtn) {
          gearBtn = document.createElement('button');
          gearBtn.type = 'button';
          gearBtn.className = 'qz-sub-gear';
          gearBtn.style.cssText = 'margin-right:6px;padding:3px 8px;border-radius:8px;border:1px solid #FDE68A;background:#FFFBEB;color:#B45309;font-size:11px;font-weight:800;cursor:pointer;';
          const toggleBtn = row.querySelector('button[onclick]');
          if (toggleBtn) toggleBtn.parentNode.insertBefore(gearBtn, toggleBtn);
        }
        const isExpanded = subEl.dataset.expanded === '1';
        subEl.style.display = (parentOn && isExpanded) ? 'flex' : 'none';
        gearBtn.textContent = isExpanded ? t('▲ 收起', '▲ 收起', '▲ Hide') : t('⚙️ 參數', '⚙️ 参数', '⚙️ Options');
        gearBtn.onclick = (e) => {
          e.stopPropagation();
          const next = subEl.dataset.expanded !== '1';
          subEl.dataset.expanded = next ? '1' : '0';
          subEl.style.display = next ? 'flex' : 'none';
          gearBtn.textContent = next ? t('▲ 收起', '▲ 收起', '▲ Hide') : t('⚙️ 參數', '⚙️ 参数', '⚙️ Options');
        };
      }
    });
  }
  const STATE_KEY = 'reading_plugins_enabled_v1';
  let enabledMap = {};
  try { enabledMap = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}
  ['quiz_exam', 'story_progression', 'quiz_fill_blank', 'handwriting_practice', 'quiz_audio_match'].forEach(pid => {
    if (enabledMap[pid] === undefined && localStorage.getItem('reading_plugin_user_off_' + pid) !== '1') {
      enabledMap[pid] = true;
    }
  });

  // 兼容舊版 localStorage 狀態遷移
  if (localStorage.getItem('reading_watermark') === 'true' && enabledMap.watermark === undefined) {
    enabledMap.watermark = true;
  }
  try {
    const oldGd = JSON.parse(localStorage.getItem('reading_gdrive_cfg_v1') || '{}');
    if (oldGd.enabled && enabledMap.gdrive === undefined) enabledMap.gdrive = true;
  } catch (e) {}

  const registry = new Map(); // id -> { meta, instance, loaded, loadingPromise }

  function saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(enabledMap));
  }

  function registerMeta(meta) {
    if (registry.has(meta.id)) return;
    registry.set(meta.id, { meta, instance: null, loaded: false, loadingPromise: null });
    if (enabledMap[meta.id]) {
      enable(meta.id, true);
    }
  }

  function define(id, pluginImpl) {
    const entry = registry.get(id);
    if (!entry) return;
    entry.instance = pluginImpl;
    entry.loaded = true;
    if (enabledMap[id] && typeof pluginImpl.mount === 'function') {
      pluginImpl.mount(getContext());
    }
  }

  function getContext() {
  

  return {
      getSlot: (name) => document.querySelector(`[data-plugin-slot="${name}"]`),
      showToast: (msg, ms) => typeof CustomUI !== 'undefined' && CustomUI.showToast(msg, ms),
      showPrompt: (opts) => typeof CustomUI !== 'undefined' ? CustomUI.showPrompt(opts) : Promise.resolve(null),
      getLangKey: () => {
        if (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx)?.id === 'en') return 'en';
        if (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') return SCRIPT_PREFS.at(scriptIdx)?.id || 'hk';
        return 'hk';
      }
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src + (src.includes('?') ? '&_t=' : '?v=') + Date.now();
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function enable(id, silent = false) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = true;
    saveState();

    if (!entry.loaded) {
      if (!entry.loadingPromise) {
        entry.loadingPromise = loadScript(entry.meta.src).catch((err) => {
          entry.loadingPromise = null;
          enabledMap[id] = false;
          saveState();
          renderSettingsSection(); setTimeout(organizeQuizPluginTree, 10);
          if (!silent) getContext().showToast(`⚠️ 插件「${getTitle(entry.meta)}」載入失敗`);
          throw err;
        });
      }
      await entry.loadingPromise;
    } else if (entry.instance && typeof entry.instance.mount === 'function') {
      entry.instance.mount(getContext());
    }
    renderSettingsSection(); setTimeout(organizeQuizPluginTree, 10);
    if (!silent) getContext().showToast(`✅ 已啟用插件：${getTitle(entry.meta)}`);
  }

  function disable(id) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = false;
    saveState();
    if (entry.loaded && entry.instance && typeof entry.instance.unmount === 'function') {
      entry.instance.unmount(getContext());
    }
    renderSettingsSection(); setTimeout(organizeQuizPluginTree, 10);
    getContext().showToast(`⏹️ 已停用插件：${getTitle(entry.meta)}`);
  }

  function toggle(id) {
    if (enabledMap[id]) disable(id);
    else enable(id);
  }

  function getTitle(meta) {
    const lang = getContext().getLangKey();
    return (meta.titles && meta.titles[lang]) || meta.titles?.hk || meta.id;
  }

  function getDesc(meta) {
    const lang = getContext().getLangKey();
    return (meta.descs && meta.descs[lang]) || meta.descs?.hk || '';
  }

    let advSettingsExpanded = localStorage.getItem('reading_adv_settings_open') === 'true';

  function renderSettingsSection() {
    const host = document.getElementById('plugin-settings-container');
    if (!host) return;
    const lang = getContext().getLangKey();
    const headerTxt = lang === 'en' ? '⚙️ Advanced Settings' : (lang === 'cn' ? '⚙️ 高级设置' : '⚙️ 高級設定');
    const toggleTxt = advSettingsExpanded
      ? (lang === 'en' ? 'Hide ▲' : '收起 ▲')
      : (lang === 'en' ? 'Expand ▼' : (lang === 'cn' ? '展开 ▼' : '展開 ▼'));

    let html = `<div style="margin-top:14px;padding-top:12px;border-top:2px dashed #FDE68A;text-align:left;">
      <div id="adv-settings-toggle-hdr" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;user-select:none;padding:4px 0;">
        <span style="font-size:15px;font-weight:900;color:#78350F;">${headerTxt}</span>
        <span style="font-size:12px;color:#92400E;font-weight:bold;padding:2px 8px;border-radius:99px;background:#FEF3C7;">${toggleTxt}</span>
      </div>
      <div id="adv-settings-body" style="display:${advSettingsExpanded ? 'block' : 'none'};margin-top:8px;">`;

    for (const [id, entry] of registry.entries()) {
      const on = !!enabledMap[id];
      const btnTxt = on ? (lang === 'en' ? 'Enabled' : (lang === 'cn' ? '已启用' : '已啟用')) : (lang === 'en' ? 'Enable' : (lang === 'cn' ? '启用' : '啟用'));
      html += `
        <div class="setting-row" style="align-items:center;gap:10px;padding:8px 0;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:15px;font-weight:800;color:#1E293B;">${getTitle(entry.meta)}</div>
            <div style="font-size:12px;color:#92400E;line-height:1.4;">${getDesc(entry.meta)}</div>
          </div>
          <button type="button" class="btn-speed" style="flex-shrink:0;background:${on ? '#0284C7' : '#FEF3C7'};color:${on ? '#FFF' : '#92400E'};border-color:${on ? '#0284C7' : '#CBD5E1'};" onclick="PluginManager.toggle('${id}')">${btnTxt}</button>
        </div>`;
    }
    html += `</div></div>`;
    host.innerHTML = html;

    const hdr = document.getElementById('adv-settings-toggle-hdr');
    if (hdr) {
      hdr.onclick = () => {
        advSettingsExpanded = !advSettingsExpanded;
        localStorage.setItem('reading_adv_settings_open', advSettingsExpanded ? 'true' : 'false');
        renderSettingsSection(); setTimeout(organizeQuizPluginTree, 10);
      };
    }
    notifyHook('onSettingsRender'); setTimeout(organizeQuizPluginTree, 10);
  }

  function notifyHook(hookName, payload) {
    for (const [id, entry] of registry.entries()) {
      if (enabledMap[id] && entry.loaded && entry.instance && typeof entry.instance[hookName] === 'function') {
        entry.instance[hookName](payload, getContext());
      }
    }
  }

  return { registerMeta, define, enable, disable, toggle, isEnabled: (id) => !!enabledMap[id], renderSettingsSection, notifyHook };
})();
