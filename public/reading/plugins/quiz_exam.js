PluginManager.define('quiz_exam', (() => {
  'use strict';

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  if (!window.QuizTaskRegistry) {
    const _tasks = new Map();
    const _doneSet = new Set();
    let _activeTaskId = '';

    window.QuizTaskRegistry = {
      registerTask(def) {
        if (!def || !def.id) return;
        _tasks.set(def.id, Object.assign({ order: 50, icon: '📝', labels: {} }, def));
        window.dispatchEvent(new CustomEvent('reading:quiz-tasks-changed'));
      },
      unregisterTask(id) {
        if (_tasks.delete(id)) {
          _doneSet.delete(id);
          window.dispatchEvent(new CustomEvent('reading:quiz-tasks-changed'));
        }
      },
      getActiveTasks() {
        return Array.from(_tasks.values())
          .filter(tk => (!tk.pluginId || (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled(tk.pluginId))) && (!tk.isAvailable || tk.isAvailable()))
          .sort((a, b) => (a.order || 50) - (b.order || 50));
      },
      resetSession() {
        _doneSet.clear();
        const first = window.QuizTaskRegistry.getActiveTasks()[0];
        _activeTaskId = first ? first.id : '';
      },
      getActiveTaskId: () => _activeTaskId,
      setActiveTaskId: (id) => { _activeTaskId = id; },
      isDone: (id) => _doneSet.has(id),
      markDone: (id) => {
        _doneSet.add(id);
        const allTasks = window.QuizTaskRegistry.getActiveTasks();
        const allPassed = allTasks.length > 0 && allTasks.every(tk => _doneSet.has(tk.id));
        if (allPassed) {
          window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
        }
        return allPassed;
      },
      getNextPendingTask() {
        return window.QuizTaskRegistry.getActiveTasks().find(tk => !_doneSet.has(tk.id)) || null;
      }
    };
  }

  try { window.dispatchEvent(new CustomEvent('reading:quiz-registry-ready')); } catch (e) {}

  function ensureQuizButton() {
    const readBtn = document.getElementById('btn-read-along');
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
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先點擊「🎤 自己讀」完成朗讀，即可解鎖測驗！', '🔒 请先点击「🎤 自己读」完成朗读，即可解锁测验！', '🔒 Finish "Read Along" first!'));
          return;
        }
        const tasks = window.QuizTaskRegistry.getActiveTasks();
        if (tasks.length === 0) {
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 請先在高級設定啟用至少一項測驗子插件！', '⚠️ 请先在高级设置启用至少一项测验子插件！', '⚠️ Enable at least one quiz sub-plugin in Settings!'));
          return;
        }
        const existingDock = document.getElementById('quiz-exam-dock');
        if (existingDock) {
          tasks.forEach(tk => { if (typeof tk.stop === 'function') tk.stop(); });
          existingDock.remove();
          return;
        }
        window.QuizTaskRegistry.resetSession();
        const firstTask = tasks[0];
        if (firstTask && typeof firstTask.start === 'function') firstTask.start();
      });
    }

    const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const locked = typeof window.isQuizStepLockedForUI === 'function' && curSt && curSt.id && window.isQuizStepLockedForUI(curSt.id);
    if (locked) {
      qBtn.dataset.stepLocked = '1';
      qBtn.style.background = '#F1F5F9';
      qBtn.style.color = '#64748B';
      qBtn.style.border = '2px dashed #CBD5E1';
      qBtn.style.boxShadow = 'none';
      qBtn.innerHTML = '<span class="icon">🔒</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
    } else {
      delete qBtn.dataset.stepLocked;
      qBtn.style.background = '#FEF3C7';
      qBtn.style.color = '#92400E';
      qBtn.style.border = '2px solid #F59E0B';
      qBtn.innerHTML = '<span class="icon">📝</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
    }
    try { window.dispatchEvent(new CustomEvent('reading:quiz-btn-ready')); } catch (e) {}
  }

  return {
    mount: () => { ensureQuizButton(); setTimeout(ensureQuizButton, 120); },
    unmount: () => {
      window.QuizTaskRegistry?.getActiveTasks().forEach(tk => { if (typeof tk.stop === 'function') tk.stop(); });
      document.getElementById('quiz-exam-dock')?.remove();
      document.getElementById('btn-story-quiz')?.remove();
    },
    onStoryOpen: () => { ensureQuizButton(); setTimeout(ensureQuizButton, 120); },
    onLangChange: () => ensureQuizButton()
  };
})());
