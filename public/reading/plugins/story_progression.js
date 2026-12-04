PluginManager.define('story_progression', (() => {
  'use strict';

  const CFG_KEY = 'reading_story_prog_cfg_v1';
  const DONE_KEY = 'reading_story_prog_done_v1';
  const QUIZ_REC_KEY = 'reading_quiz_records_v1';

  let lastQuizLen = 0;
  let quizPollTimer = null;

  function getCfg() {
    try {
      return Object.assign({
        rule: 'three_step',
        lockLevels: true,
        stepUnlock: true
      }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
    } catch (e) {
      if (!window.__spQuizBound) {
    window.__spQuizBound = true;
    window.addEventListener('reading:quiz-completed', (e) => {
      const det = e && e.detail ? e.detail : null;
      const isAllCorrect = det && typeof det.total === 'number' && det.total > 0 && det.rightCount === det.total;
      if (!isAllCorrect) return;
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (cur && cur.id) recordStepDone(cur.id, 'quiz');
    });
  }

  return { rule: 'listen_or_read' };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function getDoneMap() {
    try { return JSON.parse(localStorage.getItem(DONE_KEY) || '{}'); } catch (e) { return {}; }
  }

  function saveDoneMap(map) {
    try { localStorage.setItem(DONE_KEY, JSON.stringify(map)); } catch (e) {}
  }

  function getCurUid() {
    return (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';
  }

  function t(hk, cn, en) {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    const l = vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  }

  function getUserProgress(uid = getCurUid()) {
    const all = getDoneMap();
    if (!all[uid]) all[uid] = { listened: [], read: [], quizPassed: [], passed: [] };
    if (!Array.isArray(all[uid].listened)) all[uid].listened = Array.isArray(all[uid].passed) ? [...all[uid].passed] : [];
    if (!Array.isArray(all[uid].read)) all[uid].read = [];
    if (!Array.isArray(all[uid].quizPassed)) all[uid].quizPassed = [];
    if (!Array.isArray(all[uid].passed)) all[uid].passed = [];
    return all[uid];
  }

  function getStoryStepStatus(storyId, uid = getCurUid()) {
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    if (!enabled || !getCfg().stepUnlock || !storyId) return { readLocked: false, quizLocked: false };
    const prog = getUserProgress(uid);
    return { readLocked: !prog.listened.includes(storyId), quizLocked: !prog.read.includes(storyId) };
  }

  function syncReaderActionLocks() {
    const readBtn = document.getElementById('btn-read-along');
    const quizBtn = document.getElementById('btn-story-quiz');
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const st = getStoryStepStatus(cur && cur.id ? cur.id : '');

    if (readBtn && !(typeof isReadingAlong !== 'undefined' && isReadingAlong) && readBtn.dataset.quotaDone !== '1') {
      if (st.readLocked) {
        readBtn.dataset.stepLocked = '1';
        readBtn.style.setProperty('background', '#F1F5F9', 'important');
        readBtn.style.setProperty('color', '#64748B', 'important');
        const ico = readBtn.querySelector('.icon'), lbl = readBtn.querySelector('.label');
        if (ico) ico.textContent = '🔒';
        if (lbl) lbl.textContent = t('聽完解鎖自己讀', '听完解锁自己读', 'Listen to Unlock');
      } else if (readBtn.dataset.stepLocked === '1') {
        delete readBtn.dataset.stepLocked;
        readBtn.style.removeProperty('background'); readBtn.style.removeProperty('color');
        const ico = readBtn.querySelector('.icon');
        if (ico) ico.textContent = '🎤';
        if (typeof applyUiLanguage === 'function') applyUiLanguage();
      }
    }

    if (quizBtn && !document.getElementById('quiz-exam-dock') && quizBtn.dataset.quotaDone !== '1') {
      if (st.quizLocked) {
        quizBtn.dataset.stepLocked = '1';
        quizBtn.style.setProperty('background', '#F1F5F9', 'important');
        quizBtn.style.setProperty('color', '#64748B', 'important');
        quizBtn.style.setProperty('border', '2px dashed #CBD5E1', 'important');
        quizBtn.innerHTML = '<span class="icon">🔒</span><span class="label">' + t('讀完解鎖測驗', '读完解锁测验', 'Read to Unlock') + '</span>';
      } else if (quizBtn.dataset.stepLocked === '1') {
        delete quizBtn.dataset.stepLocked;
        quizBtn.style.setProperty('background', '#FEF3C7', 'important');
        quizBtn.style.setProperty('color', '#92400E', 'important');
        quizBtn.style.setProperty('border', '2px solid #F59E0B', 'important');
        quizBtn.innerHTML = '<span class="icon">📝</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
      }
    }
  }

  function isStoryPassed(storyId, uid = getCurUid()) {
    if (!storyId) return true;
    const prog = getUserProgress(uid);
    const rule = getCfg().rule;
    if (rule === 'three_step') return prog.listened.includes(storyId) && prog.read.includes(storyId) && prog.quizPassed.includes(storyId);
    if (rule === 'read_only') {
      return prog.read.includes(storyId);
    }
    if (rule === 'read_and_quiz') {
      return prog.read.includes(storyId) && prog.quizPassed.includes(storyId);
    }
    return prog.listened.includes(storyId) || prog.read.includes(storyId) || prog.passed.includes(storyId);
  }

  function recordStepDone(storyId, stepType) {
    if (!storyId) return;
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;
    const wasPassed = isStoryPassed(storyId);
    const all = getDoneMap();
    const uid = getCurUid();
    const prog = getUserProgress(uid);

    if (stepType === 'listen' && !prog.listened.includes(storyId)) prog.listened.push(storyId);
    if (stepType === 'read' && !prog.read.includes(storyId)) prog.read.push(storyId);
    if (stepType === 'quiz' && !prog.quizPassed.includes(storyId)) prog.quizPassed.push(storyId);

    all[uid] = prog;
    saveDoneMap(all);

    const nowPassed = isStoryPassed(storyId);
    if (!wasPassed && nowPassed) {
      if (!prog.passed.includes(storyId)) {
        prog.passed.push(storyId);
        all[uid] = prog;
        saveDoneMap(all);
      }
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🎉 恭喜過關！已解鎖下一個故事！', '🎉 恭喜过关！已解锁下一个故事！', '🎉 Stage Cleared! Next story unlocked!'));
      }
    } else if (!nowPassed) {
      if (stepType === 'listen' && getCfg().stepUnlock && typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎉 聽完故事啦！已解鎖「🎤 自己讀」！', '🎉 听完故事啦！已解锁「🎤 自己读」！', '🎉 Listened! Read Along unlocked!'));
      else if (stepType === 'read' && typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎉 自己讀完成！已解鎖「📝 測驗」，通過即可解鎖下一篇！', '🎉 自己读完成！已解锁「📝 测验」，通过即可解锁下一篇！', '🎉 Read done! Quiz unlocked!'));
      else if (stepType === 'quiz' && typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 測驗通過！完成前面步驟即可解鎖下一篇！', '✅ 测验通过！完成前面步骤即可解锁下一篇！', '✅ Quiz passed!'));
    }
    syncReaderActionLocks();
    if (false) {
      if (stepType === 'read' && typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('✅ 自己讀已完成！再通過「📝 測驗」即可解鎖下一篇喔！', '✅ 自己读已完成！再通过「📝 测验」即可解锁下一篇哦！', '✅ Read done! Pass the Quiz to unlock next!'));
      } else if (stepType === 'quiz' && typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('✅ 測驗已通過！還需完成「🎤 自己讀」即可解鎖下一篇喔！', '✅ 测验已通过！还需完成「🎤 自己读」即可解锁下一篇哦！', '✅ Quiz passed! Finish Read Along to unlock next!'));
      }
    }
    refreshAllCardsLockUI();
  }

  // 獲取某個等級下的有序故事列表並判斷指定故事是否已解鎖
  function isLevelCompleted(lvl, uid = getCurUid()) {
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const sameLvl = list.filter(s => Number(s.level || 1) === Number(lvl));
    if (sameLvl.length === 0) return false;
    return sameLvl.every(s => isStoryPassed(s.id, uid));
  }

  function getLevelUnlockStatus(targetLvl, uid = getCurUid()) {
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    const lv = Number(targetLvl || 1);
    if (!enabled || !getCfg().lockLevels || lv <= 1) return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
    for (let prev = 1; prev < lv; prev++) {
      if (!isLevelCompleted(prev, uid)) {
        const list = Array.isArray(window.allStories) ? window.allStories : [];
        const sameLvl = list.filter(s => Number(s.level || 1) === prev);
        const doneCount = sameLvl.filter(s => isStoryPassed(s.id, uid)).length;
        return { locked: true, prevLvl: prev, doneCount, totalCount: sameLvl.length };
      }
    }
    return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
  }

  function refreshLevelTabsLockUI() {
    document.querySelectorAll('#level-tabs .level-tab').forEach(btn => {
      const lv = Number(btn.dataset.lvl || 1);
      const st = getLevelUnlockStatus(lv);
      const rawTxt = btn.textContent.replace(/^🔒\s*/, '');
      if (st.locked) {
        btn.dataset.lvlLocked = '1';
        btn.style.opacity = '0.62';
        btn.textContent = '🔒 ' + rawTxt;
      } else {
        delete btn.dataset.lvlLocked;
        btn.style.opacity = '';
        btn.textContent = rawTxt;
      }
    });
  }

  function getStoryLockStatus(storyId) {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) {
      return { locked: false, passed: false, prevTitle: '' };
    }
    const list = Array.isArray(window.allStories) ? window.allStories : ((typeof allStories !== 'undefined' && Array.isArray(allStories)) ? allStories : []);
    const target = list.find(s => s.id === storyId);
    if (!target) return { locked: false, passed: isStoryPassed(storyId), prevTitle: '' };

    const lvl = Number(target.level || 1);
    const sameLvlList = list.filter(s => Number(s.level || 1) === lvl);
    const idx = sameLvlList.findIndex(s => s.id === storyId);
    const passed = isStoryPassed(storyId);

    const lvGate = getLevelUnlockStatus(lvl);
    if (lvGate.locked) {
      return { locked: true, passed, prevTitle: 'Lv.' + lvGate.prevLvl + ' (' + lvGate.doneCount + '/' + lvGate.totalCount + ')' };
    }
    if (idx <= 0) return { locked: false, passed, prevTitle: '' };
    const prevStory = sameLvlList[idx - 1];
    const prevPassed = isStoryPassed(prevStory.id);
    const prevTitle = (typeof getDisplayTitle === 'function') ? getDisplayTitle(prevStory) : (prevStory.title || prevStory.id);
    return { locked: !prevPassed, passed, prevTitle };
  }
  function extractCardStoryId(card, fallbackIdx = 0) {
    if (!card) return '';
    if (card.dataset.storyId) return card.dataset.storyId;
    if (card.dataset.id) return card.dataset.id;
    const onclickStr = card.getAttribute('onclick') || '';
    const m = onclickStr.match(/openStory\(['"]([^'"]+)['"]/);
    if (m) return m[1];
    const lvl = Number(document.querySelector('#level-tabs .level-tab.active')?.dataset.lvl || 1);
    const list = Array.isArray(window.allStories) ? window.allStories.filter(s => Number(s.level || 1) === lvl) : [];
    return list[fallbackIdx] ? list[fallbackIdx].id : '';
  }

  function refreshAllCardsLockUI() {
    refreshLevelTabsLockUI();
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    const cards = Array.from(document.querySelectorAll('#story-grid .story-card'));
    cards.forEach((card, idx) => {
      const sid = extractCardStoryId(card, idx);
      if (!sid) return;
      card.dataset.storyId = sid;

      const oldBadge = card.querySelector('.prog-lock-overlay');
      if (oldBadge) oldBadge.remove();
      card.style.opacity = '';
      card.style.filter = '';

      if (!enabled) return;
      const st = getStoryLockStatus(sid);
      card.style.position = 'relative';

      if (st.locked) {
        card.style.opacity = '0.68';
        card.style.filter = 'grayscale(35%)';
        const ov = document.createElement('div');
        ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;inset:0;border-radius:20px;background:rgba(15,23,42,0.45);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px;color:#fff;text-align:center;pointer-events:none;backdrop-filter:blur(1.5px);';
        ov.innerHTML = '<div style="font-size:26px;margin-bottom:4px;">🔒</div><div style="font-size:11px;font-weight:800;background:rgba(15,23,42,0.78);padding:3px 8px;border-radius:99px;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + t('完成上一篇解鎖', '完成上一篇解锁', 'Finish Prev to Unlock') + '</div>';
        card.appendChild(ov);
      } else if (st.passed) {
        const ov = document.createElement('div');
        ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;top:10px;right:10px;background:#16A34A;color:#fff;font-size:11px;font-weight:900;padding:2px 8px;border-radius:99px;box-shadow:0 2px 6px rgba(22,163,74,0.35);pointer-events:none;';
        ov.textContent = '✅ ' + t('已過關', '已过关', 'Passed');
        card.appendChild(ov);
      }
    });
  }

  function injectSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('story-prog-subopt')) return;
    const btn = body.querySelector("button[onclick*='story_progression']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const cfg = getCfg();
    const curMode = cfg.rule === 'three_step' ? 'three_step' : (cfg.rule === 'read_and_quiz' ? 'read_and_quiz' : 'listen_or_read');

    const sub = document.createElement('div');
    sub.id = 'story-prog-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:9px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';

    const modes = [
      { id: 'three_step',     title: t('🪜 三步闖關', '🪜 三步闯关', '🪜 3-Step'),      desc: t('聽故事→自己讀→測驗全對', '听故事→自己读→测验全对', 'Listen → Read → Quiz') },
      { id: 'read_and_quiz',  title: t('📝 讀＋測過關', '📝 读＋测过关', '📝 Read+Quiz'), desc: t('完成自己讀與測驗全對', '完成自己读与测验全对', 'Read + Quiz 100%') },
      { id: 'listen_or_read', title: t('🎧 輕鬆聽讀', '🎧 轻松听读', '🎧 Easy'),        desc: t('聽完或自己讀完即可', '听完或自己读完即可', 'Listen or Read') }
    ];
    const activeDesc = (modes.find(m => m.id === curMode) || modes[0]).desc;

    sub.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">' +
        modes.map(m => {
          const on = curMode === m.id;
          return '<button type="button" data-sp-mode="' + m.id + '" style="flex:1;padding:5px 4px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (on ? '#D97706' : '#FDE68A') + ';background:' + (on ? '#F59E0B' : '#FFFFFF') + ';color:' + (on ? '#FFFFFF' : '#78350F') + ';">' + m.title + '</button>';
        }).join('') +
      '</div>' +
      '<div style="font-size:11px;color:#92400E;background:#FEF3C7;padding:4px 8px;border-radius:6px;">💡 ' + activeDesc + '</div>' +
      '<label for="sp-chk-lock-levels" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0;">' +
        '<input type="checkbox" id="sp-chk-lock-levels" ' + (cfg.lockLevels ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" />' +
        '<span>🏆 ' + t('跨等級順序解鎖（通關前級才開下級）', '跨等级顺序解锁（通关前级才开下级）', 'Unlock Levels sequentially') + '</span>' +
      '</label>' +
      '<div style="display:flex;gap:6px;padding-top:4px;border-top:1px dashed #FDE68A;">' +
        '<button type="button" id="sp-btn-unlock-all" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #86EFAC;background:#DCFCE7;color:#15803D;font-size:11px;font-weight:bold;cursor:pointer;">🔓 ' + t('全部解鎖', '全部解锁', 'Unlock All') + '</button>' +
        '<button type="button" id="sp-btn-reset" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:11px;font-weight:bold;cursor:pointer;">🔄 ' + t('重置進度', '重置进度', 'Reset') + '</button>' +
      '</div>';

    row.insertAdjacentElement('afterend', sub);

    sub.querySelectorAll('[data-sp-mode]').forEach(b => {
      b.onclick = () => {
        const m = b.dataset.spMode;
        saveCfg({ rule: m, stepUnlock: m === 'three_step' });
        sub.remove();
        injectSubSettings();
        refreshAllCardsLockUI();
        syncReaderActionLocks();
      };
    });

    sub.querySelector('#sp-chk-lock-levels').onchange = (e) => {
      saveCfg({ lockLevels: e.target.checked });
      refreshAllCardsLockUI();
    };

    sub.querySelector('#sp-btn-unlock-all').onclick = () => {
      const list = Array.isArray(window.allStories) ? window.allStories : [];
      const all = getDoneMap();
      const uid = getCurUid();
      all[uid] = { listened: list.map(s => s.id), read: list.map(s => s.id), quizPassed: list.map(s => s.id), passed: list.map(s => s.id) };
      saveDoneMap(all);
      refreshAllCardsLockUI();
      syncReaderActionLocks();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔓 已為當前小朋友解鎖全部故事！', '🔓 已为当前小朋友解锁全部故事！', '🔓 All unlocked!'));
    };

    sub.querySelector('#sp-btn-reset').onclick = () => {
      const all = getDoneMap();
      delete all[getCurUid()];
      saveDoneMap(all);
      refreshAllCardsLockUI();
      syncReaderActionLocks();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔄 已重置當前小朋友的闖關進度！', '🔄 已重置当前小朋友的闯关进度！', '🔄 Progress reset!'));
    };
  }

  // 在捕獲階段攔截未解鎖故事卡片及「下一篇」按鈕點擊
  document.addEventListener('click', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;


    const lvlTab = e.target.closest('#level-tabs .level-tab');
    if (lvlTab) {
      const targetLv = Number(lvlTab.dataset.lvl || 1);
      const lvSt = getLevelUnlockStatus(targetLv);
      if (lvSt.locked) {
        storyId.preventDefault();
        storyId.stopImmediatePropagation();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('🔒 請先完成 Lv.' + lvSt.prevLvl + ' 的全部故事（進度 ' + lvSt.doneCount + '/' + lvSt.totalCount + '）即可解鎖！', '🔒 请先完成 Lv.' + lvSt.prevLvl + ' 的全部故事（进度 ' + lvSt.doneCount + '/' + lvSt.totalCount + '）即可解锁！', '🔒 Complete all Lv.' + lvSt.prevLvl + ' stories (' + lvSt.doneCount + '/' + lvSt.totalCount + ') first!'));
        }
        return;
      }
    }

    const card = e.target.closest('#story-grid .story-card, #quick-story-list [data-id], #quick-story-list [onclick*="openStory"]');
    if (card) {
      const allCards = Array.from(document.querySelectorAll('#story-grid .story-card'));
      const sid = extractCardStoryId(card, allCards.indexOf(card));
      if (sid) {
        const st = getStoryLockStatus(sid);
        if (st.locked) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
            CustomUI.showToast(t('🔒 請先完成《' + st.prevTitle + '》即可解鎖！', '🔒 请先完成《' + st.prevTitle + '》即可解锁！', '🔒 Complete "' + st.prevTitle + '" first!'));
          }
          return;
        }
      }
    }

    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (cur && cur.id) {
      const stepSt = getStoryStepStatus(cur.id);
      const readBtn = e.target.closest('#btn-read-along');
      if (readBtn && !(typeof isReadingAlong !== 'undefined' && isReadingAlong) && stepSt.readLocked) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎧 請先點擊「聽故事」完整聽完一遍，即可解鎖「🎤 自己讀」喔！', '🎧 请先点击「听故事」完整听完一遍，即可解锁「🎤 自己读」哦！', '🎧 Finish Listen first!'));
        return;
      }
      const quizBtn = e.target.closest('#btn-story-quiz');
      if (quizBtn && !document.getElementById('quiz-exam-dock') && stepSt.quizLocked) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎤 請先完成「自己讀」朗讀一遍，即可解鎖「📝 測驗」喔！', '🎤 请先完成「自己读」朗读一遍，即可解锁「📝 测验」哦！', '🎤 Finish Read Along first!'));
        return;
      }
    }
    const nextBtn = e.target.closest('#btn-next-story');
    if (nextBtn) {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (cur && cur.id && !isStoryPassed(cur.id)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('🔒 請先完成本篇故事，即可解鎖下一篇喔！', '🔒 请先完成本篇故事，即可解锁下一篇哦！', '🔒 Finish this story first to unlock the next!'));
        }
      }
    }
  }, true);

  // 監聽首頁故事網格重繪，自動疊加鎖定與過關角標
  const gridEl = document.getElementById('story-grid');
  if (gridEl && !gridEl.__spObs) {
    gridEl.__spObs = true;
    new MutationObserver(() => refreshAllCardsLockUI()).observe(gridEl, { childList: true });
  }

  const readQuizLen = () => { try { return JSON.parse(localStorage.getItem(QUIZ_REC_KEY) || '[]').length; } catch (e) { return 0; } };

  return {
    mount: () => {
      lastQuizLen = readQuizLen();
      injectSubSettings();
      refreshAllCardsLockUI();
      quizPollTimer = setInterval(() => {
        const nowLen = readQuizLen();
        if (nowLen > lastQuizLen) {
          lastQuizLen = nowLen;
          const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
          if (cur && cur.id) recordStepDone(cur.id, 'quiz');
        }
      }, 700);
    },
    unmount: () => {
      if (quizPollTimer) { clearInterval(quizPollTimer); quizPollTimer = null; }
      const sub = document.getElementById('story-prog-subopt');
      if (sub) sub.remove();
      refreshAllCardsLockUI();
    },
    onSettingsRender: () => { injectSubSettings(); },
    onStoryOpen: () => { setTimeout(syncReaderActionLocks, 80); },
    onLangChange: () => { setTimeout(() => { refreshAllCardsLockUI(); syncReaderActionLocks(); }, 60); },
    onStoryComplete: () => {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (!cur || !cur.id) return;
      const isRead = (typeof isReadingAlong !== 'undefined' && isReadingAlong);
      recordStepDone(cur.id, isRead ? 'read' : 'listen');
    }
  };
})());
