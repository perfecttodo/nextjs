PluginManager.define('quiz_fill_blank', (() => {
  'use strict';

  const DIFF_KEY = 'reading_quiz_difficulty_v1';
  const HINT_PREF_KEY = 'reading_quiz_hint_mode_v1';
  const SUB_OPT_ID = 'quiz-plugin-subopt';

  let active = false;
  let submitted = false;
  let slots = [];
  let bankItems = [];
  let activeSlotPos = 0;
  let hintMode = localStorage.getItem(HINT_PREF_KEY) === 'true';
  let timerId = null;
  let remainSeconds = 0;

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function getQuizDifficulty() {
    return localStorage.getItem(DIFF_KEY) || 'normal';
  }
  function setQuizDifficulty(d) {
    localStorage.setItem(DIFF_KEY, d);
  }
  function getDifficultyMeta(d) {
    if (d === 'easy') if (!window.__qzFillBlankObs && document.body) {
    window.__qzFillBlankObs = new MutationObserver(() => {
      if (document.getElementById('adv-settings-body') && !document.getElementById(SUB_OPT_ID)) {
        injectPluginSubSetting();
      }
    });
    window.__qzFillBlankObs.observe(document.body, { childList: true, subtree: true });
  }
  return { count: 3, timer: 0, label: t('🌱 簡單 (3空)', '🌱 简单 (3空)', '🌱 Easy (3)') };
    if (d === 'hard') return { count: 6, timer: 90, label: t('🔥 挑戰 (6空·限時)', '🔥 挑战 (6空·限时)', '🔥 Hard (6)') };
    return { count: 4, timer: 0, label: t('⭐ 標準 (4空)', '⭐ 标准 (4空)', '⭐ Normal (4)') };
  }

  function formatSec(sec) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function startTimer(sec) {
    stopTimer();
    remainSeconds = sec;
    if (sec <= 0) return;
    timerId = setInterval(() => {
      if (!active || submitted) { stopTimer(); return; }
      remainSeconds--;
      const badge = document.getElementById('qz-timer-badge');
      if (badge) badge.textContent = '⏱️ ' + formatSec(Math.max(0, remainSeconds));
      if (remainSeconds <= 0) {
        stopTimer();
        submitQuiz();
      }
    }, 1000);
  }

  function buildUnderlines(units, isEn) {
    return isEn ? '____' : '＿'.repeat(Math.max(1, units));
  }

  function scrollSlotIntoView(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      // 若底部有詞庫面板遮擋可視區下半部，再向上微調使空格處於上半部黃金視線區
      setTimeout(() => {
        const rect = el.getBoundingClientRect();
        const dock = document.getElementById('quiz-subtask-body') || document.getElementById('quiz-exam-dock');
        const safeBottom = dock ? Math.min(window.innerHeight, dock.getBoundingClientRect().top - 24) : window.innerHeight * 0.68;
        if (rect.bottom > safeBottom) {
          window.scrollBy({ top: rect.bottom - safeBottom + 40, behavior: 'smooth' });
        } else if (rect.top < 72) {
          window.scrollBy({ top: rect.top - 96, behavior: 'smooth' });
        }
      }, 120);
    } catch {}
  }

  window.addEventListener('reading:quiz-hint-changed', (e) => {
    hintMode = Boolean(e?.detail?.hintMode);
    if (active) {
      highlightActiveSlot();
      renderDockPanel();
    }
  });

  function highlightActiveSlot() {
    hintMode = localStorage.getItem(HINT_PREF_KEY) === 'true';
    let activeEl = null;
    slots.forEach((s, idx) => {
      const isCur = idx === activeSlotPos && !submitted;
      if (isCur) activeEl = s.el;
      s.el.style.boxShadow = isCur ? '0 0 0 3px rgba(245, 158, 11, 0.55)' : 'none';
      if (isCur && hintMode) {
        s.el.textContent = s.answer;
        s.el.style.opacity = '0.55';
      } else if (!s.userVal && !submitted) {
        s.el.textContent = buildUnderlines(s.units, s.isEn);
        s.el.style.opacity = '1';
      }
    });
    if (activeEl) scrollSlotIntoView(activeEl);
  }
  function startQuiz() {
    const container = document.getElementById('story-content');
    if (!container) return;
    const tokenEls = Array.from(container.querySelectorAll('.token:not(.punct)'));
    const valid = [];
    tokenEls.forEach((el, idx) => {
      const txt = (el.textContent || '').trim();
      const isEn = /^[A-Za-z'-]+$/.test(txt);
      if ((isEn && txt.length >= 3) || (!isEn && txt.length >= 1 && txt.length <= 4 && /[\u4e00-\u9fa5]/.test(txt))) {
        valid.push({ idx, tokenIdx: Number(el.dataset.idx ?? idx), el, text: txt, isEn });
      }
    });

    if (valid.length === 0) {
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 本篇故事暫無可挖空的詞彙', '⚠️ 本篇故事暂无可挖空的词汇', '⚠️ No words to quiz'));
      return;
    }

    const meta = getDifficultyMeta(getQuizDifficulty());
    const targetCount = Math.min(meta.count, valid.length);
    const picked = valid.slice().sort(() => Math.random() - 0.5).slice(0, targetCount).sort((a, b) => a.idx - b.idx);

    active = true;
    submitted = false;
    activeSlotPos = 0;

    slots = picked.map((item, sPos) => {
      const origHtml = item.el.innerHTML;
      const units = item.text.length;
      item.el.dataset.quizSlot = String(sPos);
      item.el.style.cssText = 'display:inline-block;min-width:1.4em;padding:0 5px;margin:0 2px;border-bottom:2.5px solid #D97706;color:#D97706;font-weight:900;background:#FFFBEB;border-radius:6px 6px 0 0;cursor:pointer;transition:all 0.15s;';
      item.el.textContent = buildUnderlines(units, item.isEn);
      return { sPos, tokenIdx: item.tokenIdx, el: item.el, origHtml, answer: item.text, units, isEn: item.isEn, userVal: null, bankId: null };
    });

    bankItems = slots.map((s, i) => ({ id: 'bk_' + i, word: s.answer, tokenIdx: s.tokenIdx, usedBySlotPos: null })).sort(() => Math.random() - 0.5);
    startTimer(meta.timer);
    highlightActiveSlot();
    renderDockPanel();
  }

  function exitQuiz() {
    stopTimer();
    slots.forEach(s => {
      s.el.innerHTML = s.origHtml;
      s.el.style.cssText = '';
      delete s.el.dataset.quizSlot;
    });
    slots = [];
    bankItems = [];
    active = false;
    submitted = false;
  }
  function handleSlotClick(pos) {
    if (!active || submitted || !slots[pos]) return;
    const s = slots[pos];
    if (s.userVal) {
      const bk = bankItems.find(b => b.id === s.bankId);
      if (bk) bk.usedBySlotPos = null;
      s.userVal = null;
      s.bankId = null;
      s.el.textContent = buildUnderlines(s.units, s.isEn);
      s.el.style.background = '#FFFBEB';
      s.el.style.color = '#D97706';
    }
    activeSlotPos = pos;
    highlightActiveSlot();
    renderDockPanel();
  }

  function isBankSpeakEnabled() {
    return localStorage.getItem('reading_quiz_bank_speak_v1') !== 'false';
  }

  function playBankWordAudio(bk) {
    if (!bk || !isBankSpeakEnabled()) return;
    try {
      const tr = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : null;
      const tk = (tr && Array.isArray(tr.tokens) && bk.tokenIdx !== undefined) ? tr.tokens[bk.tokenIdx] : null;
      const rate = (typeof SPEEDS !== 'undefined' && typeof speedIdx !== 'undefined' && SPEEDS[speedIdx]) ? SPEEDS[speedIdx].rate : 1.0;
      if (tk && tk.wordAudio) {
        const audio = new Audio(tk.wordAudio);
        audio.playbackRate = rate;
        audio.play().catch(() => {
          if (typeof window.speakSingleTokenTTS === 'function') window.speakSingleTokenTTS(tk, null);
        });
        return;
      }
      if (typeof window.speakSingleTokenTTS === 'function') {
        window.speakSingleTokenTTS(tk || { text: bk.word, text_hk: bk.word, text_tw: bk.word, text_cn: bk.word }, null);
      }
    } catch (e) {}
  }

  function handleBankPick(bankId) {
    if (!active || submitted) return;
    const bk = bankItems.find(b => b.id === bankId);
    if (!bk || bk.usedBySlotPos !== null) return;
    let targetPos = slots[activeSlotPos] && !slots[activeSlotPos].userVal ? activeSlotPos : slots.findIndex(s => !s.userVal);
    if (targetPos === -1) return;

    playBankWordAudio(bk);
    const s = slots[targetPos];
    s.userVal = bk.word;
    s.bankId = bk.id;
    bk.usedBySlotPos = targetPos;
    s.el.textContent = bk.word;
    s.el.style.opacity = '1';
    s.el.style.background = '#FEF3C7';
    s.el.style.color = '#92400E';

    const nextEmpty = slots.findIndex(x => !x.userVal);
    if (nextEmpty !== -1) activeSlotPos = nextEmpty;
    highlightActiveSlot();

    if (hintMode && slots.every(x => x.userVal === x.answer)) {
      submitQuiz();
      return;
    }
    renderDockPanel();
  }
  function submitQuiz() {
    if (!active || submitted) return;
    submitted = true;
    stopTimer();
    let rightCount = 0;
    slots.forEach(s => {
      const ok = s.userVal === s.answer;
      if (ok) {
        rightCount++;
        s.el.style.background = '#DCFCE7';
        s.el.style.color = '#15803D';
        s.el.style.borderBottomColor = '#16A34A';
      } else {
        s.el.textContent = (s.userVal || '？') + ' → ' + s.answer;
        s.el.style.background = '#FEE2E2';
        s.el.style.color = '#DC2626';
        s.el.style.borderBottomColor = '#EF4444';
      }
      s.el.style.boxShadow = 'none';
    });

    const total = slots.length;
    const score = Math.round((rightCount / total) * 100);
    const learner = typeof FamilyManager !== 'undefined' ? FamilyManager.getActiveMember() : { id: 'kid', name: '寶寶', avatar: '🧒' };
    const storyTitle = (typeof getDisplayTitle === 'function' && typeof currentStory !== 'undefined' && currentStory) ? getDisplayTitle(currentStory) : '故事測驗';

    if (window.QuizScoreCenter) window.QuizScoreCenter.addRecord({
      id: 'qz_' + Date.now(),
      learnerId: learner.id,
      learnerName: learner.avatar + ' ' + (typeof FamilyManager !== 'undefined' ? FamilyManager.getDisplayName(learner) : learner.name),
      storyId: (typeof currentStory !== 'undefined' && currentStory?.id) || '',
      storyTitle, taskLabel: t('詞彙填空', '词汇填空', 'Fill-in'), score, rightCount, total, createdAt: Date.now()
    });

    if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('win');
    try { window.dispatchEvent(new CustomEvent('reading:quiz-completed', { detail: { score, rightCount, total } })); } catch (e) {}

    if (total > 0 && rightCount === total && window.QuizTaskRegistry) {
      const allPassed = window.QuizTaskRegistry.markDone('fill_blank');
      renderDockPanel({ score, rightCount, total });
      if (!allPassed) {
        const nextTask = window.QuizTaskRegistry.getNextPendingTask();
        if (nextTask) {
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 已完成本項！自動切換至下一項測驗...', '✅ 已完成本项！自动切换至下一项测验...', '✅ Done! Moving to next quiz task...'));
          setTimeout(() => {
            const tabBtn = document.querySelector(`[data-qz-hub-tab="${nextTask.id}"]`);
            if (tabBtn) tabBtn.click();
          }, 350);
        }
      } else {
        window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
        if (typeof window.renderAllPassedCelebration === 'function') {
          setTimeout(() => window.renderAllPassedCelebration(), 260);
        }
      }
      return;
    }
    renderDockPanel({ score, rightCount, total });
  }

  function renderDockPanel(result = null) {
    const host = window.QuizTaskRegistry?.getMountContainer();
    if (!host) return;
    if (result) {
      host.innerHTML = '<div style="text-align:center;padding:4px 0;"><div style="font-size:17px;font-weight:900;color:#78350F;margin-bottom:8px;">🎉 ' + t('詞彙填空得分：', '词汇填空得分：', 'Score: ') + '<span style="color:#16A34A;font-size:22px;">' + result.score + '</span> 分（' + result.rightCount + '/' + result.total + '）</div><button type="button" id="qz-fb-retry" style="padding:7px 16px;border-radius:12px;border:none;background:#F59E0B;color:#fff;font-weight:bold;cursor:pointer;">🔄 ' + t('重新填空', '重新填空', 'Retry') + '</button></div>';
      host.querySelector('#qz-fb-retry').onclick = () => { exitQuiz(); startQuiz(); };
      return;
    }

    const filledCount = slots.filter(s => !!s.userVal).length, allFilled = filledCount === slots.length;
    const bankHtml = bankItems.map(b => {
      const used = b.usedBySlotPos !== null;
      return '<button type="button" data-qz-bank="' + b.id + '" ' + (used ? 'disabled' : '') + ' style="padding:7px 14px;border-radius:12px;border:2px solid ' + (used ? '#E2E8F0' : '#F59E0B') + ';background:' + (used ? '#F1F5F9' : '#FFFFFF') + ';color:' + (used ? '#94A3B8' : '#78350F') + ';font-size:16px;font-weight:900;cursor:' + (used ? 'default' : 'pointer') + ';opacity:' + (used ? '0.45' : '1') + ';">' + b.word + '</button>';
    }).join('');
    const submitHtml = !hintMode ? '<button type="button" id="qz-btn-submit" ' + (allFilled ? '' : 'disabled') + ' style="padding:5px 12px;border-radius:10px;border:none;background:' + (allFilled ? '#16A34A' : '#CBD5E1') + ';color:#fff;font-size:13px;font-weight:bold;cursor:' + (allFilled ? 'pointer' : 'not-allowed') + ';">🎯 ' + t('交卷計分', '交卷计分', 'Submit') + '</button>' : '';

    host.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">' +
        '<div style="display:inline-flex;align-items:center;gap:6px;"><span style="padding:3px 8px;border-radius:99px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;font-size:11px;font-weight:800;">' + getDifficultyMeta(getQuizDifficulty()).label + '</span></div>' +
        '<div style="display:flex;align-items:center;gap:6px;">' + (remainSeconds > 0 ? '<span id="qz-timer-badge" style="padding:3px 8px;border-radius:99px;border:1px solid #F59E0B;background:#FFFBEB;color:#B45309;font-size:12px;font-weight:900;">⏱️ ' + formatSec(remainSeconds) + '</span>' : '') + '<span style="font-size:12px;color:#92400E;font-weight:bold;">' + filledCount + '/' + slots.length + '</span>' + submitHtml + '</div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-height:125px;overflow-y:auto;padding:2px;">' + bankHtml + '</div>';

    const subBtn = host.querySelector('#qz-btn-submit');
    if (subBtn) subBtn.onclick = submitQuiz;
    host.querySelectorAll('[data-qz-bank]').forEach(btn => { btn.onclick = () => handleBankPick(btn.dataset.qzBank); });
  }

  function injectPluginSubSetting() { return;
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_OPT_ID)?.remove();
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('quiz_fill_blank')) return;
    const row = body.querySelector("button[onclick*='quiz_fill_blank']")?.closest('.setting-row');
    if (!row) return;
    const curDiff = getQuizDifficulty();
    const sub = document.createElement('div');
    sub.id = SUB_OPT_ID;
    sub.style.cssText = 'margin:2px 0 8px 18px;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';
    sub.innerHTML =
      '<div style="font-size:12px;font-weight:bold;color:#78350F;">🎯 ' + t('詞彙填空難度等級：', '词汇填空难度等级：', 'Fill-in Difficulty:') + '</div>' +
      '<div style="display:flex;gap:6px;">' +
        ['easy', 'normal', 'hard'].map(d => '<button type="button" data-qz-diff="' + d + '" style="flex:1;padding:5px 6px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (curDiff === d ? '#D97706' : '#FDE68A') + ';background:' + (curDiff === d ? '#F59E0B' : '#FFFFFF') + ';color:' + (curDiff === d ? '#FFFFFF' : '#78350F') + ';">' + getDifficultyMeta(d).label + '</button>').join('') +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:6px;border-top:1px dashed #FDE68A;">' +
        '<span style="font-size:12px;font-weight:bold;color:#78350F;">💡 ' + t('當前空格答案提示：', '当前空格答案提示：', 'Active Blank Hint:') + '</span>' +
        '<button type="button" id="qz-sub-hint-btn" style="padding:4px 12px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (hintMode ? '#D97706' : '#FDE68A') + ';background:' + (hintMode ? '#F59E0B' : '#FFFFFF') + ';color:' + (hintMode ? '#FFFFFF' : '#78350F') + ';">' + (hintMode ? t('💡 已開啟', '💡 已开启', '💡 ON') : t('已關閉', '已关闭', 'OFF')) + '</button>' +
      '</div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-qz-diff]').forEach(b => { b.onclick = () => { setQuizDifficulty(b.dataset.qzDiff); injectPluginSubSetting(); }; });
    const hintBtn = sub.querySelector('#qz-sub-hint-btn');
    if (hintBtn) {
      hintBtn.onclick = () => {
        hintMode = !hintMode;
        localStorage.setItem(HINT_PREF_KEY, hintMode ? 'true' : 'false');
        injectPluginSubSetting();
        if (active) {
          highlightActiveSlot();
          renderDockPanel();
        }
      };
    }
  }

  document.addEventListener('click', (e) => {
    const slotEl = e.target.closest('[data-quiz-slot]');
    if (slotEl && active) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleSlotClick(Number(slotEl.dataset.quizSlot));
    }
  }, true);

  function registerFillBlankToHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') return;
    window.QuizTaskRegistry.registerTask({
      id: 'fill_blank',
      pluginId: 'quiz_fill_blank',
      order: 10,
      icon: '🔤',
      labels: { hk: '詞彙填空', cn: '词汇填空', en: 'Fill-in' , ja: 'ことば穴埋め' },
      isInProgress: () => active && !submitted && Array.isArray(slots) && slots.some(s => s.userVal !== null && s.userVal !== ''),
      start: () => { if (!active) startQuiz(); else renderDockPanel(); },
      stop: () => { if (active) exitQuiz(); }
    });
  }
  window.addEventListener('reading:quiz-registry-ready', registerFillBlankToHub);
  registerFillBlankToHub();

    const settingsSchema = [{
    key: 'difficulty',
    type: 'segmented',
    get: () => localStorage.getItem('reading_quiz_difficulty_v1') || 'normal',
    set: (v) => localStorage.setItem('reading_quiz_difficulty_v1', v),
    options: [
      { value: 'easy', labels: { hk: '3空', cn: '3空', en: '3W' } },
      { value: 'normal', labels: { hk: '4空', cn: '4空', en: '4W' } },
      { value: 'hard', labels: { hk: '6空', cn: '6空', en: '6W' } }
    ]
  }];
  return {
    settings: settingsSchema,
    mount: () => { registerFillBlankToHub(); injectPluginSubSetting(); },
    onSettingsRender: () => { injectPluginSubSetting(); },
    unmount: () => {
      if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask('fill_blank');
      exitQuiz();
    },
    onLangChange: () => {
      injectPluginSubSetting();
      if (active) { slots = []; bankItems = []; submitted = false; setTimeout(() => { if (active) startQuiz(); }, 60); }
    },
    onStoryOpen: () => { if (active) exitQuiz(); }
  };
})());
