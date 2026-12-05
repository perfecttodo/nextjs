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
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  // 從當前故事抽取核心漢字詞組（供 /word/index.html?w=詞1,詞2 參數使用）
  function extractStoryWords(maxGroups = 3, preferredWords = []) {
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (!cur) return [];
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    if (vId === 'en') return [];

    const groups = [], seen = new Set();
    const pushWord = (raw) => {
      if (!raw) return;
      const clean = String(raw).replace(/[^\u4e00-\u9fa5]/g, '');
      if (clean.length >= 1 && clean.length <= 4 && !seen.has(clean)) {
        seen.add(clean);
        groups.push(clean);
      }
    };

    if (Array.isArray(preferredWords)) preferredWords.forEach(pushWord);
    const track = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : (cur.tracks && (cur.tracks[vId] || cur.tracks.hk));
    if (track && Array.isArray(track.tokens)) {
      track.tokens.forEach(tk => { if (tk && !tk.isPunct) pushWord(tk.text || tk.word || ''); });
    }
    return groups.slice(0, Math.max(1, maxGroups));
  }

  window.openHandwritingStep = function openHandwritingStep(opts = {}) {
    const onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;
    const onCancel = typeof opts.onCancel === 'function' ? opts.onCancel : null;
    const words = extractStoryWords(getCfg().wordCount || 3, opts.preferredWords || []);

    if (words.length === 0) {
      if (onComplete) onComplete();
      return;
    }

    const wParam = encodeURIComponent(words.join(','));
    const iframeUrl = `/word/index.html?w=${wParam}`;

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
      </div>
    `;
    modal.classList.remove('hidden');

    let finished = false;
    let bc = null;

    const cleanup = () => {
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

    // 情況 A：監聽 iframe postMessage 完成事件
    const onMessage = (event) => {
      const data = event && event.data;
      if (data && data.type === 'WORD_PRACTICE_COMPLETED') {
        handleCompleted(data);
      }
    };
    window.addEventListener('message', onMessage);

    // 情況 B：同步監聽 BroadcastChannel 雙保險
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('word_practice_channel');
        bc.onmessage = (event) => {
          const data = event && event.data;
          if (data && data.type === 'WORD_PRACTICE_COMPLETED') {
            handleCompleted(data);
          }
        };
      } catch (e) {}
    }

    modal.querySelector('#hw-iframe-close').onclick = async () => {
      if (finished) { cleanup(); return; }
      let okToClose = true;
      if (typeof CustomUI !== 'undefined' && CustomUI.showConfirm) {
        okToClose = await CustomUI.showConfirm({
          title: t('✍️ 寫字練習尚未完成', '✍️ 写字练习尚未完成', '✍️ Practice Not Finished'),
          desc: t('寫完所有詞組才會自動標記為完成喔！確定要暫時關閉視窗嗎？', '写完所有词组才会自动标记为完成哦！确定要暂时关闭窗口吗？', 'Complete all words to pass this step. Close window anyway?'),
          okText: t('暫時關閉', '暂时关闭', 'Close')
        });
      }
      if (!okToClose) return;
      cleanup();
      if (onCancel) onCancel();
    };
  };

  function injectSubSettings() {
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
      '<div style="font-size:11px;color:#92400E;">💡 ' + t('調用 /word/index.html 進行筆順手寫闖關，與「詞彙填空」可自由選擇順序，兩項皆完成即通關！', '调用 /word/index.html 进行笔顺手写闯关，与「词汇填空」可自由选择顺序，两项皆完成即通关！', 'Embeds /word/index.html for stroke practice alongside Fill-in quiz.') + '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:bold;color:#78350F;"><span>' + t('每次手寫詞組數量：', '每次手写词组数量：', 'Word groups per test:') + '</span><div style="display:flex;gap:4px;">' +
      [2, 3, 4].map(n => `<button type="button" data-hw-cnt="${n}" style="padding:3px 10px;border-radius:8px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${cfg.wordCount === n ? '#D97706' : '#FDE68A'};background:${cfg.wordCount === n ? '#F59E0B' : '#FFF'};color:${cfg.wordCount === n ? '#FFF' : '#78350F'};">${n} 組</button>`).join('') +
      '</div></div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-hw-cnt]').forEach(b => { b.onclick = () => { saveCfg({ wordCount: Number(b.dataset.hwCnt) }); injectSubSettings(); }; });
  }

  return {
    mount: () => injectSubSettings(),
    unmount: () => { document.getElementById(SUB_ID)?.remove(); document.getElementById(MODAL_ID)?.remove(); },
    onSettingsRender: () => injectSubSettings(),
    onLangChange: () => injectSubSettings()
  };
})());
