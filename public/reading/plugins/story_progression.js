PluginManager.define('story_progression', (() => {
  'use strict';

  const CFG_KEY = 'reading_story_prog_cfg_v2';
  const DONE_KEY = 'reading_story_prog_done_v1';

  // 記憶體緩存：杜絕點擊時反覆讀取解析 localStorage
  let cfgCache = null;
  let doneCache = null;

  function getCfg() {
    if (!cfgCache) {
      try { cfgCache = Object.assign({ mode: 'sequential', lockLevels: true }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
      catch (e) { cfgCache = { mode: 'sequential', lockLevels: true }; }
    }
    return cfgCache;
  }

  function saveCfg(patch) {
    cfgCache = Object.assign({}, getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfgCache)); } catch (e) {}
    return cfgCache;
  }

  function getDoneMap() {
    if (!doneCache) {
      try { doneCache = JSON.parse(localStorage.getItem(DONE_KEY) || '{}'); }
      catch (e) { doneCache = {}; }
    }
    return doneCache;
  }

  function saveDoneMap(map) {
    doneCache = map;
    try { localStorage.setItem(DONE_KEY, JSON.stringify(map)); } catch (e) {}
  }

  if (!window.StoryStepRegistry) {
    const _steps = new Map();
    window.StoryStepRegistry = {
      registerStep(def) {
        if (!def || !def.id) return;
        _steps.set(def.id, Object.assign({ order: 50, labels: {}, icons: { active: '✨', locked: '🔒' } }, def));
        window.dispatchEvent(new CustomEvent('reading:steps-changed'));
      },
      unregisterStep(id) {
        if (_steps.delete(id)) window.dispatchEvent(new CustomEvent('reading:steps-changed'));
      },
      getActiveSteps() {
        return Array.from(_steps.values())
          .filter(s => !s.pluginId || (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled(s.pluginId)))
          .sort((a, b) => (a.order || 50) - (b.order || 50));
      }
    };
  }

  window.StoryStepRegistry.registerStep({ id: 'listen', pluginId: null, order: 10, btnId: 'btn-play-tts', labels: { hk: '聽故事', cn: '听故事', en: 'Listen' }, icons: { active: '🎧', locked: '🔒' } });
  window.StoryStepRegistry.registerStep({ id: 'read', pluginId: 'read_along', order: 20, btnId: 'btn-read-along', labels: { hk: '自己讀', cn: '自己读', en: 'Read Along' }, icons: { active: '🎤', locked: '🔒' } });

  const isEnabled = () => typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('story_progression');
  const getCurVoiceId = () => (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx)) ? VOICE_PREFS.at(voiceIdx).id : 'hk';
  const getBaseUid = () => (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember().id : 'kid_default';
  const getCurUid = () => getBaseUid() + '__' + getCurVoiceId();
  const getLang = () => {
    const vId = getCurVoiceId();
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };
  const stepLabel = (s) => (s.labels && (s.labels[getLang()] || s.labels.hk)) || s.id;

  function getUserProgress(uid = getCurUid()) {
    const all = getDoneMap();
    if (!all[uid]) all[uid] = { steps: {}, passed: [] };
    if (!all[uid].steps || typeof all[uid].steps !== 'object') {
      all[uid].steps = {
        listen: Array.isArray(all[uid].listened) ? all[uid].listened : [],
        read: Array.isArray(all[uid].read) ? all[uid].read : [],
        quiz: Array.isArray(all[uid].quizPassed) ? all[uid].quizPassed : []
      };
    }
    if (!Array.isArray(all[uid].passed)) all[uid].passed = [];
    return all[uid];
  }

  const isStepCompleted = (sid, stepId, uid = getCurUid()) => {
    const arr = getUserProgress(uid).steps[stepId];
    return Array.isArray(arr) && arr.includes(sid);
  };

  function isStoryPassed(sid, uid = getCurUid()) {
    if (!sid) return true;
    const steps = window.StoryStepRegistry.getActiveSteps();
    if (steps.length === 0) return true;
    return getCfg().mode === 'any_one'
      ? steps.some(s => isStepCompleted(sid, s.id, uid))
      : steps.every(s => isStepCompleted(sid, s.id, uid));
  }

  function getDetectedLevels() {
    const domLvls = Array.from(document.querySelectorAll('#level-tabs .level-tab[data-lvl]'))
      .map(el => Number(el.dataset.lvl))
      .filter(n => n > 0);
    if (domLvls.length > 0) return Array.from(new Set(domLvls)).sort((a, b) => a - b);
    const storyLvls = Array.isArray(window.allStories)
      ? window.allStories.map(s => Number(s.level || 1)).filter(n => n > 0)
      : [];
    if (storyLvls.length > 0) return Array.from(new Set(storyLvls)).sort((a, b) => a - b);
    return (typeof window.getAvailableLevels === 'function') ? window.getAvailableLevels() : [1];
  }

  function getLevelUnlockStatus(targetLvl, uid = getCurUid()) {
    const lv = Number(targetLvl || 1);
    if (!isEnabled() || !getCfg().lockLevels || lv <= 1) return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    for (let prev = 1; prev < lv; prev++) {
      const cachedPrev = (window.levelStoriesCache && Array.isArray(window.levelStoriesCache[prev])) ? window.levelStoriesCache[prev] : [];
      const sameLvl = cachedPrev.length > 0 ? cachedPrev : list.filter(s => Number(s.level || 1) === prev);
      if (sameLvl.length === 0) return { locked: true, prevLvl: prev, doneCount: 0, totalCount: 0 };
      const doneCount = sameLvl.filter(s => isStoryPassed(s.id, uid)).length;
      if (doneCount < sameLvl.length) return { locked: true, prevLvl: prev, doneCount, totalCount: sameLvl.length };
    }
    return { locked: false, prevLvl: lv - 1, doneCount: 0, totalCount: 0 };
  }

  function getStoryLockStatus(sid, uid = getCurUid()) {
    if (!isEnabled()) return { locked: false, passed: false, prevTitle: '' };
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const target = list.find(s => s.id === sid);
    if (!target) return { locked: false, passed: isStoryPassed(sid, uid), prevTitle: '' };
    const lvl = Number(target.level || 1);
    const sameLvl = list.filter(s => Number(s.level || 1) === lvl);
    const idx = sameLvl.findIndex(s => s.id === sid);
    const passed = isStoryPassed(sid, uid);
    const lvGate = getLevelUnlockStatus(lvl, uid);
    if (lvGate.locked) return { locked: true, passed, prevTitle: 'Lv.' + lvGate.prevLvl + ' (' + lvGate.doneCount + '/' + lvGate.totalCount + ')' };
    if (idx <= 0) return { locked: false, passed, prevTitle: '' };
    const prev = sameLvl[idx - 1];
    return { locked: !isStoryPassed(prev.id, uid), passed, prevTitle: (typeof getDisplayTitle === 'function') ? getDisplayTitle(prev) : (prev.title || prev.id) };
  }
  window.isLevelLockedForUI = (lv) => isEnabled() && !!getLevelUnlockStatus(lv).locked;
  window.checkLevelCanSelect = (lv) => {
    const st = getLevelUnlockStatus(lv);
    if (st.locked) {
      if (typeof CustomUI !== 'undefined') try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {} CustomUI.showToast(t('🔒 請先完成 Lv.' + st.prevLvl + ' 的全部故事（' + st.doneCount + '/' + st.totalCount + '）！', '🔒 请先完成 Lv.' + st.prevLvl + ' 的全部故事（' + st.doneCount + '/' + st.totalCount + '）！', '🔒 Complete Lv.' + st.prevLvl + ' first!'));
      return false;
    }
    return true;
  };
  window.isQuizStepLockedForUI = (sid) => {
    if (!isEnabled() || getCfg().mode !== 'sequential' || !sid) return false;
    const steps = window.StoryStepRegistry.getActiveSteps();
    const qIdx = steps.findIndex(s => s.id === 'quiz');
    if (qIdx <= 0) return false;
    return steps.slice(0, qIdx).some(s => !isStepCompleted(sid, s.id));
  };
  window.isStoryLockedForUI = (sid) => isEnabled() && !!getStoryLockStatus(sid).locked;
  window.checkStoryCanOpen = (sid) => {
    const st = getStoryLockStatus(sid);
    if (st.locked) {
      if (typeof CustomUI !== 'undefined') try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {} CustomUI.showToast(t('🔒 請先完成《' + st.prevTitle + '》即可解鎖！', '🔒 请先完成《' + st.prevTitle + '》即可解锁！', '🔒 Complete "' + st.prevTitle + '" first!'));
      return false;
    }
    return true;
  };
  window.getHighestUnlockedLevel = () => {
    let highest = 1;
    getDetectedLevels().forEach(lv => { if (!getLevelUnlockStatus(lv).locked) highest = lv; });
    return highest;
  };

  function syncReaderActionLocks() {
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const sid = cur && cur.id ? cur.id : '';
    const steps = window.StoryStepRegistry.getActiveSteps();
    const isSeq = isEnabled() && getCfg().mode === 'sequential' && !!sid;

    steps.forEach((step, idx) => {
      if (!step.btnId) return;
      const btn = document.getElementById(step.btnId);
      if (!btn || btn.dataset.quotaDone === '1') return;
      if (step.id === 'read' && typeof isReadingAlong !== 'undefined' && isReadingAlong) return;
      if (step.id === 'quiz' && document.getElementById('quiz-exam-dock')) return;

      const uncompletedPrev = (isSeq && idx > 0) ? steps.slice(0, idx).find(s => !isStepCompleted(sid, s.id)) : null;
      const prevStep = uncompletedPrev || (idx > 0 ? steps[idx - 1] : null);
      const locked = !!uncompletedPrev;
      const stateKey = sid + '_' + (locked ? ('locked_' + prevStep.id + '_' + getLang()) : ('unlocked_' + getLang()));
      if (btn.dataset.spState === stateKey) return;
      btn.dataset.spState = stateKey;

      if (locked) {
        btn.dataset.stepLocked = '1'; btn.dataset.lockedByStep = stepLabel(prevStep);
        btn.style.background = '#F1F5F9'; btn.style.color = '#64748B'; btn.style.border = '2px dashed #CBD5E1'; btn.style.boxShadow = 'none';
        if (step.id === 'quiz') {
          btn.innerHTML = '<span class="icon">🔒</span><span class="label">' + stepLabel(step) + '</span>';
        } else {
          const shortMap = { listen: t('聽完解鎖', '听完解锁', 'Listen 1st'), read: t('讀完解鎖', '读完解锁', 'Read 1st') };
          const shortTip = shortMap[prevStep.id] || t('先' + stepLabel(prevStep), '先' + stepLabel(prevStep), stepLabel(prevStep) + ' 1st');
          btn.innerHTML = '<span class="icon">🔒</span><span class="label" data-short="' + shortTip + '">' + t('先「' + stepLabel(prevStep) + '」解鎖', '先「' + stepLabel(prevStep) + '」解锁', 'Finish ' + stepLabel(prevStep)) + '</span>';
        }
      } else {
        delete btn.dataset.stepLocked; delete btn.dataset.lockedByStep;
        btn.style.background = step.id === 'quiz' ? '#FEF3C7' : ''; btn.style.color = step.id === 'quiz' ? '#92400E' : ''; btn.style.border = step.id === 'quiz' ? '2px solid #F59E0B' : ''; btn.style.boxShadow = '';
        btn.innerHTML = '<span class="icon">' + (step.icons?.active || '✨') + '</span><span class="label">' + stepLabel(step) + '</span>';
        if (typeof applyUiLanguage === 'function') applyUiLanguage();
      }
    });
  }
  function refreshAllCardsLockUI() {
    document.querySelectorAll('#level-tabs .level-tab').forEach(btn => {
      const st = getLevelUnlockStatus(Number(btn.dataset.lvl || 1));
      const raw = btn.textContent.replace(/^🔒\s*/, '');
      btn.style.opacity = st.locked ? '0.62' : '';
      btn.textContent = st.locked ? ('🔒 ' + raw) : raw;
    });
    const on = isEnabled();
    document.querySelectorAll('#story-grid .story-card').forEach(card => {
      const sid = card.dataset.storyId || card.dataset.id || '';
      if (!sid) return;
      const st = on ? getStoryLockStatus(sid) : { locked: false, passed: false };
      const tag = on ? (st.locked ? 'L' : (st.passed ? 'P' : 'U')) : 'OFF';
      if (card.dataset.spCardTag === tag) return;
      card.dataset.spCardTag = tag;
      card.querySelector('.prog-lock-overlay')?.remove();
      card.style.opacity = st.locked ? '0.68' : ''; card.style.filter = st.locked ? 'grayscale(35%)' : '';
      if (st.locked) {
        card.style.position = 'relative';
        const ov = document.createElement('div'); ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;inset:0;border-radius:20px;background:rgba(15,23,42,0.45);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px;color:#fff;text-align:center;pointer-events:none;';
        ov.innerHTML = '<div style="font-size:26px;margin-bottom:4px;">🔒</div><div style="font-size:11px;font-weight:800;background:rgba(15,23,42,0.78);padding:3px 8px;border-radius:99px;">' + t('完成上一篇解鎖', '完成上一篇解锁', 'Finish Prev') + '</div>';
        card.appendChild(ov);
      } else if (st.passed) {
        card.style.position = 'relative';
        const ov = document.createElement('div'); ov.className = 'prog-lock-overlay';
        ov.style.cssText = 'position:absolute;top:10px;right:10px;background:#16A34A;color:#fff;font-size:11px;font-weight:900;padding:2px 8px;border-radius:99px;pointer-events:none;';
        ov.textContent = '✅ ' + t('已過關', '已过关', 'Passed'); card.appendChild(ov);
      }
    });
  }


  // ==================== 解鎖獎勵氛圍特效（GPU 輕量粒子動畫 + 按鈕金光脈衝，自動清理零卡頓） ====================
  function triggerUnlockCelebration(targetBtnId = '', isBigStageClear = false) {
    try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play(isBigStageClear ? 'stage_clear' : 'unlock_step', true); } catch (e) {}

    if (!document.getElementById('sp-unlock-fx-style')) {
      const st = document.createElement('style');
      st.id = 'sp-unlock-fx-style';
      st.textContent = `
        @keyframes spBtnPopGlow {
          0% { transform: scale(0.92); box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.85); }
          45% { transform: scale(1.12); box-shadow: 0 0 0 14px rgba(245, 158, 11, 0); }
          75% { transform: scale(0.98); }
          100% { transform: scale(1); box-shadow: none; }
        }
        .sp-btn-unlock-pop {
          animation: spBtnPopGlow 0.7s cubic-bezier(0.22, 1, 0.36, 1) !important;
        }
        @keyframes spParticleBurst {
          0% { opacity: 1; transform: translate3d(0, 0, 0) scale(0.5) rotate(0deg); }
          100% { opacity: 0; transform: translate3d(var(--dx), var(--dy), 0) scale(1.25) rotate(var(--rot)); }
        }
      `;
      document.head.appendChild(st);
    }

    const layer = document.createElement('div');
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2500;overflow:hidden;';
    document.body.appendChild(layer);

    let originX = window.innerWidth * 0.5;
    let originY = window.innerHeight * 0.78;
    const btn = targetBtnId ? document.getElementById(targetBtnId) : null;
    if (btn) {
      btn.classList.remove('sp-btn-unlock-pop');
      void btn.offsetWidth;
      btn.classList.add('sp-btn-unlock-pop');
      const rect = btn.getBoundingClientRect();
      if (rect.width > 0) {
        originX = rect.left + rect.width / 2;
        originY = rect.top + rect.height / 2;
      }
    }

    const icons = isBigStageClear ? ['🏆', '🎉', '⭐', '🌟', '✨', '🎊', '💫'] : ['✨', '⭐', '🔓', '🌟', '💫'];
    const count = isBigStageClear ? 28 : 14;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.textContent = icons[i % icons.length];
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = (isBigStageClear ? 110 : 65) + Math.random() * (isBigStageClear ? 140 : 65);
      const dx = Math.round(Math.cos(angle) * dist) + 'px';
      const dy = Math.round(Math.sin(angle) * dist - (isBigStageClear ? 80 : 35)) + 'px';
      const rot = Math.round((Math.random() - 0.5) * 360) + 'deg';
      const startX = isBigStageClear ? (window.innerWidth * (0.2 + Math.random() * 0.6)) : originX;
      const startY = isBigStageClear ? (window.innerHeight * (0.35 + Math.random() * 0.35)) : originY;
      p.style.cssText = `position:fixed;left:${startX}px;top:${startY}px;font-size:${isBigStageClear ? 24 : 20}px;--dx:${dx};--dy:${dy};--rot:${rot};animation:spParticleBurst ${isBigStageClear ? 1.15 : 0.85}s cubic-bezier(0.16, 1, 0.3, 1) forwards;will-change:transform,opacity;`;
      frag.appendChild(p);
    }
    layer.appendChild(frag);
    setTimeout(() => layer.remove(), 1300);
  }

  function recordStepDone(sid, stepId) {
    if (!sid || !stepId || !isEnabled()) return;
    const wasPassed = isStoryPassed(sid), all = getDoneMap(), uid = getCurUid(), prog = getUserProgress(uid);
    if (!Array.isArray(prog.steps[stepId])) prog.steps[stepId] = [];
    if (!prog.steps[stepId].includes(sid)) prog.steps[stepId].push(sid);
    all[uid] = prog; saveDoneMap(all);
    const nowPassed = isStoryPassed(sid);
    document.querySelectorAll('[data-sp-card-tag]').forEach(el => delete el.dataset.spCardTag);
    refreshAllCardsLockUI();
    syncReaderActionLocks();
    if (!wasPassed && nowPassed) {
      if (!prog.passed.includes(sid)) { prog.passed.push(sid); saveDoneMap(all); }
      triggerUnlockCelebration('btn-next-story', true);
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🎉 恭喜過關！已解鎖下一個故事！', '🎉 恭喜过关！已解锁下一个故事！', '🎉 Stage Cleared!'));
    } else if (!nowPassed && getCfg().mode === 'sequential') {
      const steps = window.StoryStepRegistry.getActiveSteps(), idx = steps.findIndex(s => s.id === stepId);
      const nextStep = (idx !== -1 && idx + 1 < steps.length) ? steps[idx + 1] : null;
      if (nextStep) {
        triggerUnlockCelebration(nextStep.btnId || '', false);
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔓 解鎖成功！可以開始「' + stepLabel(nextStep) + '」啦！', '🔓 解锁成功！可以开始「' + stepLabel(nextStep) + '」啦！', '🔓 Unlocked "' + stepLabel(nextStep) + '"!'));
      }
    }
  }

  function injectSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById('story-prog-subopt')?.remove();
    const row = body.querySelector("button[onclick*='story_progression']")?.closest('.setting-row');
    if (!row) return;
    const cfg = getCfg(), chain = window.StoryStepRegistry.getActiveSteps().map(s => (s.icons?.active || '') + ' ' + stepLabel(s)).join(' → ');
    const sub = document.createElement('div'); sub.id = 'story-prog-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:9px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';
    const modes = [{ id: 'sequential', title: t('🪜 順序全通闖關', '🪜 顺序全通闯关', '🪜 Sequential') }, { id: 'any_one', title: t('🎧 輕鬆任選一項', '🎧 轻松任选一项', '🎧 Any Step') }];
    const desc = cfg.mode === 'sequential' ? ('💡 ' + t('當前啟用步驟鏈：', '当前启用步骤链：', 'Pipeline: ') + '<b>' + chain + '</b>') : ('💡 ' + t('完成任一已啟用步驟即可過關', '完成任一已启用步骤即可过关', 'Finish any step'));
    sub.innerHTML = '<div style="display:flex;gap:6px;">' + modes.map(m => '<button type="button" data-sp-mode="' + m.id + '" style="flex:1;padding:5px 6px;border-radius:8px;font-size:11px;font-weight:800;cursor:pointer;border:1.5px solid ' + (cfg.mode === m.id ? '#D97706' : '#FDE68A') + ';background:' + (cfg.mode === m.id ? '#F59E0B' : '#FFFFFF') + ';color:' + (cfg.mode === m.id ? '#FFFFFF' : '#78350F') + ';">' + m.title + '</button>').join('') + '</div><div style="font-size:11px;color:#92400E;background:#FEF3C7;padding:5px 8px;border-radius:6px;">' + desc + '</div><label style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" id="sp-chk-lock-levels" ' + (cfg.lockLevels ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" /><span>🏆 ' + t('跨等級順序解鎖（通關前級才開下級）', '跨等级顺序解锁（通关前级才开下级）', 'Unlock Levels sequentially') + '</span></label><div style="display:flex;gap:6px;padding-top:4px;border-top:1px dashed #FDE68A;"><button type="button" id="sp-btn-unlock-all" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #86EFAC;background:#DCFCE7;color:#15803D;font-size:11px;font-weight:bold;cursor:pointer;">🔓 ' + t('全部解鎖', '全部解锁', 'Unlock All') + '</button><button type="button" id="sp-btn-reset" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:11px;font-weight:bold;cursor:pointer;">🔄 ' + t('重置進度', '重置进度', 'Reset') + '</button></div>';
    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-sp-mode]').forEach(b => { b.onclick = () => { saveCfg({ mode: b.dataset.spMode }); injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks(); }; });
    sub.querySelector('#sp-chk-lock-levels').onchange = (e) => { saveCfg({ lockLevels: e.target.checked }); refreshAllCardsLockUI(); };
    sub.querySelector('#sp-btn-unlock-all').onclick = () => { const list = Array.isArray(window.allStories) ? window.allStories : [], all = getDoneMap(), uid = getCurUid(), stepMap = {}; window.StoryStepRegistry.getActiveSteps().forEach(s => { stepMap[s.id] = list.map(x => x.id); }); all[uid] = { steps: stepMap, passed: list.map(s => s.id) }; saveDoneMap(all); refreshAllCardsLockUI(); syncReaderActionLocks(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔓 已解鎖當前語音全部故事！', '🔓 已解锁当前语音全部故事！', '🔓 All unlocked!')); };
    sub.querySelector('#sp-btn-reset').onclick = () => { const all = getDoneMap(); delete all[getCurUid()]; saveDoneMap(all); refreshAllCardsLockUI(); syncReaderActionLocks(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔄 已重置當前語音闖關進度！', '🔄 已重置当前语音闯关进度！', '🔄 Reset!')); };
  }

  // ==================== 「聽故事」防作弊：有效連續聆聽時長累計（≥85% 總時長才解鎖） ====================
  let listenTrackSid = '';
  let validListenedSec = 0;
  let lastAudioPos = 0;
  let lastJumpWarnAt = 0;

  
  let seenTokenIndices = new Set();
  function resetTokenTracker() { seenTokenIndices = new Set(); }

  function ensureTokenObserver() {
    const contentNode = document.getElementById('story-content');
    if (contentNode && !contentNode.__spTokObs) {
      contentNode.__spTokObs = true;
      new MutationObserver((muts) => {
        for (const m of muts) {
          const el = m.target;
          if (el && el.classList && el.classList.contains('token') && !el.classList.contains('punct') &&
              (el.classList.contains('active') || el.classList.contains('sentence-active'))) {
            seenTokenIndices.add(el.dataset.idx || el);
          }
        }
      }).observe(contentNode, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }
  }
  ensureTokenObserver();

  function resetListenTracker(sid = '') {
    ensureTokenObserver(); resetTokenTracker();
    listenTrackSid = sid;
    validListenedSec = 0;
    lastAudioPos = 0;
  }

  function bindAudioAntiCheat() {
    const audioEl = document.getElementById('tts-audio') || document.querySelector('#view-reader audio') || document.querySelector('audio');
    if (!audioEl || audioEl.__spAntiCheatBound) return;
    audioEl.__spAntiCheatBound = true;

    audioEl.addEventListener('timeupdate', () => {
      if (!isEnabled()) return;
      if (typeof isReadingAlong !== 'undefined' && isReadingAlong) return;
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      const sid = cur && cur.id ? cur.id : '';
      if (!sid) return;

      if (listenTrackSid !== sid) resetListenTracker(sid);
      const nowPos = Number(audioEl.currentTime || 0);

      const dt = nowPos - lastAudioPos;
      if (dt > 0 && dt <= 1.8) {
        validListenedSec += dt;
      }
      lastAudioPos = nowPos;
    });
  }
  bindAudioAntiCheat();


  // ==================== 切換用戶 / 新建用戶全鏈路鎖定防護 ====================
  function handleMemberSwitched() {
    // 強制清空所有按鈕與卡片的視覺狀態緩存，確保 100% 按新用戶重新計算
    document.querySelectorAll('[data-sp-state]').forEach(el => delete el.dataset.spState);
    document.querySelectorAll('[data-sp-card-tag]').forEach(el => delete el.dataset.spCardTag);

    if (!isEnabled()) {
      refreshAllCardsLockUI();
      syncReaderActionLocks();
      return;
    }

    const readerView = document.getElementById('view-reader');
    const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (readerView && readerView.classList.contains('active') && cur && cur.id) {
      const st = getStoryLockStatus(cur.id);
      if (st.locked) {
        try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('🔒 該成員尚未解鎖本篇故事，已自動返回首頁！', '🔒 该成员尚未解锁本篇故事，已自动返回首页！', '🔒 Story locked for this member! Returned home.'));
        }
        document.getElementById('btn-back')?.click();
        refreshAllCardsLockUI();
        return;
      }
    }

    // 若首頁當前等級對新成員未解鎖，自動切回該成員已解鎖的最高等級
    const activeTab = document.querySelector('#level-tabs .level-tab.active');
    if (activeTab && getLevelUnlockStatus(Number(activeTab.dataset.lvl || 1)).locked) {
      const safeLv = window.getHighestUnlockedLevel ? window.getHighestUnlockedLevel() : 1;
      document.querySelector('#level-tabs .level-tab[data-lvl="' + safeLv + '"]')?.click();
    }

    injectSubSettings();
    document.querySelectorAll('[data-sp-card-tag]').forEach(el => delete el.dataset.spCardTag);
    refreshAllCardsLockUI();
    syncReaderActionLocks();
  }

  function hookFamilyManager() {
    if (typeof FamilyManager === 'undefined' || FamilyManager.__spHooked) return;
    FamilyManager.__spHooked = true;
    ['setActiveMember', 'addMember', 'deleteMember'].forEach(fnName => {
      if (typeof FamilyManager[fnName] === 'function') {
        const orig = FamilyManager[fnName].bind(FamilyManager);
        FamilyManager[fnName] = (...args) => {
          const res = orig(...args);
          setTimeout(handleMemberSwitched, 20);
          return res;
        };
      }
    });
  }
  hookFamilyManager();

  if (!window.__spClickBound) {
    window.__spClickBound = true;
    document.addEventListener('click', (e) => {
      if (!isEnabled()) return;
      const curObj = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      const curSid = curObj && curObj.id ? curObj.id : '';
      if (curSid && getCfg().mode === 'sequential') {
        const steps = window.StoryStepRegistry.getActiveSteps();
        for (let i = 1; i < steps.length; i++) {
          const st = steps[i];
          if (st.btnId && e.target.closest('#' + st.btnId) && !isStepCompleted(curSid, steps[i - 1].id)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (err) {}
            if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先完成「' + stepLabel(steps[i - 1]) + '」，即可解鎖「' + stepLabel(st) + '」！', '🔒 请先完成「' + stepLabel(steps[i - 1]) + '」，即可解锁「' + stepLabel(st) + '」！', '🔒 Finish "' + stepLabel(steps[i - 1]) + '" first!'));
            syncReaderActionLocks();
            return;
          }
        }
      }
      const lvlTab = e.target.closest('#level-tabs .level-tab');
      if (lvlTab && !window.checkLevelCanSelect(Number(lvlTab.dataset.lvl || 1))) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const lockedBtn = e.target.closest('[data-step-locked="1"]');
      if (lockedBtn) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {} CustomUI.showToast(t('🔒 請先完成「' + (lockedBtn.dataset.lockedByStep || '') + '」，即可解鎖！', '🔒 请先完成「' + (lockedBtn.dataset.lockedByStep || '') + '」，即可解锁！', '🔒 Finish previous step first!')); return; }
      if (e.target.closest('#btn-next-story')) {
        const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
        if (cur && cur.id && !isStoryPassed(cur.id)) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {} CustomUI.showToast(t('🔒 請先完成本篇故事所有步驟！', '🔒 请先完成本篇故事所有步骤！', '🔒 Finish all steps first!')); return; }
      }
      const memberBtn = e.target.closest('.member-chip, #btn-add-member, [data-member-id]');
      if (memberBtn) {
        const readerView = document.getElementById('view-reader');
        if (readerView && readerView.classList.contains('active')) {
          const running = (typeof ttsAudioEl !== 'undefined' && ttsAudioEl && !ttsAudioEl.paused && !ttsAudioEl.ended) || (typeof isReadingAlong !== 'undefined' && !!isReadingAlong) || !!document.getElementById('quiz-exam-dock');
          if (running) {
            e.preventDefault();
            e.stopImmediatePropagation();
            try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (err) {}
            if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先暫停或完成當前練習再切換成員喔！', '🔒 请先暂停或完成当前练习再切换成员哦！', '🔒 Finish or pause practice before switching member!'));
            return;
          }
        }
      }

      const voiceBtn = e.target.closest('#btn-voice, #btn-reader-voice');
      if (voiceBtn) {
        const readerView = document.getElementById('view-reader'), cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
        if (readerView && readerView.classList.contains('active') && cur && cur.id) {
          const running = (typeof ttsAudioEl !== 'undefined' && ttsAudioEl && !ttsAudioEl.paused && !ttsAudioEl.ended) || (typeof isReadingAlong !== 'undefined' && !!isReadingAlong) || !!document.getElementById('quiz-exam-dock');
          if (running) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先暫停或完成當前練習再切換語音！', '🔒 请先暂停或完成当前练习再切换语音！', '🔒 Pause or finish practice first!')); return; }
          if (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') {
            const nextV = VOICE_PREFS[(voiceIdx + 1) % VOICE_PREFS.length];
            if (nextV) {
              const targetSt = getStoryLockStatus(cur.id, getBaseUid() + '__' + nextV.id);
              if (targetSt.locked) { e.preventDefault(); e.stopImmediatePropagation(); if (typeof CustomUI !== 'undefined') try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {} CustomUI.showToast(t('🔒 「' + nextV.label + '」尚未解鎖本篇！請先完成《' + targetSt.prevTitle + '》', '🔒 「' + nextV.label + '」尚未解锁本篇！请先完成《' + targetSt.prevTitle + '》', '🔒 ' + nextV.label + ' locked!')); return; }
            }
          }
          if (typeof ttsAudioEl !== 'undefined' && ttsAudioEl) { try { ttsAudioEl.pause(); ttsAudioEl.currentTime = 0; } catch (err) {} }
        }
      }
    }, true);

    const gridEl = document.getElementById('story-grid');
    if (gridEl) new MutationObserver(() => refreshAllCardsLockUI()).observe(gridEl, { childList: true });
    window.addEventListener('reading:steps-changed', () => { injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks();
    setTimeout(() => {
      document.querySelectorAll('[data-sp-state]').forEach(el => delete el.dataset.spState);
      syncReaderActionLocks();
    }, 80); });
    window.addEventListener('reading:quiz-btn-ready', () => syncReaderActionLocks());
    window.addEventListener('reading:step-completed', (e) => {
      const stepId = e && e.detail && e.detail.stepId, cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (stepId && cur && cur.id) {
        recordStepDone(cur.id, stepId);
        document.querySelectorAll('[data-sp-card-tag]').forEach(el => delete el.dataset.spCardTag);
        refreshAllCardsLockUI();
      }
    });
    document.getElementById('btn-back')?.addEventListener('click', () => {
      setTimeout(() => {
        document.querySelectorAll('[data-sp-card-tag]').forEach(el => delete el.dataset.spCardTag);
        if (typeof renderStoryList === 'function' && Array.isArray(window.allStories)) {
          const curLv = typeof selectedLevel !== 'undefined' ? selectedLevel : 1;
          renderStoryList(window.allStories.filter(s => Number(s.level || 1) === Number(curLv)));
        }
        refreshAllCardsLockUI();
      }, 40);
    });
  }

  return {
    mount: () => {
      hookFamilyManager();
      injectSubSettings();
      refreshAllCardsLockUI();
      syncReaderActionLocks();
      setTimeout(refreshAllCardsLockUI, 150);
      setTimeout(refreshAllCardsLockUI, 500);
      setTimeout(refreshAllCardsLockUI, 1200);
    },
    unmount: () => { document.getElementById('story-prog-subopt')?.remove(); refreshAllCardsLockUI(); syncReaderActionLocks(); },
    onSettingsRender: () => { injectSubSettings(); },
    onStoryOpen: () => { bindAudioAntiCheat(); const c = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null); resetListenTracker(c && c.id ? c.id : ''); syncReaderActionLocks(); setTimeout(syncReaderActionLocks, 180); },
    onLangChange: () => {
      const activeTab = document.querySelector('#level-tabs .level-tab.active');
      if (isEnabled() && activeTab && getLevelUnlockStatus(Number(activeTab.dataset.lvl || 1)).locked) {
        document.querySelector('#level-tabs .level-tab[data-lvl="' + window.getHighestUnlockedLevel() + '"]')?.click();
      }
      injectSubSettings(); refreshAllCardsLockUI(); syncReaderActionLocks();
    },
    onStoryComplete: () => {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (!cur || !cur.id) return;
      const isRead = (typeof isReadingAlong !== 'undefined' && isReadingAlong);
      if (!isRead && isEnabled() && getCfg().mode === 'sequential' && !isStepCompleted(cur.id, 'listen')) {
        const audioEl = document.getElementById('tts-audio') || document.querySelector('#view-reader audio') || document.querySelector('audio');
        const totalToks = document.querySelectorAll('#story-content .token:not(.punct)').length;
        const tokRatio = totalToks > 0 ? (seenTokenIndices.size / totalToks) : 1;
        const dur = audioEl && isFinite(audioEl.duration) ? audioEl.duration : 0;
        const tokIncomplete = totalToks > 0 && tokRatio < 0.60;
        if (tokIncomplete) {
          resetListenTracker(cur.id);
          if (audioEl) { try { audioEl.currentTime = 0; } catch (e) {} }
          if (typeof CustomUI !== 'undefined') {
            const msg = t('🎧 剛才跳過了部分段落喔！請完整聽完故事再解鎖「自己讀」吧！', '🎧 刚才跳过了部分段落哦！请完整听完故事再解锁「自己读」吧！', '🎧 Some parts were skipped! Please listen to the full story to unlock!') + 
            '\tokRatio:'+tokRatio
            +'\n:totalToks'+totalToks
            +'\n:tokIncomplete'+tokIncomplete
            +'\n:dur'+dur;
            CustomUI.showToast(msg);
          }
          return;
        }
      }
      recordStepDone(cur.id, isRead ? 'read' : 'listen');
    }
  };
})());
