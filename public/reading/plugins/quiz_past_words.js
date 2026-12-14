PluginManager.define('quiz_past_words', (() => {
  'use strict';

  const MODAL_ID = 'modal-quiz-past-words';
  const CFG_KEY = 'reading_qpw_cfg_v1';
  const STATS_KEY = 'reading_past_words_stats_v1';

  const _getQpwMemberId = () => (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember().id : 'kid_default';
  function _readMemberWordStats(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      if (!raw._byMemberV2) {
        const uid = _getQpwMemberId();
        const migrated = { _byMemberV2: true, [uid]: raw };
        localStorage.setItem(key, JSON.stringify(migrated));
        return raw;
      }
      return raw[_getQpwMemberId()] || {};
    } catch { return {}; }
  }
  function _writeMemberWordStats(key, memberStats) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || '{}');
      const store = raw._byMemberV2 ? raw : { _byMemberV2: true };
      store[_getQpwMemberId()] = memberStats;
      localStorage.setItem(key, JSON.stringify(store));
    } catch {}
  }


  function getCfg() {
    try { return Object.assign({ qCount: 5 }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return { qCount: 5 }; }
  }

  const getCurVoiceId = () => (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx)) ? VOICE_PREFS.at(voiceIdx).id : 'hk';
  const getBaseUid = () => (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember().id : 'kid_default';
  const getCurUid = () => getBaseUid() + '__' + getCurVoiceId();
  function getLang() {
    const vId = getCurVoiceId();
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function getStatsMap() {
    try { return _readMemberWordStats(STATS_KEY); } catch (e) { return {}; }
  }
  function getUserWordStats(uid = getCurUid()) {
    const all = getStatsMap();
    return (all[uid] && typeof all[uid] === 'object') ? all[uid] : {};
  }
  function recordWordAttempt(word, isRight) {
    if (!word) return;
    const all = getStatsMap();
    const uid = getCurUid();
    if (!all[uid]) all[uid] = {};
    const cur = all[uid][word] || { right: 0, wrong: 0, lastAt: 0 };
    if (isRight) cur.right += 1; else cur.wrong += 1;
    cur.lastAt = Date.now();
    all[uid][word] = cur;
    try { _writeMemberWordStats(STATS_KEY, all); } catch (e) {}
  }

  function getStatsSummary() {
    const stats = getUserWordStats();
    const entries = Object.entries(stats);
    let recognized = 0, mastered = 0, totalRight = 0, totalWrong = 0;
    const weakList = [];
    entries.forEach(([word, rec]) => {
      const r = rec.right || 0, w = rec.wrong || 0;
      totalRight += r; totalWrong += w;
      if (r > w) recognized += 1;
      if (r >= 2 && r > w) mastered += 1;
      if (w > 0 && w >= r) weakList.push({ word, right: r, wrong: w });
    });
    weakList.sort((a, b) => (b.wrong - b.right) - (a.wrong - a.right));
    return { totalTested: entries.length, recognized, mastered, totalRight, totalWrong, weakList };
  }

  function getLearnedStoryList() {
    const list = (typeof allStories !== 'undefined' && Array.isArray(allStories)) ? allStories : (window.allStories || []);
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const uid = getCurUid();
    const learnedIds = new Set();
    try {
      const progAll = JSON.parse(localStorage.getItem('reading_story_prog_done_v1') || '{}');
      const uProg = progAll[uid] || {};
      (uProg.passed || []).forEach(id => learnedIds.add(id));
      (uProg.steps?.listen || []).forEach(id => learnedIds.add(id));
      (uProg.steps?.read || []).forEach(id => learnedIds.add(id));
      (uProg.steps?.quiz || []).forEach(id => learnedIds.add(id));
    } catch (e) {}
    if (cur && cur.id) learnedIds.add(cur.id);
    const targetStories = list.filter(s => s && learnedIds.has(s.id));
    return targetStories.length > 0 ? targetStories : (cur ? [cur] : []);
  }

  function extractLearnedPool() {
    const targetStories = getLearnedStoryList();
    const vId = getCurVoiceId();
    const map = new Map();
    targetStories.forEach(st => {
      const track = (st.tracks && (st.tracks[vId] || st.tracks.hk)) || null;
      if (!track || !Array.isArray(track.tokens)) return;
      track.tokens.forEach(tk => {
        if (!tk || tk.isPunct) return;
        let word = String(tk.text || tk.word || '').trim();
        if (typeof convertScriptText === 'function' && vId !== 'en') word = convertScriptText(word);
        const isEn = /^[A-Za-z'-]+$/.test(word);
        const valid = isEn ? (word.length >= 2) : (word.length >= 1 && word.length <= 4 && /[\u4e00-\u9fa5]/.test(word));
        if (valid && !map.has(word)) map.set(word, { word, wordAudio: tk.wordAudio || '', isEn });
      });
    });
    return Array.from(map.values());
  }

  function weightedPick(pool, count) {
    const stats = getUserWordStats();
    const rem = pool.map(item => {
      const rec = stats[item.word] || { right: 0, wrong: 0 };
      const weight = Math.max(1, 1 + (rec.wrong * 4) + (rec.right === 0 ? 2 : 0) - Math.min(rec.right, 2));
      return { item, weight, wrong: rec.wrong || 0 };
    });
    const picked = [];
    const n = Math.min(count, rem.length);
    for (let i = 0; i < n; i++) {
      let r = Math.random() * rem.reduce((s, x) => s + x.weight, 0);
      let idx = 0;
      for (let j = 0; j < rem.length; j++) { r -= rem[j].weight; if (r <= 0) { idx = j; break; } }
      picked.push(rem[idx]);
      rem.splice(idx, 1);
    }
    return picked;
  }
  let curAudio = null;
  function speakWord(item) {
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
    const vId = getCurVoiceId();
    u.lang = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW'));
    u.rate = 0.85;
    window.speechSynthesis.speak(u);
  }

  function showStatsModal(pool) {
    document.getElementById('qpw-stats-modal')?.remove();
    const sum = getStatsSummary();
    const pct = pool.length > 0 ? Math.min(100, Math.round((sum.recognized / pool.length) * 100)) : 0;
    const cheer = sum.recognized >= 20
      ? t('🌟 太厲害啦！你已經是超級識字小達人！', '🌟 太厉害啦！你已经是超级识字小达人！', '🌟 Amazing! Super Word Master!')
      : (sum.recognized >= 5
        ? t('🚀 進步神速！繼續保持，認識更多新字詞！', '🚀 进步神速！继续保持，认识更多新字词！', '🚀 Great progress! Keep going!')
        : t('🌱 很棒的開始！多聽多練，字詞寶寶都會變成好朋友！', '🌱 很棒的开始！多听多练，字词宝宝都会变成好朋友！', '🌱 Great start! Practice makes perfect!'));

    const audioMap = new Map(pool.map(p => [p.word, p]));
    const weakHtml = sum.weakList.length === 0
      ? `<div style="color:#16A34A;font-size:13px;font-weight:700;padding:8px 0;">${t('🎉 太棒了！目前沒有待加強的錯題字詞！', '🎉 太棒了！目前没有待加强的错题字词！', '🎉 Awesome! No weak words right now!')}</div>`
      : sum.weakList.slice(0, 18).map(w => `<button type="button" data-qpw-play="${w.word}" style="padding:5px 10px;border-radius:10px;border:1.5px solid #FCA5A5;background:#FEF2F2;color:#B91C1C;font-size:14px;font-weight:800;cursor:pointer;">🔊 ${w.word} <span style="font-size:11px;opacity:0.8;">(錯${w.wrong})</span></button>`).join('');

    const m = document.createElement('div');
    m.id = 'qpw-stats-modal';
    m.style.cssText = 'position:fixed;inset:0;z-index:12500;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = `
      <div style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:22px;max-width:420px;width:100%;padding:18px;box-shadow:0 16px 36px rgba(0,0,0,0.2);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h4 style="margin:0;color:#78350F;font-size:17px;">📊 ${t('我的識字成長檔案', '我的识字成长档案', 'My Word Mastery')}</h4>
          <button type="button" id="qpw-stats-close" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:28px;height:28px;font-weight:bold;cursor:pointer;">✕</button>
        </div>
        <div style="background:#FEF3C7;border-radius:12px;padding:10px 12px;color:#92400E;font-size:13px;font-weight:800;margin-bottom:12px;">${cheer}</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px;text-align:center;">
          <div style="background:#DCFCE7;border-radius:12px;padding:8px;"><div style="font-size:20px;font-weight:900;color:#15803D;">${sum.recognized}</div><div style="font-size:11px;color:#166534;font-weight:700;">${t('已認識字詞', '已认识字词', 'Recognized')}</div></div>
          <div style="background:#DBEAFE;border-radius:12px;padding:8px;"><div style="font-size:20px;font-weight:900;color:#1D4ED8;">${sum.totalRight}</div><div style="font-size:11px;color:#1E40AF;font-weight:700;">${t('累計答對次', '累计答对次', 'Correct')}</div></div>
          <div style="background:#FEE2E2;border-radius:12px;padding:8px;"><div style="font-size:20px;font-weight:900;color:#B91C1C;">${sum.totalWrong}</div><div style="font-size:11px;color:#991B1B;font-weight:700;">${t('待複習錯次', '待复习错次', 'Mistakes')}</div></div>
        </div>
        <div style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#475569;margin-bottom:4px;"><span>${t('已學詞庫掌握度', '已学词库掌握度', 'Pool Mastery')}</span><span>${sum.recognized} / ${pool.length} (${pct}%)</span></div>
          <div style="height:8px;background:#E2E8F0;border-radius:99px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:#22C55E;border-radius:99px;"></div></div>
        </div>
        <div style="font-size:12px;font-weight:800;color:#991B1B;margin-bottom:6px;">🎯 ${t('錯題重點強化字詞（點擊重聽讀音）：', '错题重点强化字词（点击重听读音）：', 'Focus Words (tap to listen):')}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;max-height:130px;overflow-y:auto;">${weakHtml}</div>
      </div>
    `;
    document.body.appendChild(m);
    m.querySelector('#qpw-stats-close').onclick = () => m.remove();
    m.onclick = (e) => { if (e.target === m) m.remove(); };
    m.querySelectorAll('[data-qpw-play]').forEach(btn => {
      btn.onclick = () => speakWord(audioMap.get(btn.dataset.qpwPlay) || { word: btn.dataset.qpwPlay });
    });
  }
  let qpwInProgress = false;
  async function startPastWordsQuiz(ctx = {}) {
    const onComplete = typeof ctx.onComplete === 'function' ? ctx.onComplete : null;
    const onCancel = typeof ctx.onCancel === 'function' ? ctx.onCancel : null;
    const vId = getCurVoiceId();
    const pastStories = getLearnedStoryList().slice(-6);
    if (typeof ensureStoryTrackLoaded === 'function') {
      await Promise.all(pastStories.map(st => ensureStoryTrackLoaded(st, vId).catch(() => {})));
    }
    const pool = extractLearnedPool();
    if (pool.length < 2) { if (onComplete) onComplete(); return; }

    const pickedList = weightedPick(pool, getCfg().qCount || 5);
    let qIdx = 0, sessionRight = 0, sessionWrong = 0, locked = false;
    qpwInProgress = true;

    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'modal-backdrop';
      document.body.appendChild(modal);
    }
    modal.classList.remove('hidden');

    function renderQuestion() {
      setTimeout(() => window.QuizBigFontHelper?.attach(document.getElementById(MODAL_ID)), 0);
      if (qIdx >= pickedList.length) {
        qpwInProgress = false;
        const sum = getStatsSummary();
        modal.innerHTML = `
          <div class="modal-card" style="max-width:410px;text-align:center;">
            <div style="font-size:40px;margin-bottom:6px;">🏅</div>
            <h3 style="margin:0 0 6px;color:#78350F;">${t('字詞複習測驗完成！', '字词复习测验完成！', 'Word Review Complete!')}</h3>
            <p style="margin:0 0 10px;font-size:14px;color:#475569;">${t(`本次答對 <b>${sessionRight}</b> 題，答錯 <b>${sessionWrong}</b> 題`, `本次答对 <b>${sessionRight}</b> 题，答错 <b>${sessionWrong}</b> 题`, `This round: <b>${sessionRight}</b> right, <b>${sessionWrong}</b> wrong`)}</p>
            <div style="background:#ECFDF5;border:1.5px solid #A7F3D0;border-radius:14px;padding:10px;margin-bottom:14px;font-size:13px;color:#065F46;font-weight:800;">
              ${t(`✨ 你目前已經認識了 ${sum.recognized} 個字詞（其中 ${sum.mastered} 個已熟練掌握）！錯題已加入重點強化名單。`, `✨ 你目前已经认识了 ${sum.recognized} 个字词（其中 ${sum.mastered} 个已熟练掌握）！错题已加入重点强化名单。`, `✨ You know ${sum.recognized} words (${sum.mastered} mastered)! Missed words are boosted for review.`)}
            </div>
            <div style="display:flex;gap:8px;justify-content:center;">
              <button type="button" id="qpw-btn-stats-end" class="btn-speed" style="border-color:#0EA5E9;background:#F0F9FF;color:#0369A1;">📊 ${t('識字記錄', '识字记录', 'Word Stats')} (${sum.recognized}${t('字', '字', 'W')})</button>
              <button type="button" id="qpw-btn-finish" class="btn-back" style="background:#16A34A;color:#fff;padding:8px 18px;">✅ ${t('完成繼續', '完成继续', 'Done')}</button>
            </div>
          </div>
        `;
        modal.querySelector('#qpw-btn-stats-end').onclick = () => showStatsModal(pool);
        modal.querySelector('#qpw-btn-finish').onclick = () => { modal.classList.add('hidden'); if (onComplete) onComplete(); };
        return;
      }

      locked = false;
      const targetObj = pickedList[qIdx];
      const target = targetObj.item;
      const distractors = pool.filter(x => x.word !== target.word).sort(() => Math.random() - 0.5).slice(0, 3);
      const options = [target, ...distractors].sort(() => Math.random() - 0.5);

      modal.innerHTML = `
        <div class="modal-card" style="max-width:420px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;padding-bottom:6px;border-bottom:1px dashed #FDE68A;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap;">
              <span style="font-size:13px !important;font-weight:900;color:#B45309;white-space:nowrap;">🧠 ${t('聽音識字', '听音识字', 'Review')} ${qIdx + 1}/${pickedList.length}</span>
              <button type="button" id="qpw-btn-stats" class="qz-hdr-btn" title="${t('查看識字記錄', '查看识字记录', 'View Word Stats')}" style="display:inline-flex;align-items:center;gap:3px;border:1.5px solid #7DD3FC;background:linear-gradient(135deg,#F0F9FF,#E0F2FE);color:#0369A1;border-radius:99px;padding:2px 8px !important;min-height:auto !important;font-size:11px !important;font-weight:900;cursor:pointer;white-space:nowrap;">📊 ${getStatsSummary().recognized}${t('字', '字', 'W')}</button>
            </div>
            <button type="button" id="qpw-btn-exit" class="qz-hdr-btn" style="border:none;background:#F1F5F9;color:#64748B;border-radius:99px;width:28px;height:28px !important;min-height:28px !important;padding:0 !important;font-size:13px !important;font-weight:bold;cursor:pointer;flex-shrink:0;">✕</button>
          </div>
          ${targetObj.wrong > 0 ? `<div style="text-align:center;margin-bottom:4px;"><span style="display:inline-block;background:#FEE2E2;color:#B91C1C;padding:2px 10px;border-radius:99px;font-size:11px !important;font-weight:900;">🔥 ${t('錯題重點強化中', '错题重点强化中', 'Missed Word Boost')}</span></div>` : ''}
          <div style="text-align:center;margin:12px 0 16px;">
            <button type="button" id="qpw-play-sound" style="padding:12px 24px;border-radius:99px;border:2px solid #F59E0B;background:#FEF3C7;color:#92400E;font-size:16px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(245,158,11,0.2);">🔊 ${t('點擊聽讀音選字詞', '点击听读音选字词', 'Listen & Pick Word')}</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            ${options.map(opt => `<button type="button" data-qpw-opt="${opt.word}" style="padding:14px 8px;border-radius:14px;border:2px solid #E2E8F0;background:#FFFFFF;color:#1E293B;font-size:20px;font-weight:900;cursor:pointer;transition:all 0.15s;">${opt.word}</button>`).join('')}
          </div>
        </div>
      `;

      setTimeout(() => speakWord(target), 180);
      modal.querySelector('#qpw-play-sound').onclick = () => speakWord(target);
      modal.querySelector('#qpw-btn-stats').onclick = () => showStatsModal(pool);
      modal.querySelector('#qpw-btn-exit').onclick = () => { qpwInProgress = false; modal.classList.add('hidden'); if (onCancel) onCancel(); };

      modal.querySelectorAll('[data-qpw-opt]').forEach(btn => {
        btn.onclick = () => {
          if (locked) return;
          locked = true;
          const isRight = btn.dataset.qpwOpt === target.word;
          recordWordAttempt(target.word, isRight);
          if (isRight) {
            sessionRight += 1;
            btn.style.background = '#DCFCE7'; btn.style.borderColor = '#22C55E'; btn.style.color = '#15803D';
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('unlock_step', true); } catch (e) {}
            setTimeout(() => { qIdx += 1; renderQuestion(); }, 550);
          } else {
            sessionWrong += 1;
            btn.style.background = '#FEE2E2'; btn.style.borderColor = '#EF4444'; btn.style.color = '#B91C1C';
            const rightBtn = Array.from(modal.querySelectorAll('[data-qpw-opt]')).find(b => b.dataset.qpwOpt === target.word);
            if (rightBtn) { rightBtn.style.background = '#DCFCE7'; rightBtn.style.borderColor = '#22C55E'; rightBtn.style.color = '#15803D'; }
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
            speakWord(target);
            setTimeout(() => { qIdx += 1; renderQuestion(); }, 1350);
          }
        };
      });
    }
    renderQuestion();
  }

  function registerPastWordsToHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') {
      setTimeout(registerPastWordsToHub, 150);
      return;
    }
    window.QuizTaskRegistry.registerTask({
      id: 'past_words', pluginId: 'quiz_past_words', order: 40, icon: '🧠',
      labels: { hk: '字詞複習', cn: '字词复习', en: 'Word Review' },
      isAvailable: () => getLearnedStoryList().length >= 1,
      isInProgress: () => qpwInProgress,
      start: (ctx) => startPastWordsQuiz(ctx),
      stop: () => { window.QuizBigFontHelper?.detach(document.getElementById(MODAL_ID)); qpwInProgress = false; document.getElementById(MODAL_ID)?.classList.add('hidden'); }
    });
  }

    const settingsSchema = [{
    key: 'qCount',
    type: 'segmented',
    get: () => { try { return String(JSON.parse(localStorage.getItem('reading_qpw_cfg_v1') || '{}').qCount || 5); } catch { return '5'; } },
    set: (v) => { try { localStorage.setItem('reading_qpw_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch {} },
    options: [
      { value: '3', labels: { hk: '3詞', cn: '3词', en: '3W' } },
      { value: '5', labels: { hk: '5詞', cn: '5词', en: '5W' } },
      { value: '8', labels: { hk: '8詞', cn: '8词', en: '8W' } }
    ]
  }];
  return {
    settings: settingsSchema,
    mount: () => { registerPastWordsToHub(); },
    unmount: () => { if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask('past_words'); document.getElementById(MODAL_ID)?.remove(); }
  };
})());
