PluginManager.define('daily_reward', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const CFG_KEY = 'reading_daily_reward_cfg_v1';
  const STATE_KEY = 'reading_daily_reward_state_v1';
  const DONE_KEY = 'reading_story_prog_done_v1';
  const SUB_OPT_ID = 'daily-reward-subopt';

  let isMounted = false;
  let syncTimer = null;

  function isParentActive() {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
      return false;
    }
    return Boolean(window.RewardHub && typeof window.RewardHub.addCoins === 'function' && window.RewardHub.isActive && window.RewardHub.isActive());
  }

  function getCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return {
        targetNew: Math.max(1, parseInt(raw.targetNew ?? 5, 10) || 5),
        rewardCoins: Math.max(1, parseInt(raw.rewardCoins ?? 3, 10) || 3),
      };
    } catch {
      return { targetNew: 5, rewardCoins: 3 };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  function getAllState() {
    try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch { return {}; }
  }

  function saveAllState(st) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch {}
  }

  const getCurVoiceId = () =>
    (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx))
      ? VOICE_PREFS.at(voiceIdx).id
      : 'hk';

  const getBaseUid = () =>
    (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

  const getCurUid = () => getBaseUid() + '__' + getCurVoiceId();

  const getLang = () => {
    const vId = getCurVoiceId();
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };

  const t = (hk, cn, en) => {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getHistoricalPassedIds(uid) {
    const passedSet = new Set();
    try {
      const doneAll = JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
      const prog = doneAll[uid];
      if (prog && Array.isArray(prog.passed)) {
        prog.passed.forEach((id) => passedSet.add(id));
      }
      if (window.StoryProgression && typeof window.StoryProgression.isStoryPassed === 'function' && Array.isArray(window.allStories)) {
        window.allStories.forEach((st) => {
          if (st && st.id && window.StoryProgression.isStoryPassed(st.id)) {
            passedSet.add(st.id);
          }
        });
      }
    } catch {}
    return Array.from(passedSet);
  }

  function getStoryInfo(sid) {
    const lang = getLang();
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const found = list.find((s) => s.id === sid);
    if (found) {
      const title = (found.titles && (found.titles[lang] || found.titles.hk || found.titles.tw || found.titles.cn || found.titles.en)) || found.title || sid;
      return { title, level: found.level || '' };
    }
    return { title: sid, level: '' };
  }

  function getTodayRecord() {
    const uid = getCurUid();
    const day = todayStr();
    const cfg = getCfg();
    const all = getAllState();
    if (!all[uid]) all[uid] = { days: {} };
    if (!all[uid].days) all[uid].days = {};

    let rec = all[uid].days[day];
    if (!rec) {
      rec = { newPassed: [], baselinePassed: null, rewarded: false, rewardedAt: null };
      all[uid].days[day] = rec;
    }
    return { uid, day, cfg, all, rec };
  }

  function grantDailyCoinsIfEligible(rec, cfg) {
    if (!isParentActive()) return false;
    if (!rec.rewarded && rec.newPassed.length >= cfg.targetNew) {
      rec.rewarded = true;
      rec.rewardedAt = Date.now();
      const coinsEarned = cfg.rewardCoins;
      window.RewardHub.addCoins(
        coinsEarned,
        t(`完成每日通關任務（${cfg.targetNew} 關）`, `完成每日通关任务（${cfg.targetNew} 关）`, `Completed daily goal (${cfg.targetNew} stories)`)
      );
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t(`🎉 每日任務達成！獲得 ${coinsEarned} 枚獎賞金幣！`, `🎉 每日任务达成！获得 ${coinsEarned} 枚奖赏金币！`, `🎉 Daily goal reached! +${coinsEarned} Coins!`));
      }
      return true;
    }
    return false;
  }

  function syncWithLatestProgress() {
    if (!isMounted || !isParentActive()) return;
    const { uid, cfg, all, rec } = getTodayRecord();
    const currentPassed = getHistoricalPassedIds(uid);

    if (!Array.isArray(rec.baselinePassed)) {
      rec.baselinePassed = currentPassed.filter((id) => !rec.newPassed.includes(id));
      saveAllState(all);
    }

    let changed = false;
    for (const sid of currentPassed) {
      if (!rec.baselinePassed.includes(sid) && !rec.newPassed.includes(sid)) {
        rec.newPassed.push(sid);
        changed = true;
      }
    }

    if (changed) {
      grantDailyCoinsIfEligible(rec, cfg);
      saveAllState(all);
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  }

  function renderQuestSection(container) {
    const { cfg, rec } = getTodayRecord();
    const newDone = rec.newPassed.length;
    const isDone = rec.rewarded || newDone >= cfg.targetNew;

    container.innerHTML =
      '<div style="padding:12px;border-radius:14px;border:1.5px solid ' + (isDone ? '#86EFAC' : '#FDE68A') + ';background:' + (isDone ? '#F0FDF4' : '#FFFBEB') + ';">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
          '<strong style="font-size:14px;color:#0F172A;">🚀 ' + t(`今日任務：通過 ${cfg.targetNew} 關新故事`, `今日任务：通过 ${cfg.targetNew} 关新故事`, `Daily Quest: Pass ${cfg.targetNew} New Stories`) + '</strong>' +
          '<span style="font-size:13px;font-weight:900;color:' + (isDone ? '#16A34A' : '#D97706') + ';">' + Math.min(newDone, cfg.targetNew) + ' / ' + cfg.targetNew + '</span>' +
        '</div>' +
        '<div style="font-size:12px;font-weight:800;color:#B45309;margin-bottom:8px;">🎁 ' + t(`完成任務獎賞：${cfg.rewardCoins} 枚金幣 🪙`, `完成任务奖赏：${cfg.rewardCoins} 枚金币 🪙`, `Completion Reward: ${cfg.rewardCoins} Coins 🪙`) + '</div>' +
        '<div style="height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden;">' +
          '<div style="height:100%;width:' + Math.min(100, Math.round((newDone / Math.max(1, cfg.targetNew)) * 100)) + '%;background:' + (isDone ? '#16A34A' : '#F59E0B') + ';transition:width .3s;"></div>' +
        '</div>' +
        '<div style="margin-top:10px;display:flex;flex-direction:column;gap:5px;">' +
          (rec.newPassed.length === 0
            ? '<div style="font-size:12px;color:#64748B;">' + t('今天還未通過新故事，快去挑戰第一關賺金幣吧！', '今天还未通过新故事，快去挑战第一关赚金币吧！', 'No new stories passed yet today!') + '</div>'
            : rec.newPassed.map((id, idx) => {
                const info = getStoryInfo(id);
                return '<div style="display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:#FFF;border:1px solid #BBF7D0;font-size:13px;font-weight:700;color:#15803D;">' +
                  '<span>✅</span><span>#' + (idx + 1) + '</span>' +
                  (info.level ? '<span style="font-size:11px;padding:1px 6px;border-radius:6px;background:#E2E8F0;color:#475569;">Lv.' + info.level + '</span>' : '') +
                  '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + info.title + '</span>' +
                '</div>';
              }).join('')) +
        '</div>' +
        (isDone
          ? '<div style="margin-top:10px;padding:8px;border-radius:10px;background:#DCFCE7;color:#15803D;font-size:13px;font-weight:900;text-align:center;">🏆 ' + t(`今日任務已完成，已領取 ${cfg.rewardCoins} 枚金幣！`, `今日任务已完成，已领取 ${cfg.rewardCoins} 枚金币！`, `Quest completed! +${cfg.rewardCoins} Coins claimed!`) + '</div>'
          : '') +
      '</div>';
  }

  function injectSettingsUI() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    document.getElementById(SUB_OPT_ID)?.remove();
    if (!isMounted || !isParentActive()) return;
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled('daily_reward')) return;

    const btn = body.querySelector("button[onclick*='daily_reward']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const cfg = getCfg();
    const sub = document.createElement('div');
    sub.id = SUB_OPT_ID;
    sub.style.cssText = 'margin:2px 0 8px 34px;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:7px;';
    sub.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
        '<span style="font-size:12px;font-weight:700;color:#78350F;">🚀 ' + t('每日新通關目標 (N 關)：', '每日新通关目标 (N 关)：', 'Daily New Stories Goal (N):') + '</span>' +
        '<input type="number" min="1" max="50" value="' + cfg.targetNew + '" data-dr-k="targetNew" style="width:62px;padding:3px 6px;border-radius:6px;border:1px solid #F59E0B;text-align:center;font-weight:800;">' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:5px;border-top:1px dashed #FDE68A;">' +
        '<span style="font-size:12px;font-weight:700;color:#78350F;">🪙 ' + t('完成任務獎賞金幣數：', '完成任务奖赏金币数：', 'Reward Coins on Complete:') + '</span>' +
        '<input type="number" min="1" max="100" value="' + cfg.rewardCoins + '" data-dr-k="rewardCoins" style="width:62px;padding:3px 6px;border-radius:6px;border:1px solid #F59E0B;text-align:center;font-weight:800;">' +
      '</div>';

    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('input').forEach(inp => {
      inp.onchange = () => {
        const k = inp.dataset.drK;
        const val = Math.max(1, parseInt(inp.value || '1', 10) || 1);
        inp.value = String(val);
        saveCfg({ [k]: val });
        if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
      };
    });
  }

  window.DailyRewardSubPlugin = {
    getBadgeText: () => {
      if (!isMounted || !isParentActive()) return '';
      const { cfg, rec } = getTodayRecord();
      return t(`任務 ${Math.min(rec.newPassed.length, cfg.targetNew)}/${cfg.targetNew}`, `任务 ${Math.min(rec.newPassed.length, cfg.targetNew)}/${cfg.targetNew}`, `Quest ${Math.min(rec.newPassed.length, cfg.targetNew)}/${cfg.targetNew}`);
    },
    renderQuestSection
  };

  function mount() {
    if (isMounted) return;
    if (!isParentActive()) {
      if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
        return;
      }
    }
    isMounted = true;
    window.addEventListener('reading:progress-updated', syncWithLatestProgress);
    window.addEventListener('reading:quiz-passed', syncWithLatestProgress);
    syncWithLatestProgress();
    injectSettingsUI();
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(syncWithLatestProgress, 900);
  }

  function unmount() {
    isMounted = false;
    window.removeEventListener('reading:progress-updated', syncWithLatestProgress);
    window.removeEventListener('reading:quiz-passed', syncWithLatestProgress);
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    document.getElementById(SUB_OPT_ID)?.remove();
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('daily_reward')) {
      mount();
    }
  });
  window.addEventListener('reading:reward-hub-settings-rendered', injectSettingsUI);
  window.addEventListener('reading:reward-hub-unmounted', unmount);

  return {
    mount,
    unmount,
    onSettingsRender: injectSettingsUI,
    onStoryOpen: syncWithLatestProgress,
    onStoryComplete: syncWithLatestProgress,
    onLangChange: () => {
      injectSettingsUI();
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  };
})());
