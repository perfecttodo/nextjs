PluginManager.define('gift_network_unlock', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const CFG_KEY = 'reading_gift_network_cfg_v1';
  const GIFT_ID = 'network_unlock';
  const DEFAULT_URL_TPL = 'http://localhost:5001/enable?coin={coin}';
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
      const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); if (raw._migratedDefault2 !== true) { raw.costCoins = 2; raw._migratedDefault2 = true; try { localStorage.setItem(CFG_KEY, JSON.stringify(raw)); } catch {} }
      return {
        costCoins: Math.max(1, parseInt(raw.costCoins ?? 2, 10) || 2),
        enableUrl: (typeof raw.enableUrl === 'string' && raw.enableUrl.trim())
          ? raw.enableUrl.trim()
          : DEFAULT_URL_TPL,
      };
    } catch {
      return { costCoins: 2, enableUrl: DEFAULT_URL_TPL };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  function buildTargetRequestUrl(spentCoins) {
    const cfg = getCfg();
    const coinVal = String(Math.max(1, Number(spentCoins) || cfg.costCoins));
    let url = (cfg.enableUrl || DEFAULT_URL_TPL).trim();
    if (url.includes('{coin}')) {
      return url.replace(/\{coin\}/g, encodeURIComponent(coinVal));
    }
    if (/[?&]coin=/.test(url)) {
      return url.replace(/([?&]coin=)[^&]*/, '$1' + encodeURIComponent(coinVal));
    }
    return url + (url.includes('?') ? '&' : '?') + 'coin=' + encodeURIComponent(coinVal);
  }

  const getLang = () => {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };

  const t = (hk, cn, en) => {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function closeNetworkModal() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    document.getElementById('gift-network-unlock-modal')?.remove();
  }

  function sendEnableRequestViaIframe(container, spentCoins) {
    const targetUrl = buildTargetRequestUrl(spentCoins);
    const oldFrame = document.getElementById('gift-network-request-iframe');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'gift-network-request-iframe';
    iframe.src = targetUrl;
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'display:none;width:0;height:0;border:0;position:absolute;left:-9999px;';
    (container || document.body).appendChild(iframe);
    return targetUrl;
  }

  function openNetworkUnlockModal(redeemMeta) {
    if (!isParentActive()) return;
    closeNetworkModal();
    let remainSec = 10;
    const cfg = getCfg();
    const qty = Math.max(1, Number(redeemMeta && redeemMeta.qty) || 1);
    const totalCoins = Math.max(1, Number(redeemMeta && redeemMeta.totalCoins) || (qty * cfg.costCoins));

    const overlay = document.createElement('div');
    overlay.id = 'gift-network-unlock-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.62);z-index:10090;display:flex;align-items:center;justify-content:center;padding:16px;';

    const badgeSub = qty > 1
      ? '<div style="display:inline-block;margin-bottom:10px;padding:3px 10px;border-radius:999px;background:#DBEAFE;border:1px solid #93C5FD;color:#1E40AF;font-size:12px;font-weight:900;">' +
          t(`✨ 已一次兌換 ${qty} 份（共 ${totalCoins} 枚金幣）`, `✨ 已一次兑换 ${qty} 份（共 ${totalCoins} 枚金币）`, `✨ Redeemed ${qty}x (${totalCoins} Coins)`) +
        '</div>'
      : '';

    overlay.innerHTML =
      '<div style="background:linear-gradient(135deg,#EFF6FF,#DBEAFE);border:3px solid #3B82F6;border-radius:22px;max-width:380px;width:100%;padding:24px 20px;text-align:center;box-shadow:0 22px 55px rgba(37,99,235,0.35);">' +
        '<div style="font-size:52px;line-height:1.1;margin-bottom:8px;">🌐✨</div>' +
        '<h3 style="margin:0 0 8px;font-size:20px;color:#1E3A8A;">' + t('兌換成功！網路特權已解鎖', '兑换成功！网络特权已解锁', 'Redeemed! Network Unlock Ready') + '</h3>' +
        badgeSub +
        '<p style="margin:0 0 16px;font-size:13px;color:#1D4ED8;line-height:1.5;">' +
          t('請點擊下方「開啟網路」按鈕，本視窗將於 <strong id="gnw-sec">10</strong> 秒後自動關閉', '请点击下方「开启网络」按钮，本视窗将于 <strong id="gnw-sec">10</strong> 秒后自动关闭', 'Tap "Enable Network" below. Auto-closes in <strong id="gnw-sec">10</strong>s') +
        '</p>' +
        '<button type="button" id="gnw-action-btn" style="width:100%;padding:14px 20px;border-radius:14px;border:none;background:linear-gradient(135deg,#2563EB,#1D4ED8);color:#FFF;font-size:17px;font-weight:900;cursor:pointer;box-shadow:0 6px 18px rgba(37,99,235,0.38);margin-bottom:12px;">' +
          '🌐 ' + t('開啟網路', '开启网络', 'Enable Network') +
        '</button>' +
        '<div id="gnw-iframe-slot" style="display:none;"></div>' +
        '<div style="font-size:12px;font-weight:800;color:#64748B;">⏱️ ' +
          t('倒數計時：<span id="gnw-countdown">10</span> 秒後自動關閉', '倒数计时：<span id="gnw-countdown">10</span> 秒后自动关闭', 'Closing in <span id="gnw-countdown">10</span>s') +
        '</div>' +
      '</div>';

    document.body.appendChild(overlay);

    const actionBtn = overlay.querySelector('#gnw-action-btn');
    const iframeSlot = overlay.querySelector('#gnw-iframe-slot');

    if (actionBtn) {
      actionBtn.onclick = () => {
        const sentUrl = sendEnableRequestViaIframe(iframeSlot, totalCoins);
        actionBtn.disabled = true;
        actionBtn.style.background = 'linear-gradient(135deg,#16A34A,#15803D)';
        actionBtn.innerHTML = '✅ ' + t('網路已開啟！', '网络已开启！', 'Network Enabled!');
        window.dispatchEvent(new CustomEvent('reading:gift-network-activated', { detail: { ts: Date.now(), qty, totalCoins, url: sentUrl } }));
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('🌐 網路已開啟！', '🌐 网络已开启！', '🌐 Network enabled!'));
        }
      };
    }

    countdownTimer = setInterval(() => {
      remainSec--;
      const secEl = overlay.querySelector('#gnw-sec');
      const cdEl = overlay.querySelector('#gnw-countdown');
      if (secEl) secEl.textContent = String(Math.max(0, remainSec));
      if (cdEl) cdEl.textContent = String(Math.max(0, remainSec));
      if (remainSec <= 0) {
        closeNetworkModal();
      }
    }, 1000);
  }

  function registerNetworkGift() {
    if (!isParentActive()) return;
    window.RewardHub.registerGift({
      id: GIFT_ID,
      order: 10,
      icon: '🌐',
      allowMulti: true,
      getCost: () => getCfg().costCoins,
      isEnabled: () => isMounted && isParentActive(),
      titles: {
        hk: '🌐 開啟網路',
        tw: '🌐 開啟網路',
        cn: '🌐 开启网络',
        en: '🌐 Enable Network'
      },
      getDesc: (lang) => {
        const c = getCfg().costCoins;
        if (lang === 'en') return `Requires at least ${c} Coin(s) each, redeem multiple at once (auto-closes in 10s)`;
        if (lang === 'cn') return `每次至少需${c}金币，可一次兑换多份合并开启（10 秒自动关闭）`;
        return `每次至少需${c}金幣，可一次兌換多份合併開啟（10 秒自動關閉）`;
      },
      onRedeem: openNetworkUnlockModal
    });
  }

  window.GiftNetworkUnlockPlugin = {
    getCfg,
    saveCfg,
    buildTargetRequestUrl,
    openModal: openNetworkUnlockModal
  };

  function mount() {
    if (isMounted) return;
    if (!isParentActive()) {
      if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && !PluginManager.isEnabled(PARENT_ID)) {
        return;
      }
    }
    isMounted = true;
    registerNetworkGift();
  }

  function unmount() {
    isMounted = false;
    closeNetworkModal();
    if (window.RewardHub && typeof window.RewardHub.unregisterGift === 'function') {
      window.RewardHub.unregisterGift(GIFT_ID);
    }
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('gift_network_unlock')) {
      isMounted = true;
      registerNetworkGift();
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
      },
      options: [1, 2, 3, 5, 8, 10, 15].map(c => ({
        value: String(c),
        labels: { hk: '需' + c + '金幣', cn: '需' + c + '金币', en: c + ' Coins' }
      }))
    },
    {
      key: 'enableUrl',
      fullRow: true,
      type: 'text',
      placeholder: DEFAULT_URL_TPL,
      labels: { hk: '🔗 請求URL：', cn: '🔗 请求URL：', en: '🔗 Request URL:' },
      get: () => getCfg().enableUrl || DEFAULT_URL_TPL,
      set: (v) => {
        const val = String(v || '').trim() || DEFAULT_URL_TPL;
        saveCfg({ enableUrl: val });
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 已儲存網路開啟請求 URL', '✅ 已储存网络开启请求 URL', '✅ Saved network enable URL'));
        }
      }
    }
  ];

  return {
    settings: settingsSchema,
    mount,
    unmount
  };
})());
