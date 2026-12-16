PluginManager.define('gift_game_hall', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const PLUGIN_ID = 'gift_game_hall';
  const CFG_KEY = 'reading_gift_game_hall_cfg_v1';
  const PASS_KEY = 'reading_gift_game_hall_pass_v1';
  const GIFT_ID = 'game_hall';

  let isMounted = false;
  let countdownTimer = null;

  function isParentActive() {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
      return false;
    }
    return Boolean(window.RewardHub && typeof window.RewardHub.registerGift === 'function' && window.RewardHub.isActive && window.RewardHub.isActive());
  }

  function getCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return {
        costCoins: Math.max(1, parseInt(raw.costCoins ?? 2, 10) || 2),
        playMinutes: Math.max(1, parseInt(raw.playMinutes ?? 5, 10) || 5),
      };
    } catch {
      return { costCoins: 2, playMinutes: 5 };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  const getLang = () => {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };

  const t = (hk, cn, en, ja) => {
    const l = getLang();
    if (l === 'ja') return ja || en || hk;
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function resolveGamesUrl() {
    const base = window.APP_BASE || './';
    return (base.endsWith('/') ? base : base + '/') + '../games/index.html';
  }

  function closeGameHallModal(isTimeout) {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    try { localStorage.removeItem(PASS_KEY); } catch {}
    document.getElementById('gift-game-hall-modal')?.remove();
    document.getElementById('gift-game-hall-stage')?.remove();

    if (isTimeout) {
      const msg = t(
        '⏰ 遊戲大廳時間到囉！休息一下，繼續回來讀故事賺金幣吧！',
        '⏰ 游戏大厅时间到啦！休息一下，继续回来读故事赚金币吧！',
        '⏰ Game Hall time is up! Take a break and read stories to earn more coins!',
        '⏰ ゲームホールの時間はおしまい！休憩して、またお話を読みましょう！'
      );
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(msg);
      } else if (typeof showToast === 'function') {
        showToast(msg);
      } else {
        alert(msg);
      }
    }
  }

  function launchGameHallStage(totalMinutes) {
    closeGameHallModal(false);
    const totalSec = Math.max(10, Math.round(Number(totalMinutes) * 60));
    const endTime = Date.now() + totalSec * 1000;
    try { localStorage.setItem(PASS_KEY, String(endTime)); } catch {}

    const stage = document.createElement('div');
    stage.id = 'gift-game-hall-stage';
    stage.style.cssText = 'position:fixed;inset:0;z-index:10120;background:#0F172A;display:flex;flex-direction:column;';

    const topBar = document.createElement('div');
    topBar.style.cssText = 'height:50px;background:linear-gradient(135deg,#6D28D9,#DB2777);color:#FFF;display:flex;align-items:center;justify-content:space-between;padding:0 16px;box-shadow:0 4px 14px rgba(0,0,0,0.35);flex-shrink:0;';

    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-weight:900;font-size:15px;display:flex;align-items:center;gap:6px;';
    titleEl.textContent = t('🎮 遊戲大廳', '🎮 游戏大厅', '🎮 Game Hall', '🎮 ゲームホール');

    const countdownBadge = document.createElement('div');
    countdownBadge.id = 'ggh-stage-timer';
    countdownBadge.style.cssText = 'background:rgba(0,0,0,0.32);border:1.5px solid rgba(255,255,255,0.5);padding:4px 14px;border-radius:999px;font-weight:900;font-size:14px;letter-spacing:0.5px;';

    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.textContent = t('🚪 結束返回', '🚪 结束返回', '🚪 Exit', '🚪 もどる');
    exitBtn.style.cssText = 'background:#FFF;color:#6D28D9;border:none;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:900;cursor:pointer;';
    exitBtn.onclick = () => {
      if (confirm(t('確定要提前結束遊戲並關閉遊戲大廳嗎？', '确定要提前结束游戏并关闭游戏大厅吗？', 'Exit and close Game Hall early?', 'ゲームを終了して閉じますか？'))) {
        closeGameHallModal(false);
      }
    };

    topBar.appendChild(titleEl);
    topBar.appendChild(countdownBadge);
    topBar.appendChild(exitBtn);

    const iframe = document.createElement('iframe');
    iframe.id = 'ggh-games-iframe';
    iframe.src = resolveGamesUrl();
    iframe.style.cssText = 'flex:1;width:100%;height:100%;border:none;background:#FFF;';
    iframe.allow = 'autoplay; fullscreen';

    stage.appendChild(topBar);
    stage.appendChild(iframe);
    document.body.appendChild(stage);

    const tick = () => {
      const remMs = endTime - Date.now();
      if (remMs <= 0) {
        closeGameHallModal(true);
        return;
      }
      const remSec = Math.ceil(remMs / 1000);
      const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
      const ss = String(remSec % 60).padStart(2, '0');
      countdownBadge.textContent = t(
        `⏳ 還剩時間：${mm}:${ss}`,
        `⏳ 剩余时间：${mm}:${ss}`,
        `⏳ Time Left: ${mm}:${ss}`,
        `⏳ 残り時間：${mm}:${ss}`
      );
      if (remSec <= 30) {
        countdownBadge.style.background = '#DC2626';
      }
    };

    tick();
    countdownTimer = setInterval(tick, 500);
  }

  function openGameHallRedeemModal(redeemMeta) {
    if (!isParentActive()) return;
    closeGameHallModal(false);

    const cfg = getCfg();
    const qty = Math.max(1, Number(redeemMeta && redeemMeta.qty) || 1);
    const totalCoins = Math.max(1, Number(redeemMeta && redeemMeta.totalCoins) || (qty * cfg.costCoins));
    const totalMinutes = qty * cfg.playMinutes;

    const overlay = document.createElement('div');
    overlay.id = 'gift-game-hall-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.62);z-index:10095;display:flex;align-items:center;justify-content:center;padding:16px;';

    const badgeSub = qty > 1
      ? '<div style="display:inline-block;margin-bottom:10px;padding:3px 10px;border-radius:999px;background:#F3E8FF;border:1px solid #D8B4FE;color:#6B21A8;font-size:12px;font-weight:900;">' +
          t(`✨ 已一次兌換 ${qty} 份（共 ${totalCoins} 枚金幣 · 累計 ${totalMinutes} 分鐘）`, `✨ 已一次兑换 ${qty} 份（共 ${totalCoins} 枚金币 · 累计 ${totalMinutes} 分钟）`, `✨ Redeemed ${qty}x (${totalCoins} Coins · ${totalMinutes} mins)`, `✨ ${qty}回分交換済み（合計 ${totalCoins}コイン・${totalMinutes}分）`) +
        '</div>'
      : '';

    overlay.innerHTML =
      '<div style="background:linear-gradient(135deg,#FAF5FF,#F3E8FF);border:3px solid #9333EA;border-radius:22px;max-width:380px;width:100%;padding:24px 20px;text-align:center;box-shadow:0 22px 55px rgba(126,34,206,0.35);">' +
        '<div style="font-size:52px;line-height:1.1;margin-bottom:8px;">🎮✨</div>' +
        '<h3 style="margin:0 0 8px;font-size:20px;color:#581C87;">' + t('兌換成功！遊戲大廳已解鎖', '兑换成功！游戏大厅已解锁', 'Redeemed! Game Hall Unlocked', '交換成功！ゲームホール解放') + '</h3>' +
        badgeSub +
        '<p style="margin:0 0 16px;font-size:13px;color:#6B21A8;line-height:1.5;">' +
          t(`點擊下方「進入遊戲大廳」，開啟後可遊玩 <strong>${totalMinutes} 分鐘</strong>，時間到後將自動關閉返回！`, `点击下方「进入游戏大厅」，开启后可游玩 <strong>${totalMinutes} 分钟</strong>，时间到后将自动关闭返回！`, `Tap "Enter Game Hall" below to play for <strong>${totalMinutes} mins</strong>. Auto-closes when time is up!`, `下の「ゲームホールに入る」を押すと <strong>${totalMinutes}分間</strong> 遊べます。時間になると自動で閉じます！`) +
        '</p>' +
        '<button type="button" id="ggh-enter-btn" style="width:100%;padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,#7C3AED,#DB2777);color:#FFF;font-size:17px;font-weight:900;cursor:pointer;box-shadow:0 6px 18px rgba(124,58,237,0.38);">' +
          '🎮 ' + t(`進入遊戲大廳（${totalMinutes} 分鐘）`, `进入游戏大厅（${totalMinutes} 分钟）`, `Enter Game Hall (${totalMinutes}m)`, `ゲームホールに入る（${totalMinutes}分）`) +
        '</button>' +
      '</div>';

    document.body.appendChild(overlay);

    const enterBtn = overlay.querySelector('#ggh-enter-btn');
    if (enterBtn) {
      enterBtn.onclick = () => {
        window.dispatchEvent(new CustomEvent('reading:gift-game-hall-activated', { detail: { ts: Date.now(), qty, totalCoins, totalMinutes } }));
        launchGameHallStage(totalMinutes);
      };
    }
  }

  function registerGameHallGift() {
    if (!isParentActive()) return;
    window.RewardHub.registerGift({
      id: GIFT_ID,
      order: 5,
      icon: '🎮',
      allowMulti: true,
      getCost: () => getCfg().costCoins,
      isEnabled: () => (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled(PLUGIN_ID)) && isParentActive(),
      titles: {
        hk: '🎮 遊戲大廳',
        tw: '🎮 遊戲大廳',
        cn: '🎮 游戏大厅',
        en: '🎮 Game Hall',
        ja: '🎮 ゲームホール'
      },
      getDesc: (lang) => {
        const c = getCfg();
        if (lang === 'ja') return `${c.costCoins}コインで ${c.playMinutes}分間プレイ可能（時間終了後に自動クローズ）`;
        if (lang === 'en') return `Costs ${c.costCoins} Coin(s) for ${c.playMinutes} min(s) of play (auto-closes when time is up)`;
        if (lang === 'cn') return `每次需 ${c.costCoins} 金币，可玩 ${c.playMinutes} 分钟（时间到后自动关闭）`;
        return `每次需 ${c.costCoins} 金幣，可玩 ${c.playMinutes} 分鐘（時間到後自動關閉）`;
      },
      onRedeem: openGameHallRedeemModal
    });
  }

  window.GiftGameHallPlugin = {
    getCfg,
    saveCfg,
    openModal: openGameHallRedeemModal,
    launchStage: launchGameHallStage,
    closeStage: () => closeGameHallModal(false)
  };

  function mount() {
    if (isMounted) return;
    if (!isParentActive()) {
      if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
        return;
      }
    }
    isMounted = true;
    registerGameHallGift();

    // 若頁面重新整理時仍在有效遊戲倒數時間內，自動恢復遊戲大廳與倒數計時條
    try {
      const savedEnd = Number(localStorage.getItem(PASS_KEY) || 0);
      if (savedEnd > Date.now()) {
        launchGameHallStage((savedEnd - Date.now()) / 60000);
      }
    } catch {}
  }

  function unmount() {
    isMounted = false;
    closeGameHallModal(false);
    if (window.RewardHub && typeof window.RewardHub.unregisterGift === 'function') {
      window.RewardHub.unregisterGift(GIFT_ID);
    }
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled(PLUGIN_ID)) {
      isMounted = true;
      registerGameHallGift();
    }
  });
  window.addEventListener('reading:reward-hub-unmounted', unmount);

  const settingsSchema = [
    {
      key: 'costCoins',
      type: 'select',
      default: '2',
      get: () => String(getCfg().costCoins || 2),
      set: (v) => {
        saveCfg({ costCoins: Math.max(1, parseInt(v, 10) || 2) });
        if (window.RewardHub && typeof window.RewardHub.refresh === 'function') window.RewardHub.refresh();
      },
      options: [1, 2, 3, 5, 8, 10, 15, 20].map(c => ({
        value: String(c),
        labels: { hk: '需 ' + c + ' 金幣', cn: '需 ' + c + ' 金币', en: c + ' Coins', ja: c + ' コイン' }
      }))
    },
    {
      key: 'playMinutes',
      type: 'select',
      default: '5',
      get: () => String(getCfg().playMinutes || 5),
      set: (v) => {
        saveCfg({ playMinutes: Math.max(1, parseInt(v, 10) || 5) });
        if (window.RewardHub && typeof window.RewardHub.refresh === 'function') window.RewardHub.refresh();
      },
      options: [1, 2, 3, 5, 10, 15, 20, 30].map(m => ({
        value: String(m),
        labels: { hk: '玩 ' + m + ' 分鐘', cn: '玩 ' + m + ' 分钟', en: m + ' Mins', ja: m + ' 分間' }
      }))
    }
  ];


  // 確保首次載入時預設開啟（僅執行一次遷移，之後完全尊重家長在高級設定中的開關）
  try {
    const migKey = 'reading_gift_game_hall_default_on_v1';
    if (!localStorage.getItem(migKey)) {
      localStorage.setItem(migKey, '1');
      if (typeof PluginManager !== 'undefined' && typeof PluginManager.enable === 'function') {
        PluginManager.enable(PLUGIN_ID);
      }
    }
  } catch {}

  // 若 RewardHub 已在插件載入前初始化完畢，立即自動掛載註冊禮物
  let _bootTries = 0;
  const _bootTimer = setInterval(() => {
    _bootTries++;
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled(PLUGIN_ID));
    if (enabled && isParentActive()) {
      isMounted = true;
      registerGameHallGift();
      clearInterval(_bootTimer);
    } else if (_bootTries > 25) {
      clearInterval(_bootTimer);
    }
  }, 200);


  function syncRegisterNow() {
    const enabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled(PLUGIN_ID));
    if (enabled && isParentActive()) {
      isMounted = true;
      registerGameHallGift();
      return true;
    }
    return false;
  }
  syncRegisterNow();

  return {
    settings: settingsSchema,
    mount,
    unmount
  };
})());
