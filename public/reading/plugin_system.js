const PluginManager = (() => {
  const STATE_KEY = 'reading_plugins_enabled_v1';
  let enabledMap = {};
  try { enabledMap = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}
  ['quiz_exam', 'story_progression', 'handwriting_practice'].forEach(pid => {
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
          renderSettingsSection();
          if (!silent) getContext().showToast(`⚠️ 插件「${getTitle(entry.meta)}」載入失敗`);
          throw err;
        });
      }
      await entry.loadingPromise;
    } else if (entry.instance && typeof entry.instance.mount === 'function') {
      entry.instance.mount(getContext());
    }
    renderSettingsSection();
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
    renderSettingsSection();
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
        renderSettingsSection();
      };
    }
    notifyHook('onSettingsRender');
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
