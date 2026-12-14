PluginManager.define('handwriting_practice', (() => {
  'use strict';

  const MODAL_ID = 'modal-handwriting-iframe';
  const SUB_ID = 'hw-plugin-subopt';
  const CFG_KEY = 'reading_hw_plugin_cfg_v1';

  let cfgCache = null;
  function getCfg() {
    if (!cfgCache) {
      try { cfgCache = Object.assign({ wordCount: 3 }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
      catch (e) { cfgCache = { wordCount: 3 }; }
    }
    return cfgCache;
  }
  function saveCfg(patch) {
    cfgCache = Object.assign({}, getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfgCache)); } catch (e) {}
    return cfgCache;
  }

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function resolveWordLang(vId) {
    if (vId === 'cn') return 'zh-CN';
    if (vId === 'tw') return 'zh-TW';
    return 'zh-HK';
  }

  function extractStoryWordsWithAudio(maxGroups = 3, preferredWords = []) {
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (!cur) return { words: [], lang: 'zh-HK', audioBase: ((window.APP_BASE || './') + 'assets/words/'), audioMap: {} };
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if ((window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en')) return { words: [], lang: 'en-US', audioBase: ((window.APP_BASE || './') + 'assets/words/'), audioMap: {} };

    const lang = resolveWordLang(vId);
    const track = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : (cur.tracks && (cur.tracks[vId] || cur.tracks.hk));
    const tokens = (track && Array.isArray(track.tokens)) ? track.tokens : [];
    const sKey = 'text_' + sId;

    // 建立「詞組 -> 純檔名」對照表（優先匹配詞組級音頻，供 audioMode=group 使用）
    const groupAudioLookup = {};
    tokens.forEach(tk => {
      if (!tk || tk.isPunct || !tk.wordAudio) return;
      const rawWaPath = String(tk.wordAudio).split('?')[0];
      const fileName = rawWaPath.includes('assets/words/') ? rawWaPath.split('assets/words/').pop() : rawWaPath.replace(/^\.\/|^\//, '');
      if (!fileName) return;
      const disp = String(tk[sKey] || tk.text || '').replace(/[^\u4e00-\u9fa5]/g, '');
      const raw = String(tk.text || '').replace(/[^\u4e00-\u9fa5]/g, '');
      if (disp && !groupAudioLookup[disp]) groupAudioLookup[disp] = fileName;
      if (raw && !groupAudioLookup[raw]) groupAudioLookup[raw] = fileName;
    });

    const groups = [], seen = new Set();
    const pushWord = (raw) => {
      if (!raw) return;
      const clean = String(raw).replace(/[^\u4e00-\u9fa5]/g, '');
      if (clean.length >= 1 && clean.length <= 4 && !seen.has(clean)) {
        seen.add(clean);
        groups.push(clean);
      }
    };

    tokens.forEach(tk => {
      if (tk && !tk.isPunct) pushWord(tk[sKey] || tk.text || tk.word || '');
    });
    if (Array.isArray(preferredWords)) preferredWords.forEach(pushWord);

    const shuffle = (arr) => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const count = Math.max(1, maxGroups);
    const histKey = `reading_hw_seen_${cur.id || 'def'}_${vId}_${sId}`;
    let seenList = [];
    try { seenList = JSON.parse(localStorage.getItem(histKey) || '[]'); } catch (e) {}
    const seenSet = new Set(Array.isArray(seenList) ? seenList : []);

    let unseen = groups.filter(w => !seenSet.has(w));
    let pickedWords = [];
    if (unseen.length >= count) {
      pickedWords = shuffle(unseen).slice(0, count);
    } else {
      const restPool = shuffle(groups.filter(w => !unseen.includes(w)));
      pickedWords = [...shuffle(unseen), ...restPool].slice(0, count);
      seenSet.clear();
    }
    pickedWords.forEach(w => seenSet.add(w));
    try { localStorage.setItem(histKey, JSON.stringify(Array.from(seenSet))); } catch (e) {}
    const audioMap = {};
    pickedWords.forEach(w => {
      if (groupAudioLookup[w]) {
        audioMap[w] = groupAudioLookup[w];
      }
    });

    return { words: pickedWords, lang, audioBase: ((window.APP_BASE || './') + 'assets/words/'), audioMap };
  }

  let hwActive = false;

  function launchHandwriting(ctx = {}) {
    const onComplete = typeof ctx.onComplete === 'function' ? ctx.onComplete : null;
    const onCancel = typeof ctx.onCancel === 'function' ? ctx.onCancel : null;
    const { words, lang, audioBase, audioMap } = extractStoryWordsWithAudio(getCfg().wordCount || 3, ctx.preferredWords || []);

    if (words.length === 0) {
      if (onComplete) onComplete();
      return;
    }

    const params = new URLSearchParams();
    params.set('w', words.join(','));
    params.set('lang', lang);
    params.set('audioMode', 'group');
    params.set('audioBase', audioBase);
    if (Object.keys(audioMap).length > 0) {
      params.set('audio', JSON.stringify(audioMap));
    }
    const iframeUrl = `../word/index.html?${params.toString()}`;
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'modal-backdrop';
      document.body.appendChild(modal);
    }
    modal.style.cssText = 'align-items:flex-start !important;justify-content:center;padding:max(6px, env(safe-area-inset-top)) 6px max(6px, env(safe-area-inset-bottom)) 6px !important;overflow:hidden;';

    modal.innerHTML = `
      <div class="modal-card" style="width:98vw;max-width:580px;height:94vh;height:94dvh;max-height:94dvh;margin-top:0 !important;padding:8px 10px 10px 10px;display:flex;flex-direction:column;gap:6px;text-align:center;box-sizing:border-box;">
        <div style="width:100%;display:flex;justify-content:space-between;align-items:center;flex-shrink:0;min-height:32px;">
          <h3 style="margin:0;font-size:15px;color:#92400E;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">✍️ ${t('漢字筆順手寫練習', '汉字笔顺手写练习', 'Stroke Order Handwriting')} <span style="font-size:12px;color:#B45309;font-weight:normal;">(${words.join(' · ')})</span></h3>
          <button type="button" id="hw-iframe-close" class="btn-close-circle" style="width:30px;height:30px;font-size:14px;flex-shrink:0;">✕</button>
        </div>
        <iframe id="hw-practice-frame" src="${iframeUrl}" style="flex:1;min-height:0;width:100%;border:1.5px solid #FDE68A;border-radius:12px;background:#f9f9f9;" allow="autoplay"></iframe>
      </div>`;
    modal.classList.remove('hidden');
    hwActive = true;

    const frameEl = modal.querySelector('#hw-practice-frame');
    if (frameEl) {
      frameEl.onload = () => {
        try {
          frameEl.contentWindow?.postMessage({
            type: 'SET_WORD_AUDIO',
            lang,
            audioMode: 'group',
            audioBase,
            audioMap
          }, '*');
        } catch (e) {}
      };
    }

    let finished = false, bc = null;
    const cleanup = () => {
      hwActive = false;
      window.removeEventListener('message', onMessage);
      if (bc) { try { bc.close(); } catch (e) {} bc = null; }
      const frame = modal.querySelector('#hw-practice-frame');
      if (frame) frame.src = 'about:blank';
      modal.classList.add('hidden');
    };

    const handleCompleted = (payload) => {
      if (finished) return;
      finished = true;
      cleanup();
      try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('unlock_step', true); } catch (e) {}
      if (onComplete) onComplete(payload);
    };

    const onMessage = (e) => { if (e?.data?.type === 'WORD_PRACTICE_COMPLETED') handleCompleted(e.data); };
    window.addEventListener('message', onMessage);

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('word_practice_channel');
        bc.onmessage = (e) => { if (e?.data?.type === 'WORD_PRACTICE_COMPLETED') handleCompleted(e.data); };
      } catch (e) {}
    }

    modal.querySelector('#hw-iframe-close').onclick = async () => {
      if (finished) { cleanup(); return; }
      let ok = true;
      if (typeof CustomUI !== 'undefined' && CustomUI.showConfirm) {
        ok = await CustomUI.showConfirm({
          title: t('✍️ 寫字練習尚未完成', '✍️ 写字练习尚未完成', '✍️ Practice Not Finished'),
          desc: t('寫完所有詞組才會自動標記為完成喔！確定要暫時關閉視窗嗎？', '写完所有词组才会自动标记为完成哦！确定要暂时关闭窗口吗？', 'Complete all words to pass this step. Close anyway?'),
          okText: t('暫時關閉', '暂时关闭', 'Close')
        });
      }
      if (!ok) return;
      cleanup();
      if (onCancel) onCancel();
    };
  }

  window.openHandwritingStep = launchHandwriting;

  // 向測驗子插件註冊中心註冊「✍️ 筆順寫字」子任務
  function registerToQuizHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') return;
    window.QuizTaskRegistry.registerTask({
      id: 'handwriting',
      pluginId: 'handwriting_practice',
      order: 20,
      icon: '✍️',
      labels: { hk: '筆順寫字', cn: '笔顺写字', en: 'Handwriting' },
      isAvailable: () => {
        const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
        return vId !== 'en' && extractStoryWordsWithAudio(1).words.length > 0;
      },
      isInProgress: () => hwActive,
      start: (ctx) => launchHandwriting(ctx)
    });
  }

  window.addEventListener('reading:quiz-registry-ready', registerToQuizHub);
  registerToQuizHub();

  function injectSubSettings() { return;
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_ID)?.remove();
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('handwriting_practice')) return;
    const row = body.querySelector("button[onclick*='handwriting_practice']")?.closest('.setting-row');
    if (!row) return;
    const cfg = getCfg();
    const sub = document.createElement('div');
    sub.id = SUB_ID;
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:9px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';
    sub.innerHTML =
      '<div style="font-size:11px;color:#92400E;">💡 ' + t('作為「📝 測驗」的可擴展子插件，與「詞彙填空」及其他測驗項並排顯示，可自由選擇順序，全部完成即通關！', '作为「📝 测验」的可扩展子插件，与「词汇填空」及其他测验项并排显示，可自由选择顺序，全部完成即通关！', 'Modular Quiz Sub-Plugin: appears alongside Fill-in & future quiz modules.') + '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:bold;color:#78350F;"><span>' + t('每次手寫詞組數量：', '每次手写词组数量：', 'Word groups per test:') + '</span><div style="display:flex;gap:4px;">' +
      [2, 3, 4].map(n => `<button type="button" data-hw-cnt="${n}" style="padding:3px 10px;border-radius:8px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${cfg.wordCount === n ? '#D97706' : '#FDE68A'};background:${cfg.wordCount === n ? '#F59E0B' : '#FFF'};color:${cfg.wordCount === n ? '#FFF' : '#78350F'};">${n} 組</button>`).join('') +
      '</div></div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-hw-cnt]').forEach(b => { b.onclick = () => { saveCfg({ wordCount: Number(b.dataset.hwCnt) }); injectSubSettings(); }; });
  }

    const settingsSchema = [{
    key: 'wordCount',
    type: 'segmented',
    get: () => { try { return String(JSON.parse(localStorage.getItem('reading_hw_plugin_cfg_v1') || '{}').wordCount || 3); } catch { return '3'; } },
    set: (v) => { try { localStorage.setItem('reading_hw_plugin_cfg_v1', JSON.stringify({ wordCount: Number(v) })); } catch {} },
    options: [
      { value: '2', labels: { hk: '2組', cn: '2组', en: '2G' } },
      { value: '3', labels: { hk: '3組', cn: '3组', en: '3G' } },
      { value: '4', labels: { hk: '4組', cn: '4组', en: '4G' } }
    ]
  }];
  return {
    settings: settingsSchema,
    mount: () => { registerToQuizHub(); injectSubSettings(); },
    unmount: () => {
      if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask('handwriting');
      document.getElementById(SUB_ID)?.remove();
      document.getElementById(MODAL_ID)?.remove();
    },
    onSettingsRender: () => injectSubSettings(),
    onLangChange: () => injectSubSettings()
  };
})());
