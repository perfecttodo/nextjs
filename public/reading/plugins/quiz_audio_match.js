PluginManager.define('quiz_audio_match', (() => {
  'use strict';

  const MODAL_ID = 'modal-quiz-audio-match';
  const SUB_ID = 'qam-plugin-subopt';
  const CFG_KEY = 'reading_qam_cfg_v1';

  let cfgCache = null;
  function getCfg() {
    if (!cfgCache) {
      try { cfgCache = Object.assign({ qCount: 3 }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
      catch (e) { cfgCache = { qCount: 3 }; }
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

  function extractPoolFromStory() {
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (!cur) return [];
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const track = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : (cur.tracks && (cur.tracks[vId] || cur.tracks.hk));
    if (!track || !Array.isArray(track.tokens)) return [];

    const map = new Map();
    track.tokens.forEach(tk => {
      if (!tk || tk.isPunct) return;
      const word = String(tk.text || tk.word || '').trim();
      const isEn = /^[A-Za-z'-]+$/.test(word);
      const valid = isEn ? (word.length >= 2) : (word.length >= 1 && word.length <= 4 && /[\u4e00-\u9fa5]/.test(word));
      if (valid && !map.has(word)) {
        map.set(word, { word, wordAudio: tk.wordAudio || '', isEn });
      }
    });
    return Array.from(map.values());
  }

  let curAudio = null;
  function speakTarget(item) {
    if (!item) return;
    if (curAudio) { try { curAudio.pause(); } catch (e) {} }
    if (item.wordAudio) {
      curAudio = new Audio(item.wordAudio);
      curAudio.play().catch(() => fallbackTTS(item.word));
      return;
    }
    fallbackTTS(item.word);
  }

  function fallbackTTS(text) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    u.lang = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW'));
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }

  let qamInProgress = false;
  function startAudioMatch(ctx = {}) {
    const onComplete = typeof ctx.onComplete === 'function' ? ctx.onComplete : null;
    const onCancel = typeof ctx.onCancel === 'function' ? ctx.onCancel : null;
    const pool = extractPoolFromStory();

    if (pool.length < 2) {
      if (onComplete) onComplete();
      return;
    }

    const totalQ = Math.min(getCfg().qCount || 3, pool.length);
    const shuffle = (arr) => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const vIdNow = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const histKey = `reading_qam_seen_${curSt?.id || 'def'}_${vIdNow}`;
    let seenArr = [];
    try { seenArr = JSON.parse(localStorage.getItem(histKey) || '[]'); } catch (e) {}
    const seenSet = new Set(Array.isArray(seenArr) ? seenArr : []);

    const unseen = pool.filter(x => !seenSet.has(x.word));
    let targets = [];
    if (unseen.length >= totalQ) {
      targets = shuffle(unseen).slice(0, totalQ);
    } else {
      const rest = shuffle(pool.filter(x => !unseen.some(u => u.word === x.word)));
      targets = [...shuffle(unseen), ...rest].slice(0, totalQ);
      seenSet.clear();
    }
    targets.forEach(x => seenSet.add(x.word));
    try { localStorage.setItem(histKey, JSON.stringify(Array.from(seenSet))); } catch (e) {}

    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'modal-backdrop';
      document.body.appendChild(modal);
    }
    modal.style.zIndex = '10500';

    let qIdx = 0;
    let answeredAny = false;
    let locked = false;

    function renderQuestion() {
      setTimeout(() => window.QuizBigFontHelper?.attach(document.getElementById(MODAL_ID)), 0);
      const target = targets[qIdx];
      const distractors = pool.filter(x => x.word !== target.word).sort(() => Math.random() - 0.5).slice(0, 3);
      const options = [target, ...distractors].sort(() => Math.random() - 0.5);

      modal.innerHTML = `
        <div class="modal-card" style="max-width:440px;padding:18px;border-radius:22px;border:2.5px solid #FDE68A;background:#FFFDF7;display:flex;flex-direction:column;gap:14px;text-align:center;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:13px;font-weight:900;color:#B45309;background:#FEF3C7;padding:4px 10px;border-radius:99px;">🎧 ${t('聽音辨字詞', '听音辨字词', 'Listen & Match')} (${qIdx + 1}/${totalQ})</span>
            <button type="button" id="qam-close" class="btn-close-circle">✕</button>
          </div>
          <div style="padding:14px 10px;background:#FFFBEB;border:2px dashed #F59E0B;border-radius:16px;display:flex;flex-direction:column;align-items:center;gap:8px;">
            <button type="button" id="qam-replay" style="width:68px;height:68px;border-radius:99px;border:none;background:linear-gradient(135deg,#F59E0B,#EA580C);color:#fff;font-size:30px;cursor:pointer;box-shadow:0 6px 16px rgba(245,158,11,0.35);">🔊</button>
            <div style="font-size:13px;font-weight:800;color:#92400E;">${t('點擊喇叭重聽讀音，選出正確字詞', '点击喇叭重听读音，选出正确字词', 'Tap speaker to replay & pick the word')}</div>
          </div>
          <div id="qam-options" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            ${options.map(opt => `<button type="button" data-qam-word="${opt.word}" style="padding:14px 10px;border-radius:14px;border:2px solid #FCD34D;background:#FFFFFF;color:#1E293B;font-size:20px;font-weight:900;cursor:pointer;transition:all 0.15s;">${opt.word}</button>`).join('')}
          </div>
          <div id="qam-msg" style="min-height:20px;font-size:14px;font-weight:800;color:#15803D;"></div>
        </div>
      `;
      modal.classList.remove('hidden');

      const msgEl = modal.querySelector('#qam-msg');
      modal.querySelector('#qam-replay').onclick = () => speakTarget(target);
      modal.querySelector('#qam-close').onclick = async () => {
        if (answeredAny) {
          let ok = true;
          if (typeof CustomUI !== 'undefined' && CustomUI.showConfirm) {
            ok = await CustomUI.showConfirm({
              title: t('🎧 聽音辨字詞尚未完成', '🎧 听音辨字词尚未完成', '🎧 Task Not Finished'),
              desc: t('答完所有題目才會標記為通過喔！確定要暫時關閉嗎？', '答完所有题目才会标记为通过哦！确定要暂时关闭吗？', 'Finish all questions to pass. Close anyway?'),
              okText: t('暫時關閉', '暂时关闭', 'Close')
            });
          }
          if (!ok) return;
        }
        qamInProgress = false;
        modal.classList.add('hidden');
        if (onCancel) onCancel();
      };

      modal.querySelectorAll('[data-qam-word]').forEach(btn => {
        btn.onclick = () => {
          if (locked) return;
          const chosen = btn.dataset.qamWord;
          answeredAny = true;
          qamInProgress = true;

          if (chosen === target.word) {
            locked = true;
            btn.style.background = '#DCFCE7';
            btn.style.borderColor = '#16A34A';
            btn.style.color = '#15803D';
            msgEl.style.color = '#15803D';
            msgEl.textContent = t('🎉 答對了！真棒！', '🎉 答对了！真棒！', '🎉 Correct!');
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('unlock_step', true); } catch (e) {}

            setTimeout(() => {
              locked = false;
              qIdx++;
              if (qIdx < totalQ) {
                renderQuestion();
              } else {
                qamInProgress = false;
                modal.classList.add('hidden');
                if (onComplete) onComplete();
              }
            }, 650);
          } else {
            btn.style.background = '#FEE2E2';
            btn.style.borderColor = '#EF4444';
            btn.style.color = '#DC2626';
            msgEl.style.color = '#DC2626';
            msgEl.textContent = t('💡 再聽一次讀音試試看喔！', '💡 再听一次读音试试看哦！', '💡 Listen again & try again!');
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
            speakTarget(target);
          }
        };
      });

      setTimeout(() => speakTarget(target), 180);
    }

    renderQuestion();
  }

  function registerAudioMatchToHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') return;
    window.QuizTaskRegistry.registerTask({
      id: 'audio_match',
      pluginId: 'quiz_audio_match',
      order: 30,
      icon: '🎧',
      labels: { hk: '聽音辨字詞', cn: '听音辨字词', en: 'Audio Match' , ja: '聞き取りクイズ' },
      isAvailable: () => extractPoolFromStory().length >= 2,
      isInProgress: () => qamInProgress,
      start: (ctx) => startAudioMatch(ctx),
      stop: () => { window.QuizBigFontHelper?.detach(document.getElementById(MODAL_ID)); qamInProgress = false; document.getElementById(MODAL_ID)?.classList.add('hidden'); }
    });
  }
  window.addEventListener('reading:quiz-registry-ready', registerAudioMatchToHub);
  registerAudioMatchToHub();

  function injectSubSettings() { return;
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_ID)?.remove();
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('quiz_audio_match')) return;
    const row = body.querySelector("button[onclick*='quiz_audio_match']")?.closest('.setting-row');
    if (!row) return;
    const cfg = getCfg();
    const sub = document.createElement('div');
    sub.id = SUB_ID;
    sub.style.cssText = 'margin:2px 0 6px 0;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:6px;';
    sub.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:bold;color:#78350F;"><span>' + t('每次聽音辨字題數：', '每次听音辨字题数：', 'Questions per test:') + '</span><div style="display:flex;gap:4px;">' +
      [3, 5].map(n => `<button type="button" data-qam-cnt="${n}" style="padding:3px 10px;border-radius:8px;font-size:12px;font-weight:800;cursor:pointer;border:1.5px solid ${cfg.qCount === n ? '#D97706' : '#FDE68A'};background:${cfg.qCount === n ? '#F59E0B' : '#FFF'};color:${cfg.qCount === n ? '#FFF' : '#78350F'};">${n} 題</button>`).join('') +
    '</div></div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-qam-cnt]').forEach(b => { b.onclick = () => { saveCfg({ qCount: Number(b.dataset.qamCnt) }); injectSubSettings(); }; });
  }

    const settingsSchema = [{
    key: 'qCount',
    type: 'segmented',
    get: () => { try { return String(JSON.parse(localStorage.getItem('reading_qam_cfg_v1') || '{}').qCount || 3); } catch { return '3'; } },
    set: (v) => { try { localStorage.setItem('reading_qam_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch {} },
    options: [
      { value: '3', labels: { hk: '3題', cn: '3题', en: '3Q' } },
      { value: '5', labels: { hk: '5題', cn: '5题', en: '5Q' } }
    ]
  }];
  return {
    settings: settingsSchema,
    mount: () => { registerAudioMatchToHub(); injectSubSettings(); },
    unmount: () => {
      if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask('audio_match');
      document.getElementById(SUB_ID)?.remove();
      document.getElementById(MODAL_ID)?.remove();
    },
    onSettingsRender: () => injectSubSettings(),
    onLangChange: () => injectSubSettings()
  };
})());
