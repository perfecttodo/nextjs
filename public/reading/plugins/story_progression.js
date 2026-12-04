PluginManager.define('story_progression', (() => {
  'use strict';

  const CFG_KEY = 'reading_story_prog_cfg_v2';
  const DONE_KEY = 'reading_story_prog_done_v1';

  // ==================== 全局動態步驟註冊中心（開放擴展，插件啟用即加入、關閉即移除） ====================
  if (!window.StoryStepRegistry) {
    const _steps = new Map();
    window.StoryStepRegistry = {
      registerStep(def) {
        if (!def || !def.id) return;
        _steps.set(def.id, Object.assign({ order: 50, labels: {}, icons: { active: '✨', locked: '🔒' } }, def));
        window.dispatchEvent(new CustomEvent('reading:steps-changed'));
      },
      unregisterStep(id) {
        if (_steps.delete(id)) {
          window.dispatchEvent(new CustomEvent('reading:steps-changed'));
        }
      },
      getActiveSteps() {
        return Array.from(_steps.values())
          .filter(s => !s.pluginId || (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled(s.pluginId)))
          .sort((a, b) => (a.order || 50) - (b.order || 50));
      }
    };
  }

  // 註冊核心內建基礎步驟：1. 聽故事 (order: 10)  2. 自己讀 (order: 20)
  window.StoryStepRegistry.registerStep({
    id: 'listen',
    pluginId: null,
    order: 10,
    btnId: 'btn-play-tts',
    labels: { hk: '聽故事', cn: '听故事', en: 'Listen' },
    icons: { active: '🎧', locked: '🔒' }
  });
  window.StoryStepRegistry.registerStep({
    id: 'read',
    pluginId: null,
    order: 20,
    btnId: 'btn-read-along',
    labels: { hk: '自己讀', cn: '自己读', en: 'Read Along' },
    icons: { active: '🎤', locked: '🔒' }
  });

  function getCfg() {
    try {
      return Object.assign({
        mode: 'sequential', // 'sequential' (按已啟用步驟順序闖關) | 'any_one' (完成任一核心步驟即過關)
        lockLevels: true
      }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
    } catch (e) {
      return { mode: 'sequential', lockLevels: true };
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

  function getCurVoiceId() {
    return (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx))
      ? VOICE_PREFS.at(voiceIdx).id
      : 'hk';
  }

  function getCurUid() {
    const baseId = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';
    return baseId + '__' + getCurVoiceId();
  }

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  function t(hk, cn, en) {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  }

  function stepLabel(step) {
    const l = getLang();
    return (step.labels && (step.labels[l] || step.labels.hk)) || step.id;
  }

  function getUserProgress(uid = getCurUid()) {
    const all = getDoneMap();
    if (!all[uid]) all[uid] = { steps: {}, passed: [] };
    if (!all[uid].steps || typeof all[uid].steps !== 'object') {
      // 兼容舊版 listened / read / quizPassed 數據結構自動遷移
      all[uid].steps = {
        listen: Array.isArray(all[uid].listened) ? all[uid].listened : [],
        read: Array.isArray(all[uid].read) ? all[uid].read : [],
        quiz: Array.isArray(all[uid].quizPassed) ? all[uid].quizPassed : []
      };
    }
    if (!Array.isArray(all[uid].passed)) all[uid].passed = [];
    return all[uid];
  }

  function isStepCompleted(storyId, stepId, uid = getCurUid()) {
    const prog = getUserProgress(uid);
    const arr = prog.steps[stepId];
    return Array.isArray(arr) && arr.includes(storyId);
  }

  // 動態判斷該篇故事當前是否過關（自動適配當前已啟用的插件步驟！）
  function isStoryPassed(storyId, uid = getCurUid()) {
    if (!storyId) return true;
    const activeSteps = window.StoryStepRegistry.getActiveSteps();
    if (activeSteps.length === 0) return true;
    const mode = getCfg().mode;
    if (mode === 'any_one') {
      return activeSteps.some(s => isStepCompleted(storyId, s.id, uid));
    }
    // sequential 順序闖關模式：當前所有已啟用的步驟都必須完成
    return activeSteps.every(s => isStepCompleted(storyId, s.id, uid));
  }
  function syncReaderActionLocks() {
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const sid = cur && cur.id ? cur.id : '';
    const steps = window.StoryStepRegistry.getActiveSteps();
    const isSeq = enabled && getCfg().mode === 'sequential' && !!sid;

    steps.forEach((step, idx) => {
      if (!step.btnId) return;
      const btn = document.getElementById(step.btnId);
      if (!btn || btn.dataset.quotaDone === '1') return;
      if (step.id === 'read' && typeof isReadingAlong !== 'undefined' && isReadingAlong) return;
      if (step.id === 'quiz' && document.getElementById('quiz-exam-dock')) return;

      const prevStep = idx > 0 ? steps[idx - 1] : null;
      const locked = isSeq && prevStep && !isStepCompleted(sid, prevStep.id);

      if (locked) {
        btn.dataset.stepLocked = '1';
        btn.dataset.lockedByStep = stepLabel(prevStep);
        btn.style.setProperty('background', '#F1F5F9', 'important');
        btn.style.setProperty('color', '#64748B', 'important');
        btn.style.setProperty('border', '2px dashed #CBD5E1', 'important');
        btn.style.setProperty('box-shadow', 'none', 'important');
        const shortMap = { listen: t('聽完解鎖', '听完解锁', 'Listen 1st'), read: t('讀完解鎖', '读完解锁', 'Read 1st') };
        const shortTip = shortMap[prevStep.id] || t('先' + stepLabel(prevStep), '先' + stepLabel(prevStep), stepLabel(prevStep) + ' 1st');
        const fullTip = t('先「' + stepLabel(prevStep) + '」解鎖', '先「' + stepLabel(prevStep) + '」解锁', 'Finish ' + stepLabel(prevStep));
        btn.innerHTML = '<span class="icon">🔒</span><span class="label" data-short="' + shortTip + '">' + fullTip + '</span>';
      } else {
        delete btn.dataset.stepLocked; delete btn.dataset.lockedByStep;
        btn.style.removeProperty('background'); btn.style.removeProperty('color'); btn.style.removeProperty('border'); btn.style.removeProperty('box-shadow');
        if (step.id === 'quiz') { btn.style.background = '#FEF3C7'; btn.style.color = '#92400E'; btn.style.border = '2px solid #F59E0B'; }
        btn.innerHTML = '<span class="icon">' + (step.icons?.active || '✨') + '</span><span class="label">' + stepLabel(step) + '</span>';
        if (typeof applyUiLanguage === 'function') applyUiLanguage();
      }
    });
  }

  function recordStepDone(storyId, stepId) {
    if (!storyId || !stepId) return;
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;
    const wasPassed = isStoryPassed(storyId);
    const all = getDoneMap(), uid = getCurUid(), prog = getUserProgress(uid);
    if (!Array.isArray(prog.steps[stepId])) prog.steps[stepId] = [];
    if (!prog.steps[stepId].includes(storyId)) prog.steps[stepId].push(storyId);
    all[uid] = prog; saveDoneMap(all);

    const nowPassed = isStoryPassed(storyId);
    if (!wasPassed && nowPassed) {
      if (!prog.passed.includes(storyId)) { prog.passed.push(storyId); all[uid] = prog; saveDoneMap(all); }
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎉 恭喜過關！已解鎖下一個故事！', '🎉 恭喜过关！已解锁下一个故事！', '🎉 Stage Cleared!'));
    } else if (!nowPassed && getCfg().mode === 'sequential') {
      const steps = window.StoryStepRegistry.getActiveSteps(), idx = steps.findIndex(s => s.id === stepId);
      const nextStep = (idx !== -1 && idx + 1 < steps.length) ? steps[idx + 1] : null;
      if (nextStep && typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 完成「' + stepLabel(steps[idx]) + '」！已解鎖「' + stepLabel(nextStep) + '」！', '✅ 完成「' + stepLabel(steps[idx]) + '」！已解锁「' + stepLabel(nextStep) + '」！', '✅ Unlocked "' + stepLabel(nextStep) + '"!'));
    }
    refreshAllCardsLockUI(); syncReaderActionLocks();
  }
  function isLevelCompleted(lvl, uid = getCurUid()) {
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const sameLvl = list.filter(s => Number(s.level || 1) === Number(lvl));
    return sameLvl.length > 0 && sameLvl.every(s => isStoryPassed(s.id, uid));
  }

  function getLevelUnlockStatus(targetLvl, uid = getCurUid()) {
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    const lv = Number(targetLvl || 1);
    if (!enabled || !getCfg().lockLevels || lv <= 1) return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
    for (let prev = 1; prev < lv; prev++) {
      if (!isLevelCompleted(prev, uid)) {
        const list = Array.isArray(window.allStories) ? window.allStories : [];
        const sameLvl = list.filter(s => Number(s.level || 1) === prev);
        return { locked: true, prevLvl: prev, doneCount: sameLvl.filter(s => isStoryPassed(s.id, uid)).length, totalCount: sameLvl.length };
      }
    }
    return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
  }

  function refreshLevelTabsLockUI() {
    document.querySelectorAll('#level-tabs .level-tab').forEach(btn => {
      const st = getLevelUnlockStatus(Number(btn.dataset.lvl || 1));
      const rawTxt = btn.textContent.replace(/^🔒\s*/, '');
      btn.style.opacity = st.locked ? '0.62' : '';
      btn.textContent = st.locked ? ('🔒 ' + rawTxt) : rawTxt;
    });
  }

  function getStoryLockStatus(storyId, uid = getCurUid()) {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return { locked: false, passed: false, prevTitle: '' };
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const target = list.find(s => s.id === storyId);
    if (!target) return { locked: false, passed: isStoryPassed(storyId, uid), prevTitle: '' };
    const lvl = Number(target.level || 1), sameLvlList = list.filter(s => Number(s.level || 1) === lvl);
    const idx = sameLvlList.findIndex(s => s.id === storyId), passed = isStoryPassed(storyId, uid);
    const lvGate = getLevelUnlockStatus(lvl, uid);
    if (lvGate.locked) return { locked: true, passed, prevTitle: 'Lv.' + lvGate.prevLvl + ' (' + lvGate.doneCount + '/' + lvGate.totalCount + ')' };
    if (idx <= 0) return { locked: false, passed, prevTitle: '' };
    const prevStory = sameLvlList[idx - 1];
    return { locked: !isStoryPassed(prevStory.id, uid), passed, prevTitle: (typeof getDisplayTitle === 'function') ? getDisplayTitle(prevStory) : (prevStory.title || prevStory.id) };
  }

  function refreshAllCardsLockUI() {
    refreshLevelTabsLockUI();
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
    const lvl = Number(document.querySelector('#level-tabs .level-tab.active')?.dataset.lvl || 1);
    const lvlList = Array.isArray(window.allStories) ? window.allStories.filter(s => Number(s.level || 1) === lvl) : [];
    document.querySelectorAll('#story-grid .story-card').forEach((card, idx) => {
      const m = (card.getAttribute('onclick') || '').match(/openStory\(['"]([^'"]+)['"]/);
      const sid = card.dataset.storyId || card.dataset.id || (m ? m[1] : (lvlList[idx] ? lvlList[idx].id : ''));
      if (!sid) return;
      card.dataset.storyId = sid;
      const oldBadge = card.querySelector('.prog-lock-overlay');
      if (oldBadge) oldBadge.remove();
      card.style.opacity = ''; card.style.filter = '';
      if (!enabled) return;
      const st = getStoryLockStatus(sid);
      card.style.position = 'relative';
      if (st.locked) {
        card.style.opacity = '0.68'; card.style.filter = 'grayscale(35%)';
        const ov = document.createElement('div');
        ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;inset:0;border-radius:20px;background:rgba(15,23,42,0.45);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px;color:#fff;text-align:center;pointer-events:none;backdrop-filter:blur(1.5px);';
        ov.innerHTML = '<div style="font-size:26px;margin-bottom:4px;">🔒</div><div style="font-size:11px;font-weight:800;background:rgba(15,23,42,0.78);padding:3px 8px;border-radius:99px;">' + t('完成上一篇解鎖', '完成上一篇解锁', 'Finish Prev') + '</div>';
        card.appendChild(ov);
      } else if (st.passed) {
        const ov = document.createElement('div');
        ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;top:10px;right:10px;background:#16A34A;color:#fff;font-size:11px;font-weight:900;padding:2px 8px;border-radius:99px;pointer-events:none;';
        ov.textContent = '✅ ' + t('已過關', '已过关', 'Passed');
        card.appendChild(ov);
      }
    });
  }
  function injectSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    const oldSub = document.getElementById('story-prog-subopt');
    if (oldSub) oldSub.remove();
    const btn = body.querySelector("button[onclick*='story_progression']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const cfg = getCfg();
    const chainText = window.StoryStepRegistry.getActiveSteps().map(s => (s.icons?.active || '') + ' ' + stepLabel(s)).join(' → ');
    const sub = document.createElement('div');
    sub.id = 'story-prog-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:9px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';

    const modes = [
      { id: 'sequential', title: t('🪜 順序全通闖關', '🪜 顺序全通闯关', '🪜 Sequential') },
      { id: 'any_one',    title: t('🎧 輕鬆任選一項', '🎧 轻松任选一项', '🎧 Any Step') }
    ];
    const descHtml = cfg.mode === 'sequential'
      ? ('💡 ' + t('當前啟用步驟鏈：', '当前启用步骤链：', 'Active pipeline: ') + '<b>' + chainText + '</b>')
      : ('💡 ' + t('完成當前已啟用步驟中的任意一項即可過關', '完成当前已启用步骤中的任意一项即可过关', 'Finish any enabled step'));

    sub.innerHTML =
      '<div style="display:flex;gap:6px;">' + modes.map(m => '<button type="button" data-sp-mode="' + m.id + '" style="flex:1;padding:5px 6px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (cfg.mode === m.id ? '#D97706' : '#FDE68A') + ';background:' + (cfg.mode === m.id ? '#F59E0B' : '#FFFFFF') + ';color:' + (cfg.mode === m.id ? '#FFFFFF' : '#78350F') + ';">' + m.title + '</button>').join('') + '</div>' +
      '<div style="font-size:11px;color:#92400E;background:#FEF3C7;padding:5px 8px;border-radius:6px;line-height:1.45;">' + descHtml + '</div>' +
      '<label for="sp-chk-lock-levels" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="sp-chk-lock-levels" ' + (cfg.lockLevels ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" /><span>🏆 ' + t('跨等級順序解鎖（通關前級才開下級）', '跨等级顺序解锁（通关前级才开下级）', 'Unlock Levels sequentially') + '</span></label>' +
      '<div style="display:flex;gap:6px;padding-top:4px;border-top:1px dashed #FDE68A;"><button type="button" id="sp-btn-unlock-all" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #86EFAC;background:#DCFCE7;color:#15803D;font-size:11px;font-weight:bold;cursor:pointer;">🔓 ' + t('全部解鎖', '全部解锁', 'Unlock All') + '</button><button type="button" id="sp-btn-reset" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:11px;font-weight:bold;cursor:pointer;">🔄 ' + t('重置進度', '重置进度', 'Reset') + '</button></div>';

    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-sp-mode]').forEach(b => { b.onclick = () => { saveCfg({ mode: b.dataset.spMode }); injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks(); }; });
    sub.querySelector('#sp-chk-lock-levels').onchange = (e) => { saveCfg({ lockLevels: e.target.checked }); refreshAllCardsLockUI(); };
    sub.querySelector('#sp-btn-unlock-all').onclick = () => {
      const list = Array.isArray(window.allStories) ? window.allStories : [], all = getDoneMap(), uid = getCurUid(), stepMap = {};
      window.StoryStepRegistry.getActiveSteps().forEach(s => { stepMap[s.id] = list.map(x => x.id); });
      all[uid] = { steps: stepMap, passed: list.map(s => s.id) }; saveDoneMap(all);
      refreshAllCardsLockUI(); syncReaderActionLocks();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔓 已解鎖全部故事！', '🔓 已解锁全部故事！', '🔓 All unlocked!'));
    };
    sub.querySelector('#sp-btn-reset').onclick = () => {
      const all = getDoneMap(); delete all[getCurUid()]; saveDoneMap(all);
      refreshAllCardsLockUI(); syncReaderActionLocks();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔄 已重置闖關進度！', '🔄 已重置闯关进度！', '🔄 Reset!'));
    };
  }
  document.addEventListener('click', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;
    const lvlTab = e.target.closest('#level-tabs .level-tab');
    if (lvlTab) {
      const lvSt = getLevelUnlockStatus(Number(lvlTab.dataset.lvl || 1));
      if (lvSt.locked) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成 Lv.' + lvSt.prevLvl + ' 的全部故事（' + lvSt.doneCount + '/' + lvSt.totalCount + '）！', '🔒 请先完成 Lv.' + lvSt.prevLvl + ' 的全部故事（' + lvSt.doneCount + '/' + lvSt.totalCount + '）！', '🔒 Complete Lv.' + lvSt.prevLvl + ' first!')); return; }
    }
    const card = e.target.closest('#story-grid .story-card, #quick-story-list [data-id], #quick-story-list [onclick*="openStory"]');
    if (card) {
      const m = (card.getAttribute('onclick') || '').match(/openStory\(['"]([^'"]+)['"]/);
      const sid = card.dataset.storyId || card.dataset.id || (m ? m[1] : '');
      if (sid && getStoryLockStatus(sid).locked) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成上一篇故事即可解鎖！', '🔒 请先完成上一篇故事即可解锁！', '🔒 Complete previous story first!')); return; }
    }
    const curStoryObj = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const curSid = curStoryObj && curStoryObj.id ? curStoryObj.id : '';
    if (curSid && getCfg().mode === 'sequential') {
      const steps = window.StoryStepRegistry.getActiveSteps();
      for (let i = 1; i < steps.length; i++) {
        const st = steps[i];
        if (!st.btnId) continue;
        const hitBtn = e.target.closest('#' + st.btnId);
        if (hitBtn && !isStepCompleted(curSid, steps[i - 1].id)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const prevName = stepLabel(steps[i - 1]);
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成「' + prevName + '」，即可解鎖「' + stepLabel(st) + '」！', '🔒 请先完成「' + prevName + '」，即可解锁「' + stepLabel(st) + '」！', '🔒 Finish "' + prevName + '" first!'));
          syncReaderActionLocks();
          return;
        }
      }
    }
    if (e.target.closest('#btn-next-story')) {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (cur && cur.id && !isStoryPassed(cur.id)) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成本篇故事所有步驟！', '🔒 请先完成本篇故事所有步骤！', '🔒 Finish all steps first!')); }
    }
  }, true);

  const gridEl = document.getElementById('story-grid');
  if (gridEl && !gridEl.__spObs) { gridEl.__spObs = true; new MutationObserver(() => refreshAllCardsLockUI()).observe(gridEl, { childList: true }); }

  if (!window.__spStepsListenerBound) {
    window.__spStepsListenerBound = true;
    window.addEventListener('reading:steps-changed', () => { injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks(); });
    window.addEventListener('reading:step-completed', (e) => {
      const stepId = e && e.detail && e.detail.stepId, cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (stepId && cur && cur.id) recordStepDone(cur.id, stepId);
    });
  }

  window.isLevelLockedForUI = (lv) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return false;
    return !!getLevelUnlockStatus(lv).locked;
  };

  window.checkLevelCanSelect = (lv) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return true;
    const st = getLevelUnlockStatus(lv);
    if (st.locked) {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🔒 請先完成 Lv.' + st.prevLvl + ' 的全部故事（進度 ' + st.doneCount + '/' + st.totalCount + '）即可解鎖！', '🔒 请先完成 Lv.' + st.prevLvl + ' 的全部故事（进度 ' + st.doneCount + '/' + st.totalCount + '）即可解锁！', '🔒 Complete Lv.' + st.prevLvl + ' first!'));
      }
      return false;
    }
    return true;
  };

  window.isStoryLockedForUI = (sid) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return false;
    return !!getStoryLockStatus(sid).locked;
  };

  window.checkStoryCanOpen = (sid) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return true;
    const st = getStoryLockStatus(sid);
    if (st.locked) {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🔒 請先完成《' + st.prevTitle + '》即可解鎖！', '🔒 请先完成《' + st.prevTitle + '》即可解锁！', '🔒 Complete "' + st.prevTitle + '" first!'));
      }
      return false;
    }
    return true;
  };

  window.getHighestUnlockedLevel = () => {
    let highest = 1;
    [1, 2, 3].forEach(lv => {
      if (!getLevelUnlockStatus(lv).locked) highest = lv;
    });
    return highest;
  };

  // ==================== 故事內切換語音防作弊與狀態即時同步 ====================
  function isActivePracticeRunning() {
    const audioPlaying = (typeof ttsAudioEl !== 'undefined' && ttsAudioEl && !ttsAudioEl.paused && !ttsAudioEl.ended);
    const readingNow = (typeof isReadingAlong !== 'undefined' && !!isReadingAlong);
    const quizNow = !!document.getElementById('quiz-exam-dock');
    return audioPlaying || readingNow || quizNow;
  }

  document.addEventListener('click', (e) => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;
    const voiceBtn = e.target.closest('#btn-voice, #btn-reader-voice, [data-pref="voice"]');
    if (!voiceBtn) return;
    const readerView = document.getElementById('view-reader');
    if (readerView && readerView.classList.contains('active') && isActivePracticeRunning()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🔒 請先暫停或完成當前練習，再切換語音喔！', '🔒 请先暂停或完成当前练习，再切换语音哦！', '🔒 Finish or pause current practice before switching voice!'));
      }
      return;
    }
    // 預判目標語音下本篇故事是否已解鎖（若未解鎖，原地阻止切換並提示）
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (readerView && readerView.classList.contains('active') && cur && cur.id && typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') {
      const targetVoiceId = voiceBtn.dataset.voiceId || (VOICE_PREFS[(voiceIdx + 1) % VOICE_PREFS.length]?.id);
      const targetVoiceObj = VOICE_PREFS.find(v => v.id === targetVoiceId);
      const baseId = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember().id : 'kid_default';
      if (targetVoiceId) {
        const targetSt = getStoryLockStatus(cur.id, baseId + '__' + targetVoiceId);
        if (targetSt.locked) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const vLabel = targetVoiceObj ? targetVoiceObj.label : targetVoiceId;
          if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
            CustomUI.showToast(t('🔒 「' + vLabel + '」尚未解鎖本篇！請先完成《' + targetSt.prevTitle + '》', '🔒 「' + vLabel + '」尚未解锁本篇！请先完成《' + targetSt.prevTitle + '》', '🔒 ' + vLabel + ' locked! Complete "' + targetSt.prevTitle + '" first!'));
          }
          return;
        }
      }
    }
    // 目標語音已解鎖時放行切換，並強制歸零音軌進度防止殘留進度觸發完播
    if (typeof ttsAudioEl !== 'undefined' && ttsAudioEl) {
      try { ttsAudioEl.pause(); ttsAudioEl.currentTime = 0; } catch (err) {}
    }
  }, true);

  return {
    mount: () => { injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks(); setTimeout(syncReaderActionLocks, 220); },
    unmount: () => { const sub = document.getElementById('story-prog-subopt'); if (sub) sub.remove(); refreshAllCardsLockUI(); syncReaderActionLocks(); },
    onSettingsRender: () => { injectSubSettings(); },
    onStoryOpen: () => { syncReaderActionLocks(); setTimeout(syncReaderActionLocks, 80); setTimeout(syncReaderActionLocks, 220); },
    onLangChange: () => {
      setTimeout(() => {
        injectSubSettings();
        const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression'));
        const readerView = document.getElementById('view-reader');
        const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
        if (enabled && readerView && readerView.classList.contains('active') && cur && cur.id) {
          const st = getStoryLockStatus(cur.id);
          if (st.locked) {
            if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
              CustomUI.showToast(t('🔒 該語音版本尚未解鎖本篇故事，已返回目錄！', '🔒 该语音版本尚未解锁本篇故事，已返回目录！', '🔒 Story locked in this voice! Returned to list.'));
            }
            document.getElementById('btn-back')?.click();
            refreshAllCardsLockUI();
            return;
          }
        }
        // 若首頁當前選中的等級在新語音下未解鎖，自動切回該語音已解鎖的最高等級
        const activeTab = document.querySelector('#level-tabs .level-tab.active');
        if (enabled && activeTab && getLevelUnlockStatus(Number(activeTab.dataset.lvl || 1)).locked) {
          const safeLv = window.getHighestUnlockedLevel ? window.getHighestUnlockedLevel() : 1;
          document.querySelector('#level-tabs .level-tab[data-lvl="' + safeLv + '"]')?.click();
        }
        refreshAllCardsLockUI();
        syncReaderActionLocks();
      }, 60);
    },
    onStoryComplete: () => {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (cur && cur.id) recordStepDone(cur.id, (typeof isReadingAlong !== 'undefined' && isReadingAlong) ? 'read' : 'listen');
    }
  };
})());
