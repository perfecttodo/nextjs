PluginManager.define('quiz_exam', (() => {
  'use strict';

  const RECORDS_KEY = 'reading_quiz_records_v1';

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  window.QuizScoreCenter = {
    getRecords() {
      try { return JSON.parse(localStorage.getItem(RECORDS_KEY) || '[]'); } catch (e) { return []; }
    },
    addRecord(rec) {
      const list = this.getRecords();
      list.unshift(rec);
      if (list.length > 100) list.length = 100;
      try { localStorage.setItem(RECORDS_KEY, JSON.stringify(list)); } catch (e) {}
    },
    showModal() {
      document.getElementById('quiz-history-modal')?.remove();
      const list = this.getRecords();
      const m = document.createElement('div');
      m.id = 'quiz-history-modal';
      m.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.5);z-index:11000;display:flex;align-items:center;justify-content:center;padding:16px;';
      const rowsHtml = list.length === 0
        ? '<div style="text-align:center;color:#94A3B8;padding:24px 0;font-size:14px;">' + t('暫無測驗記錄，快去挑戰吧！', '暂无测验记录，快去挑战吧！', 'No records yet!') + '</div>'
        : list.map(r => '<div style="background:#fff;border:1px solid #FDE68A;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;"><div style="min-width:0;"><div style="font-size:14px;font-weight:bold;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r.storyTitle + (r.taskLabel ? ' · ' + r.taskLabel : '') + '</div><div style="font-size:12px;color:#64748B;">' + r.learnerName + ' · ' + new Date(r.createdAt).toLocaleDateString() + '</div></div><div style="font-size:17px;font-weight:900;color:' + (r.score >= 80 ? '#16A34A' : '#D97706') + ';">' + r.score + '分</div></div>').join('');
      m.innerHTML = '<div style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:420px;width:100%;max-height:80vh;display:flex;flex-direction:column;padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #FDE68A;padding-bottom:8px;"><h4 style="margin:0;color:#78350F;">🏆 ' + t('測驗成績記錄', '测验成绩记录', 'Quiz Score History') + '</h4><button type="button" id="qz-hist-close" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:28px;height:28px;font-weight:bold;cursor:pointer;">✕</button></div><div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div></div>';
      document.body.appendChild(m);
      m.querySelector('#qz-hist-close').onclick = () => m.remove();
      m.onclick = (e) => { if (e.target === m) m.remove(); };
    }
  };

  if (!window.QuizTaskRegistry) {
    const _tasks = new Map();
    const _doneSet = new Set();
    let _activeTaskId = '';

    window.QuizTaskRegistry = {
      registerTask(def) {
        if (!def || !def.id) return;
        _tasks.set(def.id, Object.assign({ order: 50, icon: '📝', labels: {} }, def));
        if (document.getElementById('quiz-exam-dock')) renderHubDock();
      },
      unregisterTask(id) {
        if (_tasks.delete(id)) {
          _doneSet.delete(id);
          if (document.getElementById('quiz-exam-dock')) renderHubDock();
        }
      },
      getActiveTasks() {
        return Array.from(_tasks.values())
          .filter(tk => (!tk.pluginId || (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled(tk.pluginId))) && (!tk.isAvailable || tk.isAvailable()))
          .sort((a, b) => (a.order || 50) - (b.order || 50));
      },
      resetSession() {
        _doneSet.clear();
        const first = this.getActiveTasks()[0];
        _activeTaskId = first ? first.id : '';
      },
      getActiveTaskId: () => _activeTaskId,
      setActiveTaskId: (id) => { _activeTaskId = id; },
      isDone: (id) => _doneSet.has(id),
      markDone: (id) => {
        _doneSet.add(id);
        const allTasks = window.QuizTaskRegistry.getActiveTasks();
        const allPassed = allTasks.length > 0 && allTasks.every(tk => _doneSet.has(tk.id));
        if (document.getElementById('quiz-exam-dock')) renderHubDock();
        if (allPassed) window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
        return allPassed;
      },
      getNextPendingTask() { return window.QuizTaskRegistry.getActiveTasks().find(tk => !_doneSet.has(tk.id)) || null; },
      getMountContainer: () => document.getElementById('quiz-subtask-body')
    };
  }
  window.renderAllPassedCelebration = renderAllPassedCelebration;
  function renderAllPassedCelebration() {
    document.getElementById('quiz-celebration-mask')?.remove();
    closeHubDock();
    try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('stage_clear', true); } catch (e) {}

    if (!document.getElementById('qz-cel-modal-style')) {
      const st = document.createElement('style');
      st.id = 'qz-cel-modal-style';
      st.textContent = `
        @keyframes qzCelPopIn {
          0% { opacity: 0; transform: scale(0.82) translateY(16px); }
          70% { opacity: 1; transform: scale(1.03) translateY(-2px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes qzTrophyBounce {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-6px) scale(1.08); }
        }
      `;
      document.head.appendChild(st);
    }

    const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const stTitle = curSt ? ((typeof getDisplayTitle === 'function') ? getDisplayTitle(curSt) : (curSt.title || '')) : '';
    const langNow = getLang();
    const tasks = window.QuizTaskRegistry.getActiveTasks();
    const badgesHtml = tasks.map(tk => {
      const lbl = (tk.labels && (tk.labels[langNow] || tk.labels.hk)) || tk.id;
      return '<span style="display:inline-flex;align-items:center;gap:4px;padding:5px 11px;border-radius:99px;background:#DCFCE7;color:#15803D;border:1px solid #86EFAC;font-size:12px;font-weight:800;">✅ ' + lbl + '</span>';
    }).join('');

    const mask = document.createElement('div');
    mask.id = 'quiz-celebration-mask';
    mask.style.cssText = 'position:fixed;inset:0;z-index:12000;background:rgba(15,23,42,0.58);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:18px;touch-action:none;';

    // 攔截遮罩區域外的點擊與觸控穿透，確保用戶只能點擊卡片內的操作按鈕
    mask.addEventListener('click', (e) => {
      if (e.target === mask) {
        e.preventDefault();
        e.stopPropagation();
      }
    });

    mask.innerHTML =
      '<div style="width:100%;max-width:400px;text-align:center;padding:24px 18px 20px 18px;background:linear-gradient(180deg,#FFFDF7 0%,#FEF3C7 100%);border:3px solid #F59E0B;border-radius:24px;box-shadow:0 20px 48px rgba(15,23,42,0.38);animation:qzCelPopIn 0.38s cubic-bezier(0.22,1,0.36,1) forwards;">' +
        '<div style="font-size:54px;line-height:1.1;margin-bottom:8px;display:inline-block;animation:qzTrophyBounce 1.4s ease-in-out infinite;">🏆🎉⭐</div>' +
        '<div style="font-size:21px;font-weight:900;color:#78350F;margin-bottom:6px;">' +
          t('太棒了！全部測驗過關！', '太棒了！全部测验过关！', 'Awesome! All Quizzes Passed!') +
        '</div>' +
        (stTitle ? '<div style="font-size:14px;font-weight:800;color:#B45309;margin-bottom:14px;">《' + stTitle + '》</div>' : '') +
        '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-bottom:20px;">' + badgesHtml + '</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px;">' +
          '<button type="button" id="qz-cel-home" style="width:100%;padding:13px 16px;border-radius:14px;border:none;background:#F59E0B;color:#FFFFFF;font-size:16px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(217,119,6,0.35);">🏠 ' +
            t('返回主頁選書', '返回主页选书', 'Back to Home') +
          '</button>' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" id="qz-cel-next" style="flex:1;padding:11px 12px;border-radius:12px;border:2px solid #16A34A;background:#DCFCE7;color:#15803D;font-size:14px;font-weight:900;cursor:pointer;">📖 ' +
              t('下一篇故事', '下一篇故事', 'Next Story') +
            '</button>' +
            '<button type="button" id="qz-cel-retry" style="flex:1;padding:11px 12px;border-radius:12px;border:1.5px solid #CBD5E1;background:#FFFFFF;color:#475569;font-size:14px;font-weight:800;cursor:pointer;">🔄 ' +
              t('再練一次', '再练一次', 'Retry') +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(mask);

    mask.querySelector('#qz-cel-home').onclick = () => {
      window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
      mask.remove();
      document.getElementById('btn-back')?.click();
    };
    mask.querySelector('#qz-cel-next').onclick = () => {
      mask.remove();
      const nextBtn = document.getElementById('btn-next-story');
      if (nextBtn) nextBtn.click();
      else document.getElementById('btn-back')?.click();
    };
    mask.querySelector('#qz-cel-retry').onclick = () => {
      mask.remove();
      window.QuizTaskRegistry.resetSession();
      renderHubDock();
      const first = window.QuizTaskRegistry.getActiveTasks()[0];
      if (first) activateTask(first.id);
    };
  }

  function closeHubDock() {
    document.getElementById('quiz-celebration-mask')?.remove();
    window.QuizTaskRegistry?.getActiveTasks().forEach(tk => { if (typeof tk.stop === 'function') tk.stop(); });
    document.getElementById('quiz-exam-dock')?.remove();
  }

  function activateTask(targetId) {
    const tasks = window.QuizTaskRegistry.getActiveTasks();
    const curTask = tasks.find(x => x.id === window.QuizTaskRegistry.getActiveTaskId());
    const targetTask = tasks.find(x => x.id === targetId);
    if (!targetTask) return;

    if (curTask && curTask.id !== targetId && typeof curTask.isInProgress === 'function' && curTask.isInProgress()) {
      try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 當前測驗項目進行中，請先完成或清空後再切換其他項目喔！', '🔒 当前测验项目进行中，请先完成或清空后再切换其他项目哦！', '🔒 Finish or clear current task before switching!'));
      return;
    }

    if (curTask && curTask.id !== targetId && typeof curTask.stop === 'function') curTask.stop();
    window.QuizTaskRegistry.setActiveTaskId(targetId);
    renderHubDock();

    const bodyEl = document.getElementById('quiz-subtask-body');
    if (bodyEl) bodyEl.innerHTML = '';

    if (typeof targetTask.start === 'function') {
      targetTask.start({
        mountEl: bodyEl,
        onComplete: () => {
          const allPassed = window.QuizTaskRegistry.markDone(targetId);
          const next = !allPassed ? window.QuizTaskRegistry.getNextPendingTask() : null;
          if (next) {
            if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 已完成本項！自動切換至下一項測驗...', '✅ 已完成本项！自动切换至下一项测验...', '✅ Done! Moving to next quiz task...'));
            setTimeout(() => activateTask(next.id), 350);
          } else {
            window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
            setTimeout(() => renderAllPassedCelebration(), 260);
          }
        },
        onCancel: () => renderHubDock()
      });
    }
  }

  function renderHubDock() {
    let dock = document.getElementById('quiz-exam-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'quiz-exam-dock';
      dock.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9500;background:#FFFDF7;border-top:2px solid #F59E0B;box-shadow:0 -8px 28px rgba(120,80,20,0.18);padding:10px 14px calc(12px + env(safe-area-inset-bottom)) 14px;';
      document.body.appendChild(dock);
    }

    const tasks = window.QuizTaskRegistry.getActiveTasks();
    const curTid = window.QuizTaskRegistry.getActiveTaskId();
    const langNow = getLang();
    const tabsHtml = tasks.map((tk, i) => {
      const done = window.QuizTaskRegistry.isDone(tk.id);
      const isCur = curTid === tk.id;
      const lbl = (tk.labels && (tk.labels[langNow] || tk.labels.hk)) || tk.id;
      const badge = done ? '✅' : (tk.icon || ((i + 1) + '️⃣'));
      return '<button type="button" data-qz-hub-tab="' + tk.id + '" style="flex:1;min-width:92px;padding:6px 8px;border-radius:9px;border:1.5px solid ' + (done ? '#22C55E' : (isCur ? '#D97706' : '#FCD34D')) + ';background:' + (done ? '#DCFCE7' : (isCur ? '#F59E0B' : '#FFFFFF')) + ';color:' + (done ? '#15803D' : (isCur ? '#FFFFFF' : '#92400E')) + ';font-size:12px;font-weight:900;cursor:pointer;white-space:nowrap;">' + badge + ' ' + lbl + '</button>';
    }).join('');

    let bodySlot = dock.querySelector('#quiz-subtask-body');
    const preservedBodyHtml = bodySlot ? bodySlot.innerHTML : '';

    dock.innerHTML =
      '<div style="max-width:640px;margin:0 auto;">' +
        '<div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">' +
          '<div id="qz-subtask-bar" style="flex:1;display:flex;gap:6px;padding:4px;background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:12px;overflow-x:auto;">' + tabsHtml + '</div>' +
          '<button type="button" id="qz-hub-hist" style="padding:7px 9px;border-radius:10px;border:1.5px solid #FDE68A;background:#FFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;flex-shrink:0;">🏆</button>' +
          '<button type="button" id="qz-hub-close" style="padding:7px 10px;border-radius:10px;border:1.5px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:12px;font-weight:800;cursor:pointer;flex-shrink:0;">✕</button>' +
        '</div>' +
        '<div id="quiz-subtask-body"></div>' +
      '</div>';

    bodySlot = dock.querySelector('#quiz-subtask-body');
    if (preservedBodyHtml) bodySlot.innerHTML = preservedBodyHtml;
    dock.querySelector('#qz-hub-hist').onclick = () => window.QuizScoreCenter.showModal();
    dock.querySelector('#qz-hub-close').onclick = closeHubDock;
    dock.querySelectorAll('[data-qz-hub-tab]').forEach(btn => { btn.onclick = () => activateTask(btn.dataset.qzHubTab); });
  }

  try { window.dispatchEvent(new CustomEvent('reading:quiz-registry-ready')); } catch (e) {}

  function ensureQuizButton() {
    const readBtn = document.getElementById('btn-read-along') || document.getElementById('btn-play-tts');
    if (!readBtn || !readBtn.parentElement) return;
    let qBtn = document.getElementById('btn-story-quiz');
    if (!qBtn) {
      qBtn = document.createElement('button');
      qBtn.id = 'btn-story-quiz';
      qBtn.type = 'button';
      qBtn.className = readBtn.className;
      qBtn.style.marginLeft = '6px';
      readBtn.insertAdjacentElement('afterend', qBtn);
      qBtn.addEventListener('click', () => {
        const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
        if (typeof window.isQuizStepLockedForUI === 'function' && curSt && curSt.id && window.isQuizStepLockedForUI(curSt.id)) {
          try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成前置閱讀步驟，即可解鎖測驗！', '🔒 请先完成前置阅读步骤，即可解锁测验！', '🔒 Finish previous reading step first!'));
          return;
        }
        const tasks = window.QuizTaskRegistry.getActiveTasks();
        if (tasks.length === 0) {
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 請先在高級設定啟用至少一項測驗子插件！', '⚠️ 请先在高级设置启用至少一项测验子插件！', '⚠️ Enable at least one quiz sub-plugin!'));
          return;
        }
        if (document.getElementById('quiz-exam-dock')) { closeHubDock(); return; }
        window.QuizTaskRegistry.resetSession();
        renderHubDock();
        activateTask(tasks[0].id);
      });
    }

    const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const locked = typeof window.isQuizStepLockedForUI === 'function' && curSt && curSt.id && window.isQuizStepLockedForUI(curSt.id);
    if (locked) {
      qBtn.dataset.stepLocked = '1';
      qBtn.style.background = '#F1F5F9'; qBtn.style.color = '#64748B'; qBtn.style.border = '2px dashed #CBD5E1'; qBtn.style.boxShadow = 'none';
      qBtn.innerHTML = '<span class="icon">🔒</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
    } else {
      delete qBtn.dataset.stepLocked;
      qBtn.style.background = '#FEF3C7'; qBtn.style.color = '#92400E'; qBtn.style.border = '2px solid #F59E0B';
      qBtn.innerHTML = '<span class="icon">📝</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
    }
    try { window.dispatchEvent(new CustomEvent('reading:quiz-btn-ready')); } catch (e) {}
  }

  function bindMemberSwitchSync() {
    if (typeof FamilyManager === 'undefined' || FamilyManager.__qzMemberHooked) return;
    FamilyManager.__qzMemberHooked = true;
    ['setActiveMember', 'addMember', 'deleteMember'].forEach(fnName => {
      if (typeof FamilyManager[fnName] === 'function') {
        const orig = FamilyManager[fnName].bind(FamilyManager);
        FamilyManager[fnName] = (...args) => {
          const res = orig(...args);
          setTimeout(() => {
            closeHubDock();
            ensureQuizButton();
            window.dispatchEvent(new CustomEvent('reading:steps-changed'));
          }, 30);
          return res;
        };
      }
    });
  }
  bindMemberSwitchSync();

    const hubFooterSettings = [{
    key: 'wordBankAudioAndHint',
    type: 'footer_bar',
    labels: { hk: '🔊 詞庫讀音 / 提示模式', cn: '🔊 词库读音 / 提示模式', en: '🔊 Word Audio & Hint Mode' },
    toggle: {
      get: () => localStorage.getItem('reading_quiz_bank_speak_v1') !== 'false',
      set: (v) => localStorage.setItem('reading_quiz_bank_speak_v1', v ? 'true' : 'false'),
      onLabels: { hk: '讀音開', cn: '读音开', en: 'Audio ON' },
      offLabels: { hk: '讀音關', cn: '读音关', en: 'Audio OFF' }
    },
    select: {
      get: () => localStorage.getItem('reading_quiz_hint_mode_v1') || 'audio',
      set: (v) => localStorage.setItem('reading_quiz_hint_mode_v1', v),
      options: [
        { value: 'audio', labels: { hk: '讀音提示', cn: '读音提示', en: 'Audio Hint' } },
        { value: 'meaning', labels: { hk: '釋義提示', cn: '释义提示', en: 'Meaning Hint' } },
        { value: 'none', labels: { hk: '無提示', cn: '无提示', en: 'No Hint' } }
      ]
    }
  }];
  return {
    footerSettings: hubFooterSettings,
    mount: () => { bindMemberSwitchSync(); ensureQuizButton(); setTimeout(ensureQuizButton, 120); const _regQuizStep = () => {
      if (window.StoryStepRegistry) {
        window.StoryStepRegistry.registerStep({ id: 'quiz', pluginId: 'quiz_exam', order: 30, btnId: 'btn-story-quiz', labels: { hk: '測驗', cn: '测验', en: 'Quiz' }, icons: { active: '📝', locked: '🔒' } });
        return true;
      }
      return false;
    };
    if (!_regQuizStep()) setTimeout(_regQuizStep, 80); },
    unmount: () => { if (window.StoryStepRegistry) window.StoryStepRegistry.unregisterStep('quiz'); closeHubDock(); document.getElementById('btn-story-quiz')?.remove(); },
    onStoryOpen: () => { bindMemberSwitchSync(); closeHubDock(); ensureQuizButton(); setTimeout(ensureQuizButton, 120); },
    onLangChange: () => { ensureQuizButton(); if (document.getElementById('quiz-exam-dock')) renderHubDock(); }
  };
})());
