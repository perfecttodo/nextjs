PluginManager.define('quiz_fill_blank', (() => {
  'use strict';

  const RECORDS_KEY = 'reading_quiz_records_v1';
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
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function getQuizDifficulty() {
    return localStorage.getItem(DIFF_KEY) || 'normal';
  }
  function setQuizDifficulty(d) {
    localStorage.setItem(DIFF_KEY, d);
  }
  function getDifficultyMeta(d) {
    if (d === 'easy') return { count: 3, timer: 0, label: t('🌱 簡單 (3空)', '🌱 简单 (3空)', '🌱 Easy (3)') };
    if (d === 'hard') return { count: 6, timer: 90, label: t('🔥 挑戰 (6空·限時)', '🔥 挑战 (6空·限时)', '🔥 Hard (6)') };
    return { count: 4, timer: 0, label: t('⭐ 標準 (4空)', '⭐ 标准 (4空)', '⭐ Normal (4)') };
  }

  function getRecords() {
    try { return JSON.parse(localStorage.getItem(RECORDS_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveRecord(rec) {
    const list = getRecords();
    list.unshift(rec);
    if (list.length > 80) list.length = 80;
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(list)); } catch (e) {}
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

  function highlightActiveSlot() {
    slots.forEach((s, idx) => {
      const isCur = idx === activeSlotPos && !submitted;
      s.el.style.boxShadow = isCur ? '0 0 0 3px rgba(245, 158, 11, 0.55)' : 'none';
      if (isCur && hintMode) {
        s.el.textContent = s.answer;
        s.el.style.opacity = '0.55';
      } else if (!s.userVal && !submitted) {
        s.el.textContent = buildUnderlines(s.units, s.isEn);
        s.el.style.opacity = '1';
      }
    });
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
      return { sPos, el: item.el, origHtml, answer: item.text, units, isEn: item.isEn, userVal: null, bankId: null };
    });

    bankItems = slots.map((s, i) => ({ id: 'bk_' + i, word: s.answer, usedBySlotPos: null })).sort(() => Math.random() - 0.5);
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
    const dock = document.getElementById('quiz-exam-dock');
    if (dock) dock.remove();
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

  function handleBankPick(bankId) {
    if (!active || submitted) return;
    const bk = bankItems.find(b => b.id === bankId);
    if (!bk || bk.usedBySlotPos !== null) return;
    let targetPos = slots[activeSlotPos] && !slots[activeSlotPos].userVal ? activeSlotPos : slots.findIndex(s => !s.userVal);
    if (targetPos === -1) return;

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

    saveRecord({
      id: 'qz_' + Date.now(),
      learnerId: learner.id,
      learnerName: learner.avatar + ' ' + (typeof FamilyManager !== 'undefined' ? FamilyManager.getDisplayName(learner) : learner.name),
      storyId: (typeof currentStory !== 'undefined' && currentStory?.id) || '',
      storyTitle, score, rightCount, total, hintMode, createdAt: Date.now()
    });

    if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('win');
    try { window.dispatchEvent(new CustomEvent('reading:quiz-completed', { detail: { score, rightCount, total } })); } catch (e) {}

    if (total > 0 && rightCount === total && window.QuizTaskRegistry) {
      const allPassed = window.QuizTaskRegistry.markDone('fill_blank');
      renderDockPanel({ score, rightCount, total });
      if (!allPassed) {
        const nextTask = window.QuizTaskRegistry.getNextPendingTask();
        if (nextTask && typeof nextTask.start === 'function') {
          window.QuizTaskRegistry.setActiveTaskId(nextTask.id);
          const testedWords = slots.map(s => s.answer).filter(Boolean);
          nextTask.start({
            preferredWords: testedWords,
            onComplete: () => {
              window.QuizTaskRegistry.markDone(nextTask.id);
              window.QuizTaskRegistry.setActiveTaskId('fill_blank');
              renderDockPanel({ score, rightCount, total });
            },
            onCancel: () => {
              window.QuizTaskRegistry.setActiveTaskId('fill_blank');
              renderDockPanel({ score, rightCount, total });
            }
          });
        }
      }
      return;
    }
    renderDockPanel({ score, rightCount, total });
  }

  function showHistoryModal() {
    document.getElementById('quiz-history-modal')?.remove();
    const list = getRecords();
    const m = document.createElement('div');
    m.id = 'quiz-history-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
    const rowsHtml = list.length === 0
      ? '<div style="text-align:center;color:#94A3B8;padding:24px 0;font-size:14px;">' + t('暫無測驗記錄！', '暂无测验记录！', 'No records yet!') + '</div>'
      : list.map(r => '<div style="background:#fff;border:1px solid #FDE68A;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;"><div><div style="font-size:14px;font-weight:bold;color:#1E293B;">' + r.storyTitle + '</div><div style="font-size:12px;color:#64748B;">' + r.learnerName + ' · ' + new Date(r.createdAt).toLocaleDateString() + '</div></div><div style="font-size:18px;font-weight:900;color:' + (r.score >= 80 ? '#16A34A' : '#D97706') + ';">' + r.score + '分</div></div>').join('');
    m.innerHTML = '<div style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:420px;width:100%;max-height:80vh;display:flex;flex-direction:column;padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;"><h4 style="margin:0;color:#78350F;">🏆 ' + t('測驗成績記錄', '测验成绩记录', 'Score History') + '</h4><button type="button" id="qz-hist-close" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:28px;height:28px;cursor:pointer;">✕</button></div><div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div></div>';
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

    function buildTabsHtml() {
      if (!window.QuizTaskRegistry) return '';
      const tasks = window.QuizTaskRegistry.getActiveTasks();
      if (tasks.length <= 1) return '';
      const curTid = window.QuizTaskRegistry.getActiveTaskId();
      const langNow = getLang();
      return '<div id="qz-subtask-bar" style="display:flex;gap:6px;margin-bottom:8px;padding:4px;background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:12px;overflow-x:auto;">' +
        tasks.map((tk, i) => {
          const done = window.QuizTaskRegistry.isDone(tk.id);
          const isCur = curTid === tk.id;
          const lbl = (tk.labels && (tk.labels[langNow] || tk.labels.hk)) || tk.id;
          const badge = done ? '✅' : (tk.icon || ((i + 1) + '️⃣'));
          return '<button type="button" data-qz-task="' + tk.id + '" style="flex:1;min-width:96px;padding:6px 8px;border-radius:9px;border:1.5px solid ' + (done ? '#22C55E' : (isCur ? '#D97706' : '#FCD34D')) + ';background:' + (done ? '#DCFCE7' : (isCur ? '#F59E0B' : '#FFFFFF')) + ';color:' + (done ? '#15803D' : (isCur ? '#FFFFFF' : '#92400E')) + ';font-size:12px;font-weight:900;cursor:pointer;white-space:nowrap;">' + badge + ' ' + lbl + '</button>';
        }).join('') +
      '</div>';
    }

    function bindTabs(curRes = null) {
      dock.querySelectorAll('[data-qz-task]').forEach(btn => {
        btn.onclick = () => {
          const targetId = btn.dataset.qzTask;
          const tasks = window.QuizTaskRegistry.getActiveTasks();
          const curTask = tasks.find(x => x.id === window.QuizTaskRegistry.getActiveTaskId());
          const targetTask = tasks.find(x => x.id === targetId);
          if (!targetTask || targetId === window.QuizTaskRegistry.getActiveTaskId()) return;
          if (curTask && typeof curTask.isInProgress === 'function' && curTask.isInProgress()) {
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
            if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 當前測驗項目進行中，請先交卷或清空空格後再切換喔！', '🔒 当前测验项目进行中，请先交卷或清空空格后再切换哦！', '🔒 Finish or clear current task before switching!'));
            return;
          }
          window.QuizTaskRegistry.setActiveTaskId(targetId);
          renderDockPanel(curRes);
          if (targetId !== 'fill_blank' && typeof targetTask.start === 'function') {
            targetTask.start({
              preferredWords: slots.map(s => s.answer).filter(Boolean),
              onComplete: () => {
                window.QuizTaskRegistry.markDone(targetId);
                window.QuizTaskRegistry.setActiveTaskId('fill_blank');
                renderDockPanel(curRes);
              },
              onCancel: () => { window.QuizTaskRegistry.setActiveTaskId('fill_blank'); renderDockPanel(curRes); }
            });
          }
        };
      });
    }
    const filledCount = slots.filter(s => !!s.userVal).length;
    const allFilled = filledCount === slots.length;

    if (result) {
      dock.innerHTML = '<div style="max-width:640px;margin:0 auto;text-align:center;">' + buildTabsHtml() + '<div style="font-size:18px;font-weight:900;color:#78350F;margin-bottom:4px;">🎉 ' + t('測驗得分：', '测验得分：', 'Score: ') + '<span style="color:#16A34A;font-size:24px;">' + result.score + '</span> 分（' + result.rightCount + '/' + result.total + '）</div><div style="display:flex;justify-content:center;gap:10px;margin-top:10px;"><button type="button" id="qz-btn-retry" style="padding:8px 16px;border-radius:12px;border:none;background:#F59E0B;color:#fff;font-weight:bold;cursor:pointer;">🔄 ' + t('重做填空', '重做填空', 'Retry') + '</button><button type="button" id="qz-btn-hist" style="padding:8px 16px;border-radius:12px;border:1.5px solid #F59E0B;background:#FEF3C7;color:#92400E;font-weight:bold;cursor:pointer;">🏆 ' + t('記錄', '记录', 'Scores') + '</button><button type="button" id="qz-btn-done" style="padding:8px 16px;border-radius:12px;border:1px solid #CBD5E1;background:#fff;color:#475569;font-weight:bold;cursor:pointer;">🚪 ' + t('關閉', '关闭', 'Done') + '</button></div></div>';
      bindTabs(result);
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

    dock.innerHTML = '<div style="max-width:640px;margin:0 auto;">' + buildTabsHtml() + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;"><div style="display:inline-flex;align-items:center;gap:6px;"><label style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:bold;color:#78350F;cursor:pointer;background:#FEF3C7;padding:4px 10px;border-radius:99px;border:1px solid #FDE68A;"><input type="checkbox" id="qz-hint-chk" ' + (hintMode ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" /><span>💡 ' + t('提示模式', '提示模式', 'Hint') + '</span></label><span style="padding:4px 9px;border-radius:99px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;font-size:12px;font-weight:800;">' + getDifficultyMeta(getQuizDifficulty()).label + '</span></div><div style="display:flex;align-items:center;gap:6px;">' + (remainSeconds > 0 ? '<span id="qz-timer-badge" style="padding:3px 8px;border-radius:99px;border:1px solid #F59E0B;background:#FFFBEB;color:#B45309;font-size:12px;font-weight:900;">⏱️ ' + formatSec(remainSeconds) + '</span>' : '') + '<span style="font-size:12px;color:#92400E;font-weight:bold;">' + filledCount + '/' + slots.length + '</span><button type="button" id="qz-btn-hist" style="padding:4px 9px;border-radius:8px;border:1px solid #FDE68A;background:#fff;color:#92400E;font-size:12px;font-weight:bold;cursor:pointer;">🏆 ' + t('記錄', '记录', 'Scores') + '</button>' + submitHtml + '<button type="button" id="qz-btn-exit" style="padding:4px 9px;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:12px;font-weight:bold;cursor:pointer;">✕</button></div></div><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-height:130px;overflow-y:auto;padding:2px;">' + bankHtml + '</div></div>';

    bindTabs(null);
    dock.querySelector('#qz-hint-chk').onchange = (e) => { hintMode = e.target.checked; localStorage.setItem(HINT_PREF_KEY, hintMode ? 'true' : 'false'); highlightActiveSlot(); renderDockPanel(); };
    dock.querySelector('#qz-btn-hist').onclick = showHistoryModal;
    dock.querySelector('#qz-btn-exit').onclick = exitQuiz;
    const subBtn = dock.querySelector('#qz-btn-submit');
    if (subBtn) subBtn.onclick = submitQuiz;
    dock.querySelectorAll('[data-qz-bank]').forEach(btn => { btn.onclick = () => handleBankPick(btn.dataset.qzBank); });
  }
  function injectPluginSubSetting() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_OPT_ID)?.remove();
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('quiz_fill_blank')) return;
    const row = body.querySelector("button[onclick*='quiz_fill_blank']")?.closest('.setting-row');
    if (!row) return;
    const curDiff = getQuizDifficulty();
    const sub = document.createElement('div');
    sub.id = SUB_OPT_ID;
    sub.style.cssText = 'margin:2px 0 6px 0;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:6px;';
    sub.innerHTML = '<div style="font-size:12px;font-weight:bold;color:#78350F;">🎯 ' + t('詞彙填空難度等級：', '词汇填空难度等级：', 'Fill-in Difficulty:') + '</div><div style="display:flex;gap:6px;">' +
      ['easy', 'normal', 'hard'].map(d => '<button type="button" data-qz-diff="' + d + '" style="flex:1;padding:5px 6px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (curDiff === d ? '#D97706' : '#FDE68A') + ';background:' + (curDiff === d ? '#F59E0B' : '#FFFFFF') + ';color:' + (curDiff === d ? '#FFFFFF' : '#78350F') + ';">' + getDifficultyMeta(d).label + '</button>').join('') +
    '</div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-qz-diff]').forEach(b => { b.onclick = () => { setQuizDifficulty(b.dataset.qzDiff); injectPluginSubSetting(); }; });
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
      labels: { hk: '詞彙填空', cn: '词汇填空', en: 'Fill-in' },
      isInProgress: () => active && !submitted && Array.isArray(slots) && slots.some(s => s.userVal !== null && s.userVal !== ''),
      start: () => { if (!active) startQuiz(); else renderDockPanel(); },
      stop: () => { if (active) exitQuiz(); }
    });
  }
  window.addEventListener('reading:quiz-registry-ready', registerFillBlankToHub);
  registerFillBlankToHub();

  return {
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
