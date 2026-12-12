PluginManager.define('daily_checkin', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const CFG_KEY = 'reading_daily_checkin_cfg_v1';
  const STATE_KEY = 'reading_daily_checkin_state_v1';
  let isMounted = false;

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
        dailyCoins: Math.max(1, parseInt(raw.dailyCoins ?? 1, 10) || 1),
      };
    } catch {
      return { dailyCoins: 1 };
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

  const getBaseUid = () =>
    (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

  const getLang = () => {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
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

  function isClaimedToday(uid = getBaseUid()) {
    const all = getAllState();
    const day = todayStr();
    return Boolean(all[uid] && all[uid][day] && all[uid][day].claimed);
  }

  function claimToday() {
    if (!isMounted || !isParentActive()) return false;
    const uid = getBaseUid();
    const day = todayStr();
    const cfg = getCfg();
    const all = getAllState();
    if (!all[uid]) all[uid] = {};
    if (all[uid][day] && all[uid][day].claimed) {
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('📅 今天已經領取過每日簽到金幣囉！', '📅 今天已经领取过每日签到金币啰！', '📅 Already claimed today!'));
      }
      return false;
    }

    const amount = cfg.dailyCoins;
    all[uid][day] = { claimed: true, amount, ts: Date.now() };
    saveAllState(all);

    window.RewardHub.addCoins(
      amount,
      t(`每日簽到領取（+${amount} 金幣）`, `每日签到领取（+${amount} 金币）`, `Daily Check-in (+${amount} Coins)`),
      uid
    );

    if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(t(`🎉 簽到成功！領取了 ${amount} 枚金幣！`, `🎉 签到成功！领取了 ${amount} 枚金币！`, `🎉 Checked in! Claimed ${amount} Coin(s)!`));
    }
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    return true;
  }

  function renderCheckinSection(container) {
    if (!container) return;
    const cfg = getCfg();
    const claimed = isClaimedToday();

    container.innerHTML =
      '<div style="padding:12px;border-radius:14px;border:1.5px solid ' + (claimed ? '#86EFAC' : '#F59E0B') + ';background:' + (claimed ? '#F0FDF4' : 'linear-gradient(135deg,#FFFBEB,#FEF3C7)') + ';display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;">' +
        '<div style="min-width:0;">' +
          '<div style="font-size:14px;font-weight:900;color:#92400E;">📅 ' + t('每日簽到獎賞', '每日签到奖赏', 'Daily Check-in Reward') + '</div>' +
          '<div style="font-size:12px;color:#B45309;margin-top:2px;">' +
            (claimed
              ? t('今日已領取每日簽到金幣，明天記得再來喔！', '今日已领取每日签到金币，明天记得再来喔！', 'Claimed today! Come back tomorrow!')
              : t(`每天點擊即可免費領取 ${cfg.dailyCoins} 枚金幣 <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`, `每天点击即可免费领取 ${cfg.dailyCoins} 枚金币 <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`, `Tap to claim ${cfg.dailyCoins} free Coin(s) today <svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg>`)) +
          '</div>' +
        '</div>' +
        '<button type="button" id="dci-claim-btn" ' + (claimed ? 'disabled' : '') + ' style="flex-shrink:0;padding:9px 14px;border-radius:11px;border:none;font-size:13px;font-weight:900;cursor:' + (claimed ? 'default' : 'pointer') + ';background:' + (claimed ? '#DCFCE7' : 'linear-gradient(135deg,#F59E0B,#D97706)') + ';color:' + (claimed ? '#15803D' : '#FFF') + ';box-shadow:' + (claimed ? 'none' : '0 3px 10px rgba(217,119,6,0.3)') + ';">' +
          (claimed
            ? '✅ ' + t('已領取', '已领取', 'Claimed')
            : '<svg viewBox="0 0 24 24" width="16" height="16" style="display:inline-block;vertical-align:-3px;flex-shrink:0;" aria-hidden="true"><defs><radialGradient id="rhCoinGrad" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FEF08A"/><stop offset="55%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#rhCoinGrad)" stroke="#D97706" stroke-width="1.5"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#FEF3C7" stroke-width="1" stroke-dasharray="2 1.5"/><text x="12" y="16" text-anchor="middle" font-size="11" font-weight="900" font-family="Arial,sans-serif" fill="#78350F">$</text></svg> ' + t(`領取 ${cfg.dailyCoins} 金幣`, `领取 ${cfg.dailyCoins} 金币`, `Claim ${cfg.dailyCoins}`)) +
        '</button>' +
      '</div>';

    const btn = container.querySelector('#dci-claim-btn');
    if (btn && !claimed) {
      btn.onclick = () => {
        if (claimToday() && window.RewardHub && window.RewardHub.openModal) {
          window.RewardHub.openModal('quests');
        }
      };
    }
  }

  window.DailyCheckinSubPlugin = {
    isActive: () => isMounted && isParentActive(),
    isClaimedToday,
    claimToday,
    getCfg,
    renderCheckinSection
  };

  function mount() {
    if (isMounted) return;
    if (!isParentActive()) {
      if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
        return;
      }
    }
    isMounted = true;
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
  }

  function unmount() {
    isMounted = false;
    if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('daily_checkin')) {
      mount();
    }
  });
  window.addEventListener('reading:reward-hub-unmounted', unmount);

  return {
    mount,
    unmount,
    onLangChange: () => {
      if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
    }
  };
})());
