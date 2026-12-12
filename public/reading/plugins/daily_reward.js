PluginManager.define('daily_reward', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const CFG_KEY = 'reading_daily_reward_cfg_v1';
  const STATE_KEY = 'reading_daily_reward_state_v1';
  const DONE_KEY = 'reading_story_prog_done_v1';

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
        bonusEveryN: Math.max(1, parseInt(raw.bonusEveryN ?? 3, 10) || 3),
        bonusRewardCoins: Math.max(1, parseInt(raw.bonusRewardCoins ?? 1, 10) || 1),
      };
    } catch {
      return { targetNew: 5, rewardCoins: 3, bonusEveryN: 3, bonusRewardCoins: 1 };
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
      rec = {
        newPassed: [],
        baselinePassed: null,
        rewarded: false,
        rewardedAt: null,
        task1CompletedAtCount: null,
        bonusCyclesClaimed: 0
      };
      all[uid].days[day] = rec;
    }
    if (typeof rec.bonusCyclesClaimed !== 'number') rec.bonusCyclesClaimed = 0;
    return { uid, day, cfg, all, rec };
  }

  function evaluateRewards(rec, cfg) {
    if (!isParentActive()) return false;
    let grantedAny = false;
    const totalToday = rec.newPassed.length;

    // 任務一：每日首通目標
    if (!rec.rewarded && totalToday >= cfg.targetNew) {
      rec.rewarded = true;
      rec.rewardedAt = Date.now();
      rec.task1CompletedAtCount = totalToday;
      const coinsEarned = cfg.rewardCoins;
      window.RewardHub.addCoins(
        coinsEarned,
        t(`完成每日任務一（通過 ${cfg.targetNew} 關）`, `完成每日任务一（通过 ${cfg.targetNew} 关）`, `Daily Quest 1 (${cfg.targetNew} stories)`)
      );
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t(`🎉 任務一達成！獲得 ${coinsEarned} 枚金幣！已解鎖任務二循環獎勵！`, `🎉 任务一达成！获得 ${coinsEarned} 枚金币！已解锁任务二循环奖励！`, `🎉 Quest 1 done! +${coinsEarned} Coins! Quest 2 unlocked!`));
      }
      grantedAny = true;
    }

    // 任務二：完成任務一後，之後每多過 bonusEveryN 關循環發放 bonusRewardCoins 金幣
    if (rec.rewarded) {
      const baseCount = typeof rec.task1CompletedAtCount === 'number' ? rec.task1CompletedAtCount : cfg.targetNew;
      const extraPassed = Math.max(0, totalToday - baseCount);
      const totalEligibleCycles = Math.floor(extraPassed / cfg.bonusEveryN);
      const newCycles = totalEligibleCycles - rec.bonusCyclesClaimed;

      if (newCycles > 0) {
        rec.bonusCyclesClaimed = totalEligibleCycles;
        const totalBonusCoins = newCycles * cfg.bonusRewardCoins;
        window.RewardHub.addCoins(
          totalBonusCoins,
          t(
            `完成任務二循環獎勵（每過 ${cfg.bonusEveryN} 關 ×${newCycles}）`,
            `完成任务二循环奖励（每过 ${cfg.bonusEveryN} 关 ×${newCycles}）`,
            `Quest 2 Bonus (${cfg.bonusEveryN} stories x${newCycles})`
          )
        );
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t(`🔁 任務二達成！額外獲得 ${totalBonusCoins} 枚金幣！`, `🔁 任务二达成！额外获得 ${totalBonusCoins} 枚金币！`, `🔁 Quest 2 Bonus! +${totalBonusCoins} Coins!`));
        }
        grantedAny = true;
      }
    }

    return grantedAny;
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

    // 即使故事列表沒變，若家長調低了門檻也需要即時重算一次是否達標
    const rewardedNow = evaluateRewards(rec, cfg);
    if (changed || rewardedNow) {
      saveAllState(all);
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  }

  function renderQuestSection(container) {
    const { cfg, rec } = getTodayRecord();
    const newDone = rec.newPassed.length;
    const task1Done = rec.rewarded || newDone >= cfg.targetNew;
    const baseCount = typeof rec.task1CompletedAtCount === 'number' ? rec.task1CompletedAtCount : cfg.targetNew;
    const extraPassed = task1Done ? Math.max(0, newDone - baseCount) : 0;
    const curCycleMod = extraPassed % cfg.bonusEveryN;

    const task1Html =
      '<div style="padding:12px;border-radius:14px;border:1.5px solid ' + (task1Done ? '#86EFAC' : '#FDE68A') + ';background:' + (task1Done ? '#F0FDF4' : '#FFFBEB') + ';margin-bottom:10px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">' +
          '<strong style="font-size:14px;color:#0F172A;">🚀 ' + t(`任務一：每日通過 ${cfg.targetNew} 關新故事`, `任务一：每日通过 ${cfg.targetNew} 关新故事`, `Quest 1: Pass ${cfg.targetNew} New Stories`) + '</strong>' +
          '<span style="font-size:13px;font-weight:900;color:' + (task1Done ? '#16A34A' : '#D97706') + ';">' + Math.min(newDone, cfg.targetNew) + ' / ' + cfg.targetNew + '</span>' +
        '</div>' +
        '<div style="font-size:12px;font-weight:800;color:#B45309;margin-bottom:7px;">🎁 ' + t(`完成獎賞：${cfg.rewardCoins} 枚金幣 <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`, `完成奖赏：${cfg.rewardCoins} 枚金币 <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`, `Reward: ${cfg.rewardCoins} Coins <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`) + '</div>' +
        '<div style="height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden;">' +
          '<div style="height:100%;width:' + Math.min(100, Math.round((newDone / Math.max(1, cfg.targetNew)) * 100)) + '%;background:' + (task1Done ? '#16A34A' : '#F59E0B') + ';transition:width .3s;"></div>' +
        '</div>' +
        (task1Done
          ? '<div style="margin-top:8px;padding:6px 8px;border-radius:8px;background:#DCFCE7;color:#15803D;font-size:12px;font-weight:900;text-align:center;">✅ ' + t(`任務一已完成（已領 ${cfg.rewardCoins} 金幣）`, `任务一已完成（已领 ${cfg.rewardCoins} 金币）`, `Quest 1 Completed (+${cfg.rewardCoins} Coins)`) + '</div>'
          : '') +
      '</div>';

    const task2Html =
      '<div style="padding:12px;border-radius:14px;border:1.5px solid ' + (task1Done ? '#93C5FD' : '#E2E8F0') + ';background:' + (task1Done ? '#EFF6FF' : '#F8FAFC') + ';opacity:' + (task1Done ? '1' : '0.72') + ';">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">' +
          '<strong style="font-size:14px;color:#1E3A8A;">🔁 ' + t(`任務二（循環）：每再過 ${cfg.bonusEveryN} 關`, `任务二（循环）：每再过 ${cfg.bonusEveryN} 关`, `Quest 2 (Loop): Every ${cfg.bonusEveryN} Stories`) + '</strong>' +
          '<span style="font-size:13px;font-weight:900;color:#2563EB;">' + (task1Done ? `${curCycleMod} / ${cfg.bonusEveryN}` : t('未解鎖', '未解锁', 'Locked')) + '</span>' +
        '</div>' +
        '<div style="font-size:12px;font-weight:800;color:#1D4ED8;margin-bottom:7px;">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg> ' + t(`每輪獎賞：${cfg.bonusRewardCoins} 枚金幣（今日已獲 ${rec.bonusCyclesClaimed} 輪 = ${rec.bonusCyclesClaimed * cfg.bonusRewardCoins} 金幣）`, `每轮奖赏：${cfg.bonusRewardCoins} 枚金币（今日已获 ${rec.bonusCyclesClaimed} 轮 = ${rec.bonusCyclesClaimed * cfg.bonusRewardCoins} 金币）`, `+${cfg.bonusRewardCoins} Coin(s)/loop (Claimed ${rec.bonusCyclesClaimed}x)`) +
        '</div>' +
        '<div style="height:8px;border-radius:99px;background:#DBEAFE;overflow:hidden;">' +
          '<div style="height:100%;width:' + (task1Done ? Math.round((curCycleMod / Math.max(1, cfg.bonusEveryN)) * 100) : 0) + '%;background:#2563EB;transition:width .3s;"></div>' +
        '</div>' +
        (!task1Done
          ? '<div style="margin-top:6px;font-size:11px;color:#64748B;">🔒 ' + t('先完成上方「任務一」後自動開啟無限循環加碼！', '先完成上方「任务一」后自动开启无限循环加码！', 'Complete Quest 1 above to unlock infinite bonus loops!') + '</div>'
          : '') +
      '</div>';

    const listHtml =
      '<div style="margin-top:10px;display:flex;flex-direction:column;gap:5px;">' +
        (rec.newPassed.length === 0
          ? '<div style="font-size:12px;color:#64748B;text-align:center;padding:4px 0;">' + t('今天還未通過新故事，快去挑戰第一關賺金幣吧！', '今天还未通过新故事，快去挑战第一关赚金币吧！', 'No new stories passed yet today!') + '</div>'
          : rec.newPassed.map((id, idx) => {
              const info = getStoryInfo(id);
              const isBonusStory = idx >= cfg.targetNew;
              return '<div style="display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:#FFF;border:1px solid ' + (isBonusStory ? '#BFDBFE' : '#BBF7D0') + ';font-size:13px;font-weight:700;color:' + (isBonusStory ? '#1D4ED8' : '#15803D') + ';">' +
                '<span>' + (isBonusStory ? '🔁' : '✅') + '</span><span>#' + (idx + 1) + '</span>' +
                (info.level ? '<span style="font-size:11px;padding:1px 6px;border-radius:6px;background:#E2E8F0;color:#475569;">Lv.' + info.level + '</span>' : '') +
                '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + info.title + '</span>' +
              '</div>';
            }).join('')) +
      '</div>';

    container.innerHTML = task1Html + task2Html + listHtml;
  }

  window.DailyRewardSubPlugin = {
    getBadgeText: () => {
      if (!isMounted || !isParentActive()) return '';
      const { cfg, rec } = getTodayRecord();
      const newDone = rec.newPassed.length;
      if (!rec.rewarded && newDone < cfg.targetNew) {
        return t(`任務一 ${newDone}/${cfg.targetNew}`, `任务一 ${newDone}/${cfg.targetNew}`, `Q1 ${newDone}/${cfg.targetNew}`);
      }
      const baseCount = typeof rec.task1CompletedAtCount === 'number' ? rec.task1CompletedAtCount : cfg.targetNew;
      const extraPassed = Math.max(0, newDone - baseCount);
      const curMod = extraPassed % cfg.bonusEveryN;
      return t(`任務二 ${curMod}/${cfg.bonusEveryN}`, `任务二 ${curMod}/${cfg.bonusEveryN}`, `Q2 ${curMod}/${cfg.bonusEveryN}`);
    },
    renderQuestSection,
    syncNow: syncWithLatestProgress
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
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(syncWithLatestProgress, 900);
  }

  function unmount() {
    isMounted = false;
    window.removeEventListener('reading:progress-updated', syncWithLatestProgress);
    window.removeEventListener('reading:quiz-passed', syncWithLatestProgress);
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('daily_reward')) {
      mount();
    }
  });
  window.addEventListener('reading:reward-hub-unmounted', unmount);

  return {
    mount,
    unmount,
    onStoryOpen: syncWithLatestProgress,
    onStoryComplete: syncWithLatestProgress,
    onLangChange: () => {
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  };
})());
