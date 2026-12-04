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
        rule: 'listen_or_read',
        lockLevels: true
      }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
    } catch (e) {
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
    if (!all[uid]) all[uid] = { read: [], passed: [] };
    return all[uid];
  }

  function isStoryPassed(storyId, uid = getCurUid()) {
    if (!storyId) return true;
    const prog = getUserProgress(uid);
    return Array.isArray(prog.passed) && prog.passed.includes(storyId);
  }

  function markStoryPassed(storyId, reason = '') {
    if (!storyId) return;
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('story_progression')) return;
    const all = getDoneMap();
    const uid = getCurUid();
    if (!all[uid]) all[uid] = { read: [], passed: [] };
    if (!all[uid].passed.includes(storyId)) {
      all[uid].passed.push(storyId);
      saveDoneMap(all);
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🎉 恭喜過關！已解鎖下一個故事！', '🎉 恭喜过关！已解锁下一个故事！', '🎉 Stage Cleared! Next story unlocked!'));
      }
      refreshAllCardsLockUI();
    }
  }

  function recordStepDone(storyId, stepType) {
    if (!storyId) return;
    const rule = getCfg().rule;
    const all = getDoneMap();
    const uid = getCurUid();
    if (!all[uid]) all[uid] = { read: [], passed: [] };

    if (stepType === 'read' && !all[uid].read.includes(storyId)) {
      all[uid].read.push(storyId);
      saveDoneMap(all);
    }

    if (rule === 'listen_or_read') {
      markStoryPassed(storyId, stepType);
    } else if (rule === 'read_only' && stepType === 'read') {
      markStoryPassed(storyId, 'read');
    } else if (rule === 'read_and_quiz') {
      const hasRead = all[uid].read.includes(storyId);
      let hasQuizPass = false;
      try {
        const qList = JSON.parse(localStorage.getItem(QUIZ_REC_KEY) || '[]');
        hasQuizPass = qList.some(q => q.learnerId === uid && q.storyId === storyId && (q.score || 0) >= 60);
      } catch (e) {}
      if (hasRead && hasQuizPass) markStoryPassed(storyId, 'read_and_quiz');
    }
  }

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

  // 獲取某個等級下的有序故事列表並判斷指定故事是否已解鎖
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
    const sub = document.createElement('div');
    sub.id = 'story-prog-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:7px;';

    const rules = [
      ['listen_or_read', t('🎧 聽完或自己讀完', '🎧 听完或自己读完', '🎧 Listen or Read')],
      ['read_only', t('🎤 必須完成自己讀', '🎤 必须完成自己读', '🎤 Read Along Only')],
      ['read_and_quiz', t('📝 自己讀 + 測驗及格', '📝 自己读 + 测验及格', '📝 Read + Quiz Pass')]
    ];

    sub.innerHTML =
      '<label for="sp-chk-lock-levels" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0 0 2px 0;">' +
        '<input type="checkbox" id="sp-chk-lock-levels" ' + (cfg.lockLevels ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" />' +
        '<span>🏆 ' + t('需完成前一個 Level 全部故事才解鎖下一級', '需完成前一个 Level 全部故事才解锁下一级', 'Finish entire previous Level to unlock next') + '</span>' +
      '</label>' +
      '<div style="font-size:12px;font-weight:bold;color:#78350F;">🔑 ' + t('過關解鎖條件（按各等級順序）', '过关解锁条件（按各等级顺序）', 'Unlock Condition') + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
        rules.map(r => {
          const on = cfg.rule === r[0];
          return '<button type="button" data-sp-rule="' + r[0] + '" style="padding:3px 8px;border-radius:99px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ' + (on ? '#D97706' : '#FDE68A') + ';background:' + (on ? '#F59E0B' : '#FFFFFF') + ';color:' + (on ? '#FFFFFF' : '#78350F') + ';">' + r[1] + '</button>';
        }).join('') +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;gap:6px;padding-top:4px;border-top:1px dashed #FDE68A;">' +
        '<button type="button" id="sp-btn-unlock-all" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #86EFAC;background:#DCFCE7;color:#15803D;font-size:11px;font-weight:bold;cursor:pointer;">🔓 ' + t('全部解鎖', '全部解锁', 'Unlock All') + '</button>' +
        '<button type="button" id="sp-btn-reset" style="flex:1;padding:4px 8px;border-radius:8px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:11px;font-weight:bold;cursor:pointer;">🔄 ' + t('重置進度', '重置进度', 'Reset') + '</button>' +
      '</div>';

    row.insertAdjacentElement('afterend', sub);

    sub.querySelector('#sp-chk-lock-levels').onchange = (e) => {
      saveCfg({ lockLevels: e.target.checked });
      refreshAllCardsLockUI();
    };
    sub.querySelectorAll('[data-sp-rule]').forEach(b => {
      b.onclick = () => {
        saveCfg({ rule: b.dataset.spRule });
        sub.remove();
        injectSubSettings();
      };
    });

    sub.querySelector('#sp-btn-unlock-all').onclick = () => {
      const list = Array.isArray(window.allStories) ? window.allStories : ((typeof allStories !== 'undefined' && Array.isArray(allStories)) ? allStories : []);
      const all = getDoneMap();
      const uid = getCurUid();
      all[uid] = { read: list.map(s => s.id), passed: list.map(s => s.id) };
      saveDoneMap(all);
      refreshAllCardsLockUI();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔓 已為當前小朋友解鎖全部故事！', '🔓 已为当前小朋友解锁全部故事！', '🔓 All stories unlocked!'));
    };

    sub.querySelector('#sp-btn-reset').onclick = () => {
      const all = getDoneMap();
      delete all[getCurUid()];
      saveDoneMap(all);
      refreshAllCardsLockUI();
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
    onLangChange: () => { setTimeout(refreshAllCardsLockUI, 60); },
    onStoryComplete: () => {
      const cur = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (!cur || !cur.id) return;
      const isRead = (typeof isReadingAlong !== 'undefined' && isReadingAlong);
      recordStepDone(cur.id, isRead ? 'read' : 'listen');
    }
  };
})());
