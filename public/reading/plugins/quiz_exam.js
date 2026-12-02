PluginManager.define('quiz_exam', (() => {
  'use strict';

  const SCORE_KEY = 'reading_quiz_records_v1';
  const HINT_PREF_KEY = 'reading_quiz_hint_mode';

  let active = false;
  let prevTapToJump = null;
  let hintMode = localStorage.getItem(HINT_PREF_KEY) !== 'false';
  let slots = [];
  let bankItems = [];
  let activeSlotPos = 0;
  let submitted = false;

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  function t(hk, cn, en) {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  }

  function getRecords() {
    try { return JSON.parse(localStorage.getItem(SCORE_KEY) || '[]'); } catch (e) { return []; }
  }

  function saveRecord(rec) {
    const list = getRecords();
    list.unshift(rec);
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(list.slice(0, 100))); } catch (e) {}
  }

  function isPunctOrSpace(str) {
    return /^[\s\p{P}\p{S}]+$/u.test(str);
  }

  function countDisplayUnits(str, isEn) {
    const clean = str.trim();
    if (isEn) return Math.max(3, Math.min(8, clean.length));
    return Math.max(1, Array.from(clean).length);
  }

  function buildUnderlines(units, isEn) {
    return isEn ? '_'.repeat(units) : '＿'.repeat(units);
  }

  function ensureQuizButton() {
    const readBtn = document.getElementById('btn-read-along');
    if (!readBtn || !readBtn.parentElement) return;
    let qBtn = document.getElementById('btn-story-quiz');
    if (!qBtn) {
      qBtn = document.createElement('button');
      qBtn.id = 'btn-story-quiz';
      qBtn.type = 'button';
      qBtn.className = readBtn.className;
      qBtn.style.cssText = 'background:#FEF3C7;color:#92400E;border:2px solid #F59E0B;margin-left:6px;';
      readBtn.insertAdjacentElement('afterend', qBtn);
      qBtn.addEventListener('click', () => { if (active) exitQuiz(); else startQuiz(); });
    }
    qBtn.innerHTML = '<span class="icon">' + (active ? '🚪' : '📝') + '</span><span class="label">' + (active ? t('退出測驗', '退出测验', 'Exit Quiz') : t('測驗', '测验', 'Quiz')) + '</span>';
  }

  function setTapToJumpState(enable) {
    if (typeof tapToJump !== 'undefined') {
      tapToJump = !!enable;
    }
    localStorage.setItem('reading_tapToJump', enable ? 'true' : 'false');
    if (typeof applyUiLanguage === 'function') applyUiLanguage();
  }

  function startQuiz() {
    if (typeof isReadingAlong !== 'undefined' && isReadingAlong && typeof stopReadAlong === 'function') stopReadAlong();
    if (prevTapToJump === null) {
      prevTapToJump = (typeof tapToJump !== 'undefined') ? !!tapToJump : (localStorage.getItem('reading_tapToJump') === 'true');
    }
    if (prevTapToJump) setTapToJumpState(false);
    if (typeof stopTtsPlayback === 'function') stopTtsPlayback();

    const container = document.getElementById('story-content');
    if (!container) return;
    const tokenEls = Array.from(container.querySelectorAll('.token, .word-token, span[data-idx]'));
    if (tokenEls.length < 4) {
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 這篇故事太短，暫無法出題', '⚠️ 这篇故事太短，暂无法出题', '⚠️ Story too short for quiz'));
      return;
    }

    const isEn = getLang() === 'en';
    const candidates = tokenEls
      .map((el, idx) => ({ el, idx, text: (el.textContent || '').trim() }))
      .filter(item => item.text.length > 0 && !isPunctOrSpace(item.text));

    if (candidates.length < 3) return;

    const lvl = (typeof currentStory !== 'undefined' && currentStory?.level) ? currentStory.level : 1;
    const ratio = lvl === 1 ? 0.18 : (lvl === 2 ? 0.24 : 0.30);
    const targetCount = Math.max(3, Math.min(10, Math.round(candidates.length * ratio)));

    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    const picked = shuffled.slice(0, targetCount).sort((a, b) => a.idx - b.idx);

    active = true;
    submitted = false;
    activeSlotPos = 0;
    ensureQuizButton();

    slots = picked.map((item, sPos) => {
      const units = countDisplayUnits(item.text, isEn);
      const origHtml = item.el.innerHTML;
      item.el.dataset.quizSlot = String(sPos);
      item.el.style.cssText = 'display:inline-block;min-width:1.4em;padding:0 4px;margin:0 2px;border-bottom:2.5px solid #D97706;color:#D97706;font-weight:900;background:#FFFBEB;border-radius:6px 6px 0 0;cursor:pointer;transition:all 0.15s;';
      item.el.textContent = buildUnderlines(units, isEn);
      // 在測驗模式下點擊左上角「⬅️ 返回」時，優先退出測驗模式回到正常閱讀頁
  document.addEventListener('click', (e) => {
    if (!active) return;
    const backBtn = e.target.closest('#btn-back');
    if (backBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      exitQuiz();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🚪 已退出測驗模式', '🚪 已退出测验模式', '🚪 Exited Quiz Mode'));
      }
    }
  }, true);

  return { sPos, idx: item.idx, el: item.el, origHtml, answer: item.text, units, isEn, userVal: null, bankId: null, correct: null };
    });

    bankItems = slots.map((s, i) => ({ id: 'bk_' + i, word: s.answer, usedBySlotPos: null })).sort(() => Math.random() - 0.5);
    highlightActiveSlot();
    renderDockPanel();
  }

  function exitQuiz() {
    slots.forEach(s => {
      s.el.innerHTML = s.origHtml;
      s.el.style.cssText = '';
      delete s.el.dataset.quizSlot;
    });
    slots = [];
    bankItems = [];
    active = false;
    submitted = false;
    if (prevTapToJump !== null) {
      setTapToJumpState(prevTapToJump);
      prevTapToJump = null;
    }
    const dock = document.getElementById('quiz-exam-dock');
    if (dock) dock.remove();
    ensureQuizButton();
  }
  function highlightActiveSlot() {
    slots.forEach((s, i) => {
      if (submitted) return;
      if (i === activeSlotPos) {
        s.el.style.background = '#FEF08A';
        s.el.style.boxShadow = '0 0 0 2px #F59E0B';
        s.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        s.el.style.background = s.userVal ? '#E0F2FE' : '#FFFBEB';
        s.el.style.boxShadow = 'none';
      }
    });
  }

  function speakQuizWord(word) {
    if (!word || typeof window.speechSynthesis === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
      const langMap = { hk: 'zh-HK', tw: 'zh-TW', cn: 'zh-CN', en: 'en-US' };
      const targetLang = langMap[vId] || 'zh-HK';
      u.lang = targetLang;
      u.rate = 0.92;
      const voices = window.speechSynthesis.getVoices();
      const matched = voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase())
        || voices.find(v => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase()));
      if (matched) u.voice = matched;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function handlePickWord(bankId) {
    if (!active || submitted) return;
    const item = bankItems.find(b => b.id === bankId);
    if (!item || item.usedBySlotPos !== null) return;
    speakQuizWord(item.word);
    const slot = slots[activeSlotPos];
    if (!slot) return;

    if (slot.bankId) {
      const prev = bankItems.find(b => b.id === slot.bankId);
      if (prev) prev.usedBySlotPos = null;
    }

    if (hintMode) {
      if (item.word === slot.answer) {
        slot.userVal = item.word; slot.bankId = item.id; slot.correct = true;
        item.usedBySlotPos = slot.sPos;
        slot.el.textContent = item.word;
        slot.el.style.background = '#DCFCE7'; slot.el.style.borderBottomColor = '#16A34A'; slot.el.style.color = '#15803D';
        if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('star');
        const nextEmpty = slots.findIndex(s => !s.userVal);
        if (nextEmpty !== -1) activeSlotPos = nextEmpty;
        highlightActiveSlot(); renderDockPanel();
        if (nextEmpty === -1) finishAndScore();
      } else {
        slot.el.style.background = '#FEE2E2'; slot.el.style.borderBottomColor = '#EF4444';
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('❌ 這個詞好像不對喔，再試試看！', '❌ 这个词好像不对哦，再试试看！', '❌ Not quite right, try again!'));
        setTimeout(() => highlightActiveSlot(), 450);
      }
      return;
    }

    slot.userVal = item.word; slot.bankId = item.id; item.usedBySlotPos = slot.sPos;
    slot.el.textContent = item.word;
    slot.el.style.background = '#E0F2FE'; slot.el.style.borderBottomColor = '#0284C7'; slot.el.style.color = '#0369A1';
    const nextEmpty = slots.findIndex(s => !s.userVal);
    if (nextEmpty !== -1) activeSlotPos = nextEmpty;
    highlightActiveSlot(); renderDockPanel();
  }

  function handleSlotClick(sPos) {
    if (!active || submitted) return;
    const slot = slots[sPos];
    if (!slot) return;
    if (slot.userVal && !(hintMode && slot.correct)) {
      const prev = bankItems.find(b => b.id === slot.bankId);
      if (prev) prev.usedBySlotPos = null;
      slot.userVal = null; slot.bankId = null; slot.correct = null;
      slot.el.textContent = buildUnderlines(slot.units, slot.isEn);
      slot.el.style.borderBottomColor = '#D97706'; slot.el.style.color = '#D97706';
    }
    activeSlotPos = sPos;
    highlightActiveSlot(); renderDockPanel();
  }
  function finishAndScore() {
    if (submitted) return;
    submitted = true;
    let rightCount = 0;

    slots.forEach(s => {
      const isOk = s.userVal === s.answer;
      s.correct = isOk;
      if (isOk) {
        rightCount++;
        s.el.textContent = s.answer;
        s.el.style.background = '#DCFCE7'; s.el.style.borderBottomColor = '#16A34A'; s.el.style.color = '#15803D';
      } else {
        s.el.innerHTML = '<span style="text-decoration:line-through;color:#DC2626;margin-right:3px;">' + (s.userVal || '？') + '</span><span style="color:#15803D;">' + s.answer + '</span>';
        s.el.style.background = '#FEE2E2'; s.el.style.borderBottomColor = '#EF4444';
      }
      s.el.style.boxShadow = 'none';
    });

    const total = slots.length;
    const score = Math.round((rightCount / total) * 100);
    const learner = typeof FamilyManager !== 'undefined' ? FamilyManager.getActiveMember() : { id: 'kid', name: '寶寶', avatar: '🧒' };
    const storyTitle = (typeof getDisplayTitle === 'function' && typeof currentStory !== 'undefined' && currentStory) ? getDisplayTitle(currentStory) : '故事測驗';

    saveRecord({
      id: 'qz_' + Date.now(),
      learnerId: learner.id,
      learnerName: learner.avatar + ' ' + (typeof FamilyManager !== 'undefined' ? FamilyManager.getDisplayName(learner) : learner.name),
      storyId: (typeof currentStory !== 'undefined' && currentStory?.id) || '',
      storyTitle, score, rightCount, total, hintMode, createdAt: Date.now()
    });

    if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('win');
    renderDockPanel({ score, rightCount, total });
  }

  function showHistoryModal() {
    const old = document.getElementById('quiz-history-modal');
    if (old) old.remove();
    const list = getRecords();
    const m = document.createElement('div');
    m.id = 'quiz-history-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
    const rowsHtml = list.length === 0
      ? '<div style="text-align:center;color:#94A3B8;padding:24px 0;font-size:14px;">' + t('暫無測驗記錄，快去挑戰吧！', '暂无测验记录，快去挑战吧！', 'No records yet!') + '</div>'
      : list.map(r => '<div style="background:#fff;border:1px solid #FDE68A;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;"><div style="min-width:0;"><div style="font-size:14px;font-weight:bold;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r.storyTitle + '</div><div style="font-size:12px;color:#64748B;">' + r.learnerName + ' · ' + (r.hintMode ? t('提示模式', '提示模式', 'Hint') : t('考試模式', '考试模式', 'Exam')) + ' · ' + new Date(r.createdAt).toLocaleDateString() + '</div></div><div style="text-align:right;flex-shrink:0;"><div style="font-size:18px;font-weight:900;color:' + (r.score >= 80 ? '#16A34A' : '#D97706') + ';">' + r.score + '分</div><div style="font-size:11px;color:#64748B;">' + r.rightCount + '/' + r.total + '</div></div></div>').join('');

    m.innerHTML = '<div style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:420px;width:100%;max-height:80vh;display:flex;flex-direction:column;padding:16px;box-shadow:0 20px 40px rgba(0,0,0,0.25);"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #FDE68A;padding-bottom:8px;"><h4 style="margin:0;font-size:16px;color:#78350F;">🏆 ' + t('測驗成績記錄', '测验成绩记录', 'Quiz Score History') + '</h4><button type="button" id="qz-hist-close" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:28px;height:28px;font-weight:bold;cursor:pointer;">✕</button></div><div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div></div>';
    document.body.appendChild(m);
    m.querySelector('#qz-hist-close').onclick = () => m.remove();
    m.onclick = (e) => { if (e.target === m) m.remove(); };
  }
  function renderDockPanel(result = null) {
    let dock = document.getElementById('quiz-exam-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'quiz-exam-dock';
      dock.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9500;background:#FFFDF7;border-top:2px solid #F59E0B;box-shadow:0 -8px 28px rgba(120,80,20,0.18);padding:12px 14px calc(14px + env(safe-area-inset-bottom)) 14px;';
      document.body.appendChild(dock);
    }

    const filledCount = slots.filter(s => !!s.userVal).length;
    const allFilled = filledCount === slots.length;

    if (result) {
      dock.innerHTML = '<div style="max-width:640px;margin:0 auto;text-align:center;"><div style="font-size:18px;font-weight:900;color:#78350F;margin-bottom:4px;">🎉 ' + t('測驗完成！得分：', '测验完成！得分：', 'Quiz Complete! Score: ') + '<span style="color:#16A34A;font-size:24px;">' + result.score + '</span> 分（' + result.rightCount + '/' + result.total + '）</div><div style="display:flex;justify-content:center;gap:10px;margin-top:10px;"><button type="button" id="qz-btn-retry" style="padding:8px 16px;border-radius:12px;border:none;background:#F59E0B;color:#fff;font-weight:bold;font-size:14px;cursor:pointer;">🔄 ' + t('再測一次', '再测一次', 'Try Again') + '</button><button type="button" id="qz-btn-hist" style="padding:8px 16px;border-radius:12px;border:1.5px solid #F59E0B;background:#FEF3C7;color:#92400E;font-weight:bold;font-size:14px;cursor:pointer;">🏆 ' + t('成績記錄', '成绩记录', 'Records') + '</button><button type="button" id="qz-btn-done" style="padding:8px 16px;border-radius:12px;border:1px solid #CBD5E1;background:#fff;color:#475569;font-weight:bold;font-size:14px;cursor:pointer;">🚪 ' + t('返回閱讀', '返回阅读', 'Done') + '</button></div></div>';
      dock.querySelector('#qz-btn-retry').onclick = () => { exitQuiz(); startQuiz(); };
      dock.querySelector('#qz-btn-hist').onclick = showHistoryModal;
      dock.querySelector('#qz-btn-done').onclick = exitQuiz;
      return;
    }

    const bankHtml = bankItems.map(b => {
      const used = b.usedBySlotPos !== null;
      return '<button type="button" data-qz-bank="' + b.id + '" ' + (used ? 'disabled' : '') + ' style="padding:7px 14px;border-radius:12px;border:2px solid ' + (used ? '#E2E8F0' : '#F59E0B') + ';background:' + (used ? '#F1F5F9' : '#FFFFFF') + ';color:' + (used ? '#94A3B8' : '#78350F') + ';font-size:16px;font-weight:900;cursor:' + (used ? 'default' : 'pointer') + ';opacity:' + (used ? '0.45' : '1') + ';">' + b.word + '</button>';
    }).join('');

    const submitHtml = !hintMode ? '<button type="button" id="qz-btn-submit" ' + (allFilled ? '' : 'disabled') + ' style="padding:5px 12px;border-radius:10px;border:none;background:' + (allFilled ? '#16A34A' : '#CBD5E1') + ';color:#fff;font-size:13px;font-weight:bold;cursor:' + (allFilled ? 'pointer' : 'not-allowed') + ';">🎯 ' + t('交卷計分', '交卷计分', 'Submit') + '</button>' : '';

    dock.innerHTML = '<div style="max-width:640px;margin:0 auto;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;"><label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:bold;color:#78350F;cursor:pointer;background:#FEF3C7;padding:4px 10px;border-radius:99px;border:1px solid #FDE68A;"><input type="checkbox" id="qz-hint-chk" ' + (hintMode ? 'checked' : '') + ' style="width:16px;height:16px;accent-color:#D97706;" /><span>💡 ' + t('提示模式（即時對錯）', '提示模式（即时对错）', 'Hint Mode') + '</span></label><div style="display:flex;align-items:center;gap:6px;"><span style="font-size:12px;color:#92400E;font-weight:bold;">' + filledCount + '/' + slots.length + '</span><button type="button" id="qz-btn-hist" style="padding:4px 9px;border-radius:8px;border:1px solid #FDE68A;background:#fff;color:#92400E;font-size:12px;font-weight:bold;cursor:pointer;">🏆 ' + t('記錄', '记录', 'Scores') + '</button>' + submitHtml + '<button type="button" id="qz-btn-exit" style="padding:4px 9px;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:12px;font-weight:bold;cursor:pointer;">✕</button></div></div><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-height:130px;overflow-y:auto;padding:2px;">' + bankHtml + '</div></div>';

    dock.querySelector('#qz-hint-chk').onchange = (e) => { hintMode = e.target.checked; localStorage.setItem(HINT_PREF_KEY, hintMode ? 'true' : 'false'); renderDockPanel(); };
    dock.querySelector('#qz-btn-hist').onclick = showHistoryModal;
    dock.querySelector('#qz-btn-exit').onclick = exitQuiz;
    const subBtn = dock.querySelector('#qz-btn-submit');
    if (subBtn) subBtn.onclick = finishAndScore;
  }

  document.body.addEventListener('click', (e) => {
    const bankBtn = e.target.closest('[data-qz-bank]');
    if (bankBtn) { handlePickWord(bankBtn.dataset.qzBank); return; }
    const slotEl = e.target.closest('[data-quiz-slot]');
    if (slotEl) { handleSlotClick(Number(slotEl.dataset.quizSlot)); }
  });

  return {
    mount: () => { ensureQuizButton(); },
    unmount: () => { exitQuiz(); const b = document.getElementById('btn-story-quiz'); if (b) b.remove(); },
    onLangChange: () => { ensureQuizButton(); if (active) renderDockPanel(); },
    onStoryOpen: () => { if (active) exitQuiz(); ensureQuizButton(); }
  };
})());
