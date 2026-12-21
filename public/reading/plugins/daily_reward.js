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
      const limitVal = raw.cooldownCoinLimit !== undefined ? parseInt(raw.cooldownCoinLimit, 10) : 15;
      const hoursVal = raw.cooldownHours !== undefined ? parseFloat(raw.cooldownHours) : 1.5;
      return {
        targetNew: Math.max(1, parseInt(raw.targetNew ?? 5, 10) || 5),
        rewardCoins: Math.max(1, parseInt(raw.rewardCoins ?? 3, 10) || 3),
        bonusEveryN: Math.max(1, parseInt(raw.bonusEveryN ?? 3, 10) || 3),
        bonusRewardCoins: Math.max(1, parseInt(raw.bonusRewardCoins ?? 1, 10) || 1),
        cooldownCoinLimit: Number.isFinite(limitVal) && limitVal >= 0 ? limitVal : 15,
        cooldownHours: Number.isFinite(hoursVal) && hoursVal > 0 ? hoursVal : 1.5,
      };
    } catch {
      return { targetNew: 5, rewardCoins: 3, bonusEveryN: 3, bonusRewardCoins: 1, cooldownCoinLimit: 15, cooldownHours: 1.5 };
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

  
  function pruneOldDateKeys(dateMap, keepDays = 14) {
    if (!dateMap || typeof dateMap !== 'object') return;
    const keys = Object.keys(dateMap).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    if (keys.length > keepDays) {
      keys.slice(0, keys.length - keepDays).forEach(oldK => { delete dateMap[oldK]; });
    }
  }

  function saveAllState(st) {
    if (st && typeof st === 'object') Object.values(st).forEach(u => { if (u && u.days) pruneOldDateKeys(u.days, 14); });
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
    if (vId === 'ja') return 'ja';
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
    if (typeof rec.cycleEarnedCoins !== 'number') rec.cycleEarnedCoins = 0;
    if (typeof rec.cooldownUntil !== 'number') rec.cooldownUntil = 0;

    // 若冷卻時間已到期，自動解鎖並重置本輪累計賺取金幣數
    if (rec.cooldownUntil > 0 && Date.now() >= rec.cooldownUntil) {
      rec.cooldownUntil = 0;
      rec.cycleEarnedCoins = 0;
      saveAllState(all);
    }
    return { uid, day, cfg, all, rec };
  }

  function formatCooldownRemain(ms) {
    const totalSec = Math.max(1, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return t(`${hrs} 小時 ${String(mins).padStart(2, '0')} 分鐘`, `${hrs} 小时 ${String(mins).padStart(2, '0')} 分钟`, `${hrs}h ${String(mins).padStart(2, '0')}m`);
    }
    return t(`${mins} 分 ${String(secs).padStart(2, '0')} 秒`, `${mins} 分 ${String(secs).padStart(2, '0')} 秒`, `${mins}m ${String(secs).padStart(2, '0')}s`);
  }

  function recordCycleEarningsAndCheckCooldown(rec, cfg, earnedDelta) {
    if (!cfg.cooldownCoinLimit || cfg.cooldownCoinLimit <= 0) return;
    rec.cycleEarnedCoins = (rec.cycleEarnedCoins || 0) + Math.max(0, earnedDelta);
    if (rec.cycleEarnedCoins >= cfg.cooldownCoinLimit) {
      const cdMs = Math.round(cfg.cooldownHours * 3600 * 1000);
      rec.cooldownUntil = Date.now() + cdMs;
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t(
          `⏳ 本輪已賺滿 ${rec.cycleEarnedCoins} 金幣！進入護眼休息冷卻期（${cfg.cooldownHours} 小時後恢復任務）`,
          `⏳ 本轮已赚满 ${rec.cycleEarnedCoins} 金币！进入护眼休息冷却期（${cfg.cooldownHours} 小时后恢复任务）`,
          `⏳ Reached ${rec.cycleEarnedCoins} coins! Cooldown active for ${cfg.cooldownHours}h`
        ));
      }
    }
  }

  function promptParentOverrideCooldown() {
    const savedPin = (localStorage.getItem('reading_parent_pin_v1') || '').trim();
    const hasPin = /^\d{4,6}$/.test(savedPin);
    const a = Math.floor(Math.random() * 8) + 12;
    const b = Math.floor(Math.random() * 4) + 6;
    const mathAns = String(a * b);

    document.getElementById('modal-dr-cd-override')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modal-dr-cd-override';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100999;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `
      <div style="background:#FFFDF7;border:2.5px solid #F59E0B;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;box-shadow:0 22px 45px rgba(0,0,0,0.35);text-align:center;">
        <div style="font-size:34px;margin-bottom:4px;">🔑⏳</div>
        <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#78350F;">${t('家長提前解除冷卻', '家长提前解除冷却', 'Parent Cooldown Override')}</h3>
        <p style="margin:0 0 12px;font-size:13px;color:#92400E;line-height:1.45;">
          ${hasPin ? t('請輸入 4～6 位家長密碼以解除冷卻：', '请输入 4～6 位家长密码以解除冷却：', 'Enter Parent PIN to clear cooldown:') : `${t('請計算驗證題以解除冷卻：', '请计算验证题以解除冷却：', 'Solve to unlock:')} <strong>${a} × ${b} = ?</strong>`}
        </p>
        <input id="dr-cd-inp" type="tel" inputmode="numeric" maxlength="6" autocomplete="off" style="-webkit-text-security:disc;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #F59E0B;background:#FFF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;">
        <div id="dr-cd-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="dr-cd-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">${t('取消', '取消', 'Cancel')}</button>
          <button type="button" id="dr-cd-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#D97706;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">${t('確認解除', '确认解除', 'Unlock')}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const inp = overlay.querySelector('#dr-cd-inp');
    const err = overlay.querySelector('#dr-cd-err');
    setTimeout(() => inp && inp.focus(), 40);
    const close = () => overlay.remove();
    const check = () => {
      const val = (inp.value || '').trim();
      const pass = hasPin ? (val === savedPin) : (val === mathAns);
      if (pass) {
        const { all, rec } = getTodayRecord();
        rec.cooldownUntil = 0;
        rec.cycleEarnedCoins = 0;
        saveAllState(all);
        close();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 已提前解除任務冷卻期！', '✅ 已提前解除任务冷却期！', '✅ Cooldown cleared!'));
        }
        if (window.RewardHub && typeof window.RewardHub.refresh === 'function') window.RewardHub.refresh();
      } else {
        err.textContent = t('❌ 驗證不正確，請重試', '❌ 验证不正确，请重试', '❌ Incorrect');
        inp.value = '';
        inp.focus();
      }
    };
    overlay.querySelector('#dr-cd-ok').onclick = check;
    overlay.querySelector('#dr-cd-cancel').onclick = close;
    inp.onkeydown = (e) => { if (e.key === 'Enter') check(); else if (e.key === 'Escape') close(); };
  }

  function evaluateRewards(rec, cfg) {
    if (!isParentActive()) return false;
    if (rec.cooldownUntil && Date.now() < rec.cooldownUntil) return false;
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
      recordCycleEarningsAndCheckCooldown(rec, cfg, coinsEarned);
      grantedAny = true;
    }

    // 任務二：完成任務一後，之後每多過 bonusEveryN 關循環發放 bonusRewardCoins 金幣
    if (rec.rewarded && !(rec.cooldownUntil && Date.now() < rec.cooldownUntil)) {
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
        recordCycleEarningsAndCheckCooldown(rec, cfg, totalBonusCoins);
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

    const inCooldown = Boolean(rec.cooldownUntil && Date.now() < rec.cooldownUntil);
    let changed = false;
    if (!inCooldown) {
      for (const sid of currentPassed) {
        if (!rec.baselinePassed.includes(sid) && !rec.newPassed.includes(sid)) {
          rec.newPassed.push(sid);
          changed = true;
        }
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
    const inCooldown = Boolean(rec.cooldownUntil && Date.now() < rec.cooldownUntil);
    const remainText = inCooldown ? formatCooldownRemain(rec.cooldownUntil - Date.now()) : '';
    const cooldownBannerHtml = (cfg.cooldownCoinLimit > 0)
      ? (inCooldown
          ? '<div style="padding:12px;border-radius:14px;border:2px solid #F87171;background:linear-gradient(135deg,#FEF2F2,#FEE2E2);margin-bottom:10px;text-align:center;">' +
              '<div style="font-size:15px;font-weight:900;color:#991B1B;margin-bottom:4px;">⏳ ' + t('賺金幣任務冷卻休息中（護眼保護）', '赚金币任务冷却休息中（护眼保护）', 'Quest Cooldown Active (Eye Rest)') + '</div>' +
              '<div style="font-size:12px;font-weight:800;color:#B91C1C;margin-bottom:8px;">' + t(`本輪已賺滿 ${rec.cycleEarnedCoins} / ${cfg.cooldownCoinLimit} 金幣，還剩 <strong>${remainText}</strong> 後恢復任務！`, `本轮已赚满 ${rec.cycleEarnedCoins} / ${cfg.cooldownCoinLimit} 金币，还剩 <strong>${remainText}</strong> 后恢复任务！`, `Earned ${rec.cycleEarnedCoins}/${cfg.cooldownCoinLimit} coins. Resumes in <strong>${remainText}</strong>`) + '</div>' +
              '<button type="button" id="dr-btn-override-cd" style="padding:5px 12px;border-radius:999px;border:1px solid #FCA5A5;background:#FFF;color:#DC2626;font-size:11px;font-weight:900;cursor:pointer;">🔑 ' + t('家長輸入密碼提前解除', '家长输入密码提前解除', 'Parent Override') + '</button>' +
            '</div>'
          : '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:11px;background:#F8FAFC;border:1px solid #E2E8F0;margin-bottom:10px;font-size:12px;font-weight:800;color:#475569;">' +
              '<span>🛡️ ' + t(`本輪任務額度（滿 ${cfg.cooldownCoinLimit} 幣休息 ${cfg.cooldownHours} 小時）`, `本轮任务额度（满 ${cfg.cooldownCoinLimit} 币休息 ${cfg.cooldownHours} 小时）`, `Cycle Limit (${cfg.cooldownHours}h rest at ${cfg.cooldownCoinLimit} coins)`) + '</span>' +
              '<span style="color:#D97706;font-weight:900;">' + (rec.cycleEarnedCoins || 0) + ' / ' + cfg.cooldownCoinLimit + ' 🪙</span>' +
            '</div>')
      : '';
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
        '<div style="font-size:12px;font-weight:800;color:#B45309;margin-bottom:7px;">🎁 ' + t(`完成獎賞：${cfg.rewardCoins} 枚金幣 <span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span>`, `完成奖赏：${cfg.rewardCoins} 枚金币 <span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span>`, `Reward: ${cfg.rewardCoins} Coins <span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span>`) + '</div>' +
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
          '<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> ' + t(`每輪獎賞：${cfg.bonusRewardCoins} 枚金幣（今日已獲 ${rec.bonusCyclesClaimed} 輪 = ${rec.bonusCyclesClaimed * cfg.bonusRewardCoins} 金幣）`, `每轮奖赏：${cfg.bonusRewardCoins} 枚金币（今日已获 ${rec.bonusCyclesClaimed} 轮 = ${rec.bonusCyclesClaimed * cfg.bonusRewardCoins} 金币）`, `+${cfg.bonusRewardCoins} Coin(s)/loop (Claimed ${rec.bonusCyclesClaimed}x)`) +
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

    container.innerHTML = cooldownBannerHtml + '<div style="' + (inCooldown ? 'opacity:0.52;pointer-events:none;' : '') + '">' + task1Html + task2Html + '</div>' + listHtml;
    const ovBtn = container.querySelector('#dr-btn-override-cd');
    if (ovBtn) ovBtn.onclick = promptParentOverrideCooldown;
  }

  window.DailyRewardSubPlugin = {
    getBadgeText: () => {
      if (!isMounted || !isParentActive()) return '';
      const { cfg, rec } = getTodayRecord();
      if (rec.cooldownUntil && Date.now() < rec.cooldownUntil) {
        return t('⏳ 任務冷卻中', '⏳ 任务冷却中', '⏳ Cooldown');
      }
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

  
  const settingsSchema = [
    {
      key: 'targetNew',
      type: 'select',
      default: '5',
      get: () => String(getCfg().targetNew || 5),
      set: (v) => {
        saveCfg({ targetNew: Math.max(1, parseInt(v, 10) || 5) });
        syncWithLatestProgress();
        if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
      },
      options: [2, 3, 5, 8, 10].map(n => ({
        value: String(n),
        labels: { hk: '每日' + n + '關', cn: '每日' + n + '关', en: n + '/day' }
      }))
    },
    {
      key: 'rewardCoins',
      type: 'select',
      default: '3',
      get: () => String(getCfg().rewardCoins || 3),
      set: (v) => {
        saveCfg({ rewardCoins: Math.max(1, parseInt(v, 10) || 3) });
        syncWithLatestProgress();
      },
      options: [1, 2, 3, 5, 10].map(m => ({
        value: String(m),
        labels: { hk: '獎' + m + '金幣', cn: '奖' + m + '金币', en: '+' + m + ' Coin' }
      }))
    },
    {
      key: 'bonusLoop',
      fullRow: true,
      type: 'multi_select',
      accentColor: '#1D4ED8',
      labels: { hk: '🔁 任務二（達標後循環）：', cn: '🔁 任务二（达标后循环）：', en: '🔁 Quest 2 (Loop):' },
      controls: [
        {
          get: () => String(getCfg().bonusEveryN || 3),
          set: (v) => {
            saveCfg({ bonusEveryN: Math.max(1, parseInt(v, 10) || 3) });
            syncWithLatestProgress();
            if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
          },
          options: [1, 2, 3, 5, 8, 10].map(n => ({
            value: String(n),
            labels: { hk: '每過' + n + '關', cn: '每过' + n + '关', en: 'Every ' + n }
          }))
        },
        {
          get: () => String(getCfg().bonusRewardCoins || 1),
          set: (v) => {
            saveCfg({ bonusRewardCoins: Math.max(1, parseInt(v, 10) || 1) });
            syncWithLatestProgress();
          },
          options: [1, 2, 3, 5, 10].map(m => ({
            value: String(m),
            labels: { hk: '獎' + m + '金幣', cn: '奖' + m + '金币', en: '+' + m + ' Coin' }
          }))
        }
      ]
    },
    {
      key: 'cooldownControl',
      fullRow: true,
      type: 'multi_select',
      accentColor: '#DC2626',
      labels: { hk: '⏳ 冷卻保護（滿額休息）：', cn: '⏳ 冷却保护（满额休息）：', en: '⏳ Cooldown Protection:' },
      controls: [
        {
          get: () => String(getCfg().cooldownCoinLimit ?? 15),
          set: (v) => {
            const val = Math.max(0, parseInt(v, 10) || 0);
            saveCfg({ cooldownCoinLimit: val });
            if (val === 0) {
              const { all, rec } = getTodayRecord();
              rec.cooldownUntil = 0;
              rec.cycleEarnedCoins = 0;
              saveAllState(all);
            }
            syncWithLatestProgress();
            if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
          },
          options: [0, 5, 8, 10, 12, 15, 20, 25, 30].map(c => ({
            value: String(c),
            labels: c === 0
              ? { hk: '關閉不限制', cn: '关闭不限制', en: 'Off (No limit)' }
              : { hk: '滿 ' + c + ' 金幣冷卻', cn: '满 ' + c + ' 金币冷却', en: 'At ' + c + ' Coins' }
          }))
        },
        {
          get: () => String(getCfg().cooldownHours || 1.5),
          set: (v) => {
            saveCfg({ cooldownHours: Math.max(0.5, parseFloat(v) || 1.5) });
            if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
          },
          options: [0.5, 1, 1.5, 2, 2.5, 3, 4, 6, 8, 12].map(h => ({
            value: String(h),
            labels: { hk: '休息 ' + h + ' 小時', cn: '休息 ' + h + ' 小时', en: 'Rest ' + h + ' hrs' }
          }))
        }
      ]
    }
  ];

  return {
    settings: settingsSchema,
    mount,
    unmount,
    onStoryOpen: syncWithLatestProgress,
    onStoryComplete: syncWithLatestProgress,
    onLangChange: () => {
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  };
})());
