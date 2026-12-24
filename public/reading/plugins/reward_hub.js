PluginManager.define('reward_hub', (() => {
  'use strict';

  const HUB_KEY = 'reading_reward_hub_v1';

  let _rhAudioCtx = null;
  function playCoinSound(coinCount = 1) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!_rhAudioCtx) _rhAudioCtx = new AudioCtx();
      if (_rhAudioCtx.state === 'suspended') {
        _rhAudioCtx.resume().catch(() => {});
      }

      const chimes = Math.max(1, Math.min(5, Math.round(Number(coinCount) || 1)));
      const now = _rhAudioCtx.currentTime;

      for (let i = 0; i < chimes; i++) {
        const t0 = now + i * 0.09;
        // 主音：經典 B5 (987.77Hz) -> E6 (1318.51Hz) 雙音階金幣響聲
        const osc = _rhAudioCtx.createOscillator();
        const gain = _rhAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(987.77, t0);
        osc.frequency.setValueAtTime(1318.51, t0 + 0.065);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.24, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

        osc.connect(gain);
        gain.connect(_rhAudioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.44);

        // 泛音層：高八度清亮金屬質感
        const osc2 = _rhAudioCtx.createOscillator();
        const gain2 = _rhAudioCtx.createGain();
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(1975.53, t0);
        osc2.frequency.setValueAtTime(2637.02, t0 + 0.065);

        gain2.gain.setValueAtTime(0.0001, t0);
        gain2.gain.exponentialRampToValueAtTime(0.09, t0 + 0.01);
        gain2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);

        osc2.connect(gain2);
        gain2.connect(_rhAudioCtx.destination);
        osc2.start(t0);
        osc2.stop(t0 + 0.3);
      }
    } catch {}
  }

  function pulsePillOnCoinGain() {
    const wrap = document.getElementById('reward-hub-pill');
    if (!wrap) return;
    wrap.style.transition = 'transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.25s ease';
    wrap.style.transform = 'scale(1.16)';
    wrap.style.boxShadow = '0 0 22px rgba(245, 158, 11, 0.85)';
    setTimeout(() => {
      if (wrap) {
        wrap.style.transform = 'scale(1)';
        wrap.style.boxShadow = '0 6px 20px rgba(0,0,0,0.2)';
      }
    }, 280);
  }


  function ensureSpinningCoinStyles() {
    if (document.getElementById('rh-coin-spin-style')) return;
    const st = document.createElement('style');
    st.id = 'rh-coin-spin-style';
    st.textContent = `
      @keyframes rhCoinRotateY {
        0%   { transform: perspective(160px) rotateY(0deg); }
        50%  { transform: perspective(160px) rotateY(180deg); }
        100% { transform: perspective(160px) rotateY(360deg); }
      }
      .rh-coin-spin {
        display: inline-block;
        width: 1.1em;
        height: 1.1em;
        vertical-align: middle;
        position: relative;
        top: -0.06em;
        margin: 0 2px;
        flex-shrink: 0;
        transform-style: preserve-3d;
        animation: rhCoinRotateY 3s linear infinite;
        will-change: transform;
      }
      .rh-coin-face {
        position: relative;
        display: block;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        border-radius: 50%;
        background: radial-gradient(circle at 32% 28%, #FEF9C3 0%, #FDE047 40%, #F59E0B 80%, #B45309 100%);
        border: 1.5px solid #92400E;
        box-shadow: inset 0 0 0 1.5px rgba(254, 249, 195, 0.9), 0 1px 1.5px rgba(120, 53, 15, 0.35);
      }
      .rh-coin-face::before {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        width: 24%;
        height: 52%;
        transform: translate(-50%, -50%);
        border-radius: 1.5px;
        background: #FEF9C3;
        border: 1px solid #92400E;
        box-sizing: border-box;
      }
    `;
    document.head.appendChild(st);
  }

  const COLLAPSE_KEY = 'reading_reward_hub_collapsed_v1';
  const POS_KEY = 'reading_reward_hub_pos_v1';
  let isDraggingPill = false;
  let justDraggedPill = false;

  function getSavedPillPos() {
    try {
      const raw = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
      if (raw && typeof raw.left === 'number' && typeof raw.top === 'number') return raw;
    } catch {}
    return null;
  }

  function savePillPos(left, top) {
    try { localStorage.setItem(POS_KEY, JSON.stringify({ left: Math.round(left), top: Math.round(top) })); } catch {}
  }

  function clampPillPos(wrap, left, top) {
    const rect = wrap.getBoundingClientRect();
    const w = rect.width || 160;
    const h = rect.height || 40;
    const maxL = Math.max(4, window.innerWidth - w - 4);
    const maxT = Math.max(4, window.innerHeight - h - 4);
    return {
      left: Math.max(4, Math.min(maxL, left)),
      top: Math.max(4, Math.min(maxT, top))
    };
  }

  function applyPillPosition(wrap) {
    const saved = getSavedPillPos();
    if (pillCollapsed) {
      const topVal = saved ? Math.max(8, Math.min(window.innerHeight - 48, saved.top)) : Math.max(8, window.innerHeight - 116);
      wrap.style.left = 'auto';
      wrap.style.right = '0px';
      wrap.style.bottom = 'auto';
      wrap.style.top = topVal + 'px';
      return;
    }
    if (saved) {
      const clamped = clampPillPos(wrap, saved.left, saved.top);
      wrap.style.right = 'auto';
      wrap.style.bottom = 'auto';
      wrap.style.left = clamped.left + 'px';
      wrap.style.top = clamped.top + 'px';
    } else {
      wrap.style.left = 'auto';
      wrap.style.top = 'auto';
      wrap.style.right = '12px';
      wrap.style.bottom = '76px';
    }
  }

  function bindPillDrag(wrap) {
    if (wrap.dataset.dragBound === '1') return;
    wrap.dataset.dragBound = '1';

    let startX = 0, startY = 0, origLeft = 0, origTop = 0, moved = false;

    const onDown = (clientX, clientY) => {
      const rect = wrap.getBoundingClientRect();
      startX = clientX;
      startY = clientY;
      origLeft = rect.left;
      origTop = rect.top;
      moved = false;
      isDraggingPill = true;
    };

    const onMove = (clientX, clientY, e) => {
      if (!isDraggingPill) return;
      const dx = clientX - startX;
      const dy = clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      justDraggedPill = true;
      if (e && e.cancelable) e.preventDefault();

      if (pillCollapsed) {
        // 收合狀態下僅允許上下調整高度並保持靠右邊緣
        const nextTop = Math.max(4, Math.min(window.innerHeight - 44, origTop + dy));
        wrap.style.right = '0px';
        wrap.style.left = 'auto';
        wrap.style.bottom = 'auto';
        wrap.style.top = nextTop + 'px';
      } else {
        const clamped = clampPillPos(wrap, origLeft + dx, origTop + dy);
        wrap.style.right = 'auto';
        wrap.style.bottom = 'auto';
        wrap.style.left = clamped.left + 'px';
        wrap.style.top = clamped.top + 'px';
      }
    };

    const onUp = () => {
      if (!isDraggingPill) return;
      isDraggingPill = false;
      if (moved) {
        const rect = wrap.getBoundingClientRect();
        const prev = getSavedPillPos();
        savePillPos(pillCollapsed ? (prev ? prev.left : window.innerWidth - 190) : rect.left, rect.top);
        setTimeout(() => { justDraggedPill = false; }, 120);
      } else {
        justDraggedPill = false;
      }
    };

    wrap.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      onDown(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => onMove(e.clientX, e.clientY, e));
    window.addEventListener('mouseup', onUp);

    wrap.addEventListener('touchstart', (e) => {
      if (!e.touches || e.touches.length !== 1) return;
      onDown(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (!isDraggingPill || !e.touches || e.touches.length !== 1) return;
      onMove(e.touches[0].clientX, e.touches[0].clientY, e);
    }, { passive: false });
    window.addEventListener('touchend', onUp);
    window.addEventListener('resize', () => applyPillPosition(wrap));
  }
  let isMounted = false;
  let modalOpen = false;
  let activeTab = 'gifts';
  let pillCollapsed = localStorage.getItem(COLLAPSE_KEY) === 'true';

  const registeredGifts = new Map();

  const getBaseUid = () =>
    (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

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

  function getStore() {
    try { return JSON.parse(localStorage.getItem(HUB_KEY) || '{}'); } catch { const rhSettingsObserver = new MutationObserver(() => {
    const body = document.getElementById('adv-settings-body');
    if (body && body.querySelector("button[onclick*='reward_hub']")) {
      applyHierarchyStyling();
    }
  });
  if (document.body) {
    rhSettingsObserver.observe(document.body, { childList: true, subtree: true });
  }

  if (!window.__rhGlobalCaptureBound) {
    window.__rhGlobalCaptureBound = true;
    document.addEventListener('click', (e) => {
      const pill = e.target && e.target.closest ? e.target.closest('#reward-hub-pill') : null;
      if (!pill || justDraggedPill) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.target.closest('#rh-pill-collapse')) {
        setPillCollapsed(true);
      } else if (e.target.closest('#rh-pill-expand')) {
        setPillCollapsed(false);
      } else {
        renderHubModal();
      }
    }, true);
  }

  return {}; }
  }

  function saveStore(data) {
    try { localStorage.setItem(HUB_KEY, JSON.stringify(data)); } catch {}
  }

  function getUserWallet(uid = getBaseUid()) {
    const store = getStore();
    if (!store[uid]) {
      store[uid] = { coins: 0, logs: [], inventory: [] };
      saveStore(store);
    }
    if (typeof store[uid].coins !== 'number') store[uid].coins = 0;
    if (!Array.isArray(store[uid].logs)) store[uid].logs = [];
    if (!Array.isArray(store[uid].inventory)) store[uid].inventory = [];
    return { store, wallet: store[uid], uid };
  }

  function getCoins(uid = getBaseUid()) {
    return getUserWallet(uid).wallet.coins;
  }

  function addCoins(amount, reasonText, uid = getBaseUid()) {
    if (!isMounted) return getCoins(uid);
    const val = Math.max(0, Math.round(Number(amount) || 0));
    if (val <= 0) return getCoins(uid);
    const { store, wallet } = getUserWallet(uid);
    wallet.coins += val;
    wallet.logs.unshift({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      delta: val,
      reason: String(reasonText || t('獲得獎勵金幣', '获得奖励金币', 'Earned reward coins')),
      ts: Date.now()
    });
    if (wallet.logs.length > 60) wallet.logs.length = 60;
    saveStore(store);
    renderFloatingPill();
    playCoinSound(val);
    pulsePillOnCoinGain();
    if (modalOpen) renderHubModal();
    window.dispatchEvent(new CustomEvent('reading:coins-changed', { detail: { uid, coins: wallet.coins, delta: val } }));
    return wallet.coins;
  }

  function spendCoins(amount, reasonText, uid = getBaseUid()) {
    if (!isMounted) return false;
    const val = Math.max(0, Math.round(Number(amount) || 0));
    const { store, wallet } = getUserWallet(uid);
    if (wallet.coins < val) return false;
    wallet.coins -= val;
    wallet.logs.unshift({
      id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      delta: -val,
      reason: String(reasonText || t('兌換禮物消耗金幣', '兑换礼物消耗金币', 'Redeemed gift')),
      ts: Date.now()
    });
    if (wallet.logs.length > 60) wallet.logs.length = 60;
    saveStore(store);
    renderFloatingPill();
    if (modalOpen) renderHubModal();
    window.dispatchEvent(new CustomEvent('reading:coins-changed', { detail: { uid, coins: wallet.coins, delta: -val } }));
    return true;
  }

  function registerGift(def) {
    if (!def || !def.id) return;
    registeredGifts.set(def.id, Object.assign({
      order: 50,
      icon: '🎁',
      getCost: () => 5,
      isEnabled: () => true,
      titles: { hk: def.id, cn: def.id, en: def.id },
      descs: { hk: '', cn: '', en: '' },
      onRedeem: null
    }, def));
    if (modalOpen) renderHubModal();
  }

  function unregisterGift(id) {
    registeredGifts.delete(id);
    if (modalOpen) renderHubModal();
  }

  function getChildSubPlugins() {
    if (typeof PluginManager === 'undefined' || !PluginManager.registry) return [];
    const list = [];
    for (const [id, meta] of PluginManager.registry.entries()) {
      if (meta && meta.parentPlugin === 'reward_hub') {
        list.push(meta);
      }
    }
    return list;
  }

  // 對齊「📝 故事綜合測驗（總控）」的層級呈現：直接為原生 .setting-row 加上樹狀縮排與父子連線
  function applyHierarchyStyling() { window.dispatchEvent(new CustomEvent('reading:reward-hub-settings-rendered')); }

  function setPillCollapsed(val) {
    pillCollapsed = Boolean(val);
    try { localStorage.setItem(COLLAPSE_KEY, pillCollapsed ? 'true' : 'false'); } catch {}
    renderFloatingPill();
  }

  function closeHubModal() {
    modalOpen = false;
    document.getElementById('reward-hub-modal')?.remove();
  }

  function renderHubModal(defaultTab) {
    if (!isMounted) return;
    const canClaimCheckin = Boolean(
      window.DailyCheckinSubPlugin &&
      window.DailyCheckinSubPlugin.isActive &&
      window.DailyCheckinSubPlugin.isActive() &&
      !window.DailyCheckinSubPlugin.isClaimedToday()
    );
    if (defaultTab) activeTab = defaultTab;
    else if (canClaimCheckin) activeTab = 'quests';

    modalOpen = true;
    document.getElementById('reward-hub-modal')?.remove();

    const coins = getCoins();
    const { wallet } = getUserWallet();
    const lang = getLang();

    const overlay = document.createElement('div');
    overlay.id = 'reward-hub-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.55);z-index:10080;display:flex;align-items:center;justify-content:center;padding:16px;';

    if (registeredGifts.size === 0) {
      window.dispatchEvent(new CustomEvent('reading:reward-hub-ready'));
    }
    const giftsList = Array.from(registeredGifts.values())
      .filter(g => !g.isEnabled || g.isEnabled())
      .sort((a, b) => (a.order || 50) - (b.order || 50));

    let bodyHtml = '';
    if (activeTab === 'gifts') {
      if (giftsList.length === 0) {
        bodyHtml = '<div style="text-align:center;padding:24px;color:#64748B;font-size:13px;">' + t('暫無可兌換禮物，請在高級設定中啟用禮物子插件！', '暂无可兑换礼物，请在高级设定中启用礼物子插件！', 'No gifts available. Enable gift sub-plugins in Settings!') + '</div>';
      } else {
        bodyHtml = '<div style="display:flex;flex-direction:column;gap:10px;">' +
          giftsList.map(g => {
            const unitCost = Math.max(1, Number(typeof g.getCost === 'function' ? g.getCost() : 5) || 5);
            const maxQty = g.allowMulti ? Math.max(1, Math.floor(coins / unitCost)) : 1;
            const canAfford = coins >= unitCost;
            const gTitle = (g.titles && (g.titles[lang] || g.titles.hk || g.titles.en)) || g.id;
            const gDesc = typeof g.getDesc === 'function' ? g.getDesc(lang) : ((g.descs && (g.descs[lang] || g.descs.hk || g.descs.en)) || '');
            const multiControlsHtml = (g.allowMulti && maxQty > 1)
              ? '<div data-multi-box="' + g.id + '" data-unit-cost="' + unitCost + '" data-max-qty="' + maxQty + '" data-cur-qty="1" style="display:inline-flex;align-items:center;gap:4px;margin-top:6px;background:#FEF3C7;border:1px solid #F59E0B;border-radius:8px;padding:2px 6px;">' +
                  '<button type="button" data-qty-act="dec" style="border:none;background:#F59E0B;color:#FFF;width:20px;height:20px;border-radius:5px;font-weight:900;cursor:pointer;line-height:1;">−</button>' +
                  '<span data-qty-label style="font-size:12px;font-weight:900;color:#92400E;padding:0 5px;">1 ' + t('份', '份', 'x') + '</span>' +
                  '<button type="button" data-qty-act="inc" style="border:none;background:#F59E0B;color:#FFF;width:20px;height:20px;border-radius:5px;font-weight:900;cursor:pointer;line-height:1;">+</button>' +
                  '<button type="button" data-qty-act="max" style="border:none;background:#D97706;color:#FFF;padding:2px 6px;border-radius:5px;font-size:11px;font-weight:900;cursor:pointer;margin-left:2px;">' + t('最多', '最多', 'Max') + '(' + maxQty + ')</button>' +
                '</div>'
              : '';
            return '<div style="padding:12px;border-radius:14px;border:1.5px solid ' + (canAfford ? '#FDE68A' : '#E2E8F0') + ';background:' + (canAfford ? '#FFFBEB' : '#F8FAFC') + ';display:flex;align-items:center;justify-content:space-between;gap:10px;">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                '<div style="font-size:28px;flex-shrink:0;">' + (g.icon || '🎁') + '</div>' +
                '<div style="min-width:0;">' +
                  '<div style="font-size:14px;font-weight:900;color:#1E293B;">' + gTitle + '</div>' +
                  '<div style="font-size:12px;color:#64748B;line-height:1.4;margin-top:2px;">' + gDesc + '</div>' +
                  multiControlsHtml +
                '</div>' +
              '</div>' +
              '<button type="button" data-redeem-id="' + g.id + '" data-redeem-qty="1" ' + (canAfford ? '' : 'disabled') + ' style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;padding:8px 13px;border-radius:11px;border:none;font-size:12px;font-weight:900;cursor:' + (canAfford ? 'pointer' : 'not-allowed') + ';background:' + (canAfford ? 'linear-gradient(135deg,#F59E0B,#D97706)' : '#CBD5E1') + ';color:#FFF;box-shadow:' + (canAfford ? '0 3px 10px rgba(217,119,6,0.28)' : 'none') + ';">' +
                '<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> <span data-btn-cost>' + unitCost + '</span> ' + t('兌換', '兑换', 'Redeem') +
              '</button>' +
            '</div>';
          }).join('') +
          ((typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('gift_physical_rewards'))
            ? '<button type="button" id="rh-btn-manage-phys-gifts" style="margin-top:4px;padding:9px 12px;border-radius:12px;border:1.5px dashed #F59E0B;background:#FFF;color:#B45309;font-size:12px;font-weight:900;cursor:pointer;">⚙️ ' + t('輔導員管理實物禮物 / 核銷兌換券', '辅导员管理实物礼物 / 核销兑换券', 'Manage Physical Gifts & Vouchers') + '</button>'
            : '') +
        '</div>';
      }
    } else if (activeTab === 'parent_award') {
      bodyHtml = '<div id="rh-parent-award-slot"></div>';
    } else if (activeTab === 'quests') {
      bodyHtml = '<div id="reward-hub-quests-slot"></div>';
    } else {
      bodyHtml = '<div id="rh-coin-logs-slot"></div>';
    }

    overlay.innerHTML =
      '<div style="background:#FFF;border-radius:20px;max-width:460px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 22px 55px rgba(0,0,0,0.24);">' +
        '<div style="padding:14px 18px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);border-bottom:1px solid #F59E0B;display:flex;justify-content:space-between;align-items:center;">' +
          '<div>' +
            '<strong style="font-size:16px;color:#92400E;"><span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> ' + t('獎賞與禮物兌換中心', '奖赏与礼物兑换中心', 'Reward & Gift Center') + '</strong>' +
            '<div style="display:flex;align-items:center;gap:4px;font-size:13px;font-weight:900;color:#B45309;margin-top:2px;">' + t('目前擁有金幣：', '目前拥有金币：', 'Current Coins: ') + '<span style="display:inline-flex;align-items:center;gap:3px;font-size:16px;color:#D97706;">' + coins + ' <span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span></span></div>' +
          '</div>' +
          '<button id="rhCloseModal" type="button" style="border:none;background:#F59E0B;color:#FFF;border-radius:9px;padding:5px 10px;font-weight:900;cursor:pointer;">✕</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;padding:10px 16px 0;background:#FFFBEB;border-bottom:1px solid #FDE68A;">' +
          [
            { id: 'gifts', label: '🎁 ' + t('禮物商店', '礼物商店', 'Gift Shop') },
      { id: 'parent_award', label: '🏅 ' + t('家長頒獎', '家长颁奖', 'Parent Award') },
            { id: 'quests', label: '🚀 ' + t('賺金幣任務', '赚金币任务', 'Daily Quests') },
            { id: 'logs', label: '📜 ' + t('金幣明細', '金币明细', 'Coin History') }
          ].map(tb => {
            const on = activeTab === tb.id;
            return '<button type="button" data-rh-tab="' + tb.id + '" style="flex:1;padding:8px 6px;border:none;border-bottom:3px solid ' + (on ? '#D97706' : 'transparent') + ';background:transparent;color:' + (on ? '#92400E' : '#78716C') + ';font-size:13px;font-weight:900;cursor:pointer;">' + tb.label + '</button>';
          }).join('') +
        '</div>' +
        '<div style="padding:16px;overflow-y:auto;flex:1;">' + bodyHtml + '</div>' +
      '</div>';

    document.body.appendChild(overlay);
    const physMgrHook = overlay.querySelector('#rh-btn-manage-phys-gifts');
    if (physMgrHook) {
      physMgrHook.onclick = () => {
        if (window.PhysicalGiftPlugin && typeof window.PhysicalGiftPlugin.openManagerModal === 'function') {
          window.PhysicalGiftPlugin.openManagerModal();
        }
      };
    }
    if (activeTab === 'logs') {
      const logsSlot = overlay.querySelector('#rh-coin-logs-slot');
      if (logsSlot) {
        const allLogs = Array.isArray(wallet.logs) ? wallet.logs : [];
        if (allLogs.length === 0) {
          logsSlot.innerHTML = '<div style="text-align:center;padding:28px 12px;color:#64748B;font-size:14px;font-weight:800;">🪙 ' + t('還沒有金幣紀錄，快去讀故事賺金幣吧！', '还没有金币纪录，快去读故事赚金币吧！', 'No coin records yet! Read stories to earn coins!') + '</div>';
        } else {
          let showLimit = 12;
          const now = new Date();
          const todayStr = `${now.getMonth() + 1}/${now.getDate()}`;

          const renderSimpleList = () => {
            const visible = allLogs.slice(0, showLimit);
            const remain = Math.max(0, allLogs.length - visible.length);

            const rowsHtml = visible.map(item => {
              const delta = Number(item.delta) || 0;
              const isPlus = delta >= 0;
              const reason = String(item.reason || '');
              let icon = isPlus ? '🎉' : '🛍️';
              if (/簽到|签到|Check-in/i.test(reason)) icon = '📅';
              else if (/任務|任务|Quest/i.test(reason)) icon = '🚀';
              else if (/家長|家长|Parent/i.test(reason)) icon = isPlus ? '🏅' : '⚠️';
              else if (/兌換|兑换|Redeemed/i.test(reason)) icon = '🎁';

              const d = new Date(item.ts || Date.now());
              const md = `${d.getMonth() + 1}/${d.getDate()}`;
              const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
              const timeLabel = (md === todayStr ? t('今天 ', '今天 ', 'Today ') : (md + ' ')) + hm;

              return '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:14px;background:' + (isPlus ? '#F0FDF4' : '#FEF2F2') + ';border:1.5px solid ' + (isPlus ? '#BBF7D0' : '#FECACA') + ';">' +
                '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                  '<span style="font-size:22px;flex-shrink:0;">' + icon + '</span>' +
                  '<div style="min-width:0;">' +
                    '<div style="font-size:13px;font-weight:900;color:#1E293B;line-height:1.35;word-break:break-word;">' + reason + '</div>' +
                    '<div style="font-size:11px;color:#64748B;margin-top:2px;">' + timeLabel + '</div>' +
                  '</div>' +
                '</div>' +
                '<span style="flex-shrink:0;display:inline-flex;align-items:center;gap:3px;font-size:16px;font-weight:900;color:' + (isPlus ? '#16A34A' : '#DC2626') + ';">' +
                  (isPlus ? '+' + delta : delta) + ' <span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span>' +
                '</span>' +
              '</div>';
            }).join('');

            const moreBtn = remain > 0
              ? '<button type="button" id="rh-btn-simple-more" style="width:100%;margin-top:8px;padding:9px;border-radius:12px;border:1.5px dashed #CBD5E1;background:#FFF;color:#475569;font-size:12px;font-weight:900;cursor:pointer;">⬇️ ' + t('看更早的紀錄（還有 ' + remain + ' 筆）', '看更早的纪录（还有 ' + remain + ' 笔）', 'Show More (' + remain + ' left)') + '</button>'
              : '';

            logsSlot.innerHTML = '<div style="display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div>' + moreBtn;
            const btn = logsSlot.querySelector('#rh-btn-simple-more');
            if (btn) {
              btn.onclick = () => { showLimit += 12; renderSimpleList(); };
            }
          };

          renderSimpleList();
        }
      }
    }
    if (activeTab === 'parent_award') {
      const awardSlot = overlay.querySelector('#rh-parent-award-slot');
      if (awardSlot) {
        const renderNow = () => {
          if (window.ParentBehaviorRewardPlugin && typeof window.ParentBehaviorRewardPlugin.renderAwardPanel === 'function') {
            window.ParentBehaviorRewardPlugin.renderAwardPanel(awardSlot);
          }
        };
        if (window.ParentBehaviorRewardPlugin) {
          renderNow();
        } else {
          awardSlot.innerHTML = '<div style="text-align:center;padding:20px;color:#64748B;font-size:13px;">⏳ 正在載入家長頒獎台...</div>';
          const sc = document.createElement('script');
          sc.src = './plugins/parent_behavior_reward.js?v=' + Date.now();
          sc.onload = renderNow;
          document.head.appendChild(sc);
        }
      }
    }
    overlay.querySelector('#rhCloseModal')?.addEventListener('click', closeHubModal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeHubModal(); });

    overlay.querySelectorAll('[data-rh-tab]').forEach(btn => {
      btn.addEventListener('click', () => renderHubModal(btn.dataset.rhTab));
    });

    overlay.querySelectorAll('[data-multi-box]').forEach(box => {
      const gid = box.dataset.multiBox;
      const unitCost = Number(box.dataset.unitCost) || 1;
      const maxQty = Number(box.dataset.maxQty) || 1;
      const qtyLabel = box.querySelector('[data-qty-label]');
      const redeemBtn = overlay.querySelector('[data-redeem-id="' + gid + '"]');
      const costSpan = redeemBtn ? redeemBtn.querySelector('[data-btn-cost]') : null;

      const updateQty = (nextQty) => {
        const clamped = Math.max(1, Math.min(maxQty, nextQty));
        box.dataset.curQty = String(clamped);
        if (qtyLabel) qtyLabel.textContent = clamped + ' ' + t('份', '份', 'x');
        if (redeemBtn) redeemBtn.dataset.redeemQty = String(clamped);
        if (costSpan) costSpan.textContent = String(clamped * unitCost);
      };

      box.querySelectorAll('[data-qty-act]').forEach(actBtn => {
        actBtn.addEventListener('click', () => {
          const cur = Number(box.dataset.curQty) || 1;
          const act = actBtn.dataset.qtyAct;
          if (act === 'dec') updateQty(cur - 1);
          else if (act === 'inc') updateQty(cur + 1);
          else if (act === 'max') updateQty(maxQty);
        });
      });
    });

    overlay.querySelectorAll('[data-redeem-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const gid = btn.dataset.redeemId;
        const gift = registeredGifts.get(gid);
        if (!gift) return;
        const unitCost = Math.max(1, Number(typeof gift.getCost === 'function' ? gift.getCost() : 5) || 5);
        const qty = gift.allowMulti ? Math.max(1, parseInt(btn.dataset.redeemQty || '1', 10) || 1) : 1;
        const totalCoins = qty * unitCost;
        const gTitle = (gift.titles && (gift.titles[lang] || gift.titles.hk || gift.titles.en)) || gift.id;
        const logLabel = qty > 1
          ? t(`兌換禮物：${gTitle} ×${qty}`, `兑换礼物：${gTitle} ×${qty}`, `Redeemed: ${gTitle} x${qty}`)
          : t(`兌換禮物：${gTitle}`, `兑换礼物：${gTitle}`, `Redeemed: ${gTitle}`);

        if (!spendCoins(totalCoins, logLabel)) {
          if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
            CustomUI.showToast(t('💰 金幣不足，快去完成故事任務賺取金幣吧！', '<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> 金币不足，快去完成故事任务赚取金币吧！', '<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> Not enough coins!'));
          }
          return;
        }
        closeHubModal();
        if (typeof gift.onRedeem === 'function') gift.onRedeem({ qty, totalCoins, unitCost });
      });
    });

    if (activeTab === 'quests') {
      const slot = overlay.querySelector('#reward-hub-quests-slot');
      if (slot) {
        const checkinOn = Boolean(window.DailyCheckinSubPlugin && window.DailyCheckinSubPlugin.isActive && window.DailyCheckinSubPlugin.isActive());
        const dailyOn = Boolean(window.DailyRewardSubPlugin && typeof window.DailyRewardSubPlugin.renderQuestSection === 'function' && (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('daily_reward')));
        slot.innerHTML = '<div id="rh-checkin-slot"></div><div id="rh-daily-quest-slot"></div>';
        if (checkinOn) {
          window.DailyCheckinSubPlugin.renderCheckinSection(slot.querySelector('#rh-checkin-slot'));
        }
        if (dailyOn) {
          window.DailyRewardSubPlugin.renderQuestSection(slot.querySelector('#rh-daily-quest-slot'));
        }
        if (!checkinOn && !dailyOn) {
          slot.innerHTML = '<div style="text-align:center;padding:20px;color:#64748B;font-size:13px;">' + t('請在高級設定中啟用「📅 每日簽到領金幣」或「🎁 每日通關賺金幣任務」子插件', '请在高级设定中启用「📅 每日签到领金币」或「🎁 每日通关赚金币任务」子插件', 'Enable Daily Check-in or Daily Quest sub-plugin in Settings') + '</div>';
        }
      }
    }
  }

  function renderFloatingPill() {
    ensureSpinningCoinStyles();
    let wrap = document.getElementById('reward-hub-pill');
    if (!isMounted) {
      if (wrap) wrap.remove();
      return;
    }
    const coins = getCoins();
    const dailyActive = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('daily_reward'));
    const checkinCanClaim = Boolean(window.DailyCheckinSubPlugin && window.DailyCheckinSubPlugin.isActive && window.DailyCheckinSubPlugin.isActive() && !window.DailyCheckinSubPlugin.isClaimedToday());
    const dailySummary = checkinCanClaim
      ? t('可領每日金幣!', '可领每日金币!', 'Claim Daily!')
      : ((dailyActive && window.DailyRewardSubPlugin && typeof window.DailyRewardSubPlugin.getBadgeText === 'function')
        ? window.DailyRewardSubPlugin.getBadgeText()
        : '');

    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'reward-hub-pill';
      document.body.appendChild(wrap);
    }

    const bgStyle = 'background:linear-gradient(135deg,#FFFBEB,#FEF3C7);color:#92400E;border:2px solid #F59E0B;pointer-events:auto;touch-action:none;user-select:none;cursor:grab;';

    if (pillCollapsed) {
      wrap.style.cssText = 'position:fixed;right:0;bottom:76px;z-index:10050;display:inline-flex;align-items:center;border-radius:999px 0 0 999px;border-right:none !important;box-shadow:-3px 4px 14px rgba(0,0,0,0.2);overflow:hidden;transition:all .2s ease;' + bgStyle;
      wrap.innerHTML = `
        <button type="button" id="rh-pill-expand" title="${t('展開獎賞中心', '展开奖赏中心', 'Expand Reward Hub')}" style="border:none;background:transparent;color:inherit;padding:9px 11px 9px 13px;font-size:13px;font-weight:900;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
          <span style="font-size:14px;opacity:0.85;">‹</span>
          <span><span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span></span>
          <span>${coins}</span>
        </button>
      `;
      wrap.onclick = (e) => {
        e.stopPropagation();
        if (justDraggedPill) return;
        setPillCollapsed(false);
      };
    } else {
      wrap.style.cssText = 'position:fixed;right:12px;bottom:76px;z-index:10050;display:inline-flex;align-items:center;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,0.2);overflow:hidden;transition:all .2s ease;' + bgStyle;
      const label = dailySummary
        ? `<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> ${coins} · ${dailySummary}`
        : `<span class="rh-coin-spin" aria-hidden="true"><span class="rh-coin-face"></span></span> ${t('獎賞中心', '奖赏中心', 'Rewards')} · ${coins} ${t('金幣', '金币', 'Coins')}`;
      wrap.innerHTML = `
        <button type="button" id="rh-pill-main" style="border:none;background:transparent;color:inherit;padding:9px 11px 9px 14px;font-size:13px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
          ${label}
        </button>
        <button type="button" id="rh-pill-collapse" title="${t('收合至側邊', '收合至侧边', 'Hide to side')}" style="border:none;border-left:1px solid rgba(217,119,6,0.25);background:rgba(0,0,0,0.06);color:inherit;padding:9px 11px 9px 9px;font-size:14px;font-weight:900;cursor:pointer;line-height:1;">
          ›
        </button>
      `;
      wrap.onclick = (e) => {
        e.stopPropagation();
        if (justDraggedPill) return;
        if (e.target && e.target.closest && e.target.closest('#rh-pill-collapse')) {
          setPillCollapsed(true);
        } else {
          renderHubModal(checkinCanClaim ? 'quests' : undefined);
        }
      };
    }
    bindPillDrag(wrap);
    applyPillPosition(wrap);
  }

  window.RewardHub = {
    isActive: () => isMounted,
    getCoins,
    playCoinSound,
    addCoins,
    spendCoins,
    registerGift,
    unregisterGift,
    openModal: renderHubModal,
    refreshPill: renderFloatingPill
  };

  function mount() {
    if (isMounted) return;
    ensureSpinningCoinStyles();
    isMounted = true;
    window.addEventListener('reading:member-changed', renderFloatingPill);
    renderFloatingPill();
    applyHierarchyStyling();
    window.dispatchEvent(new CustomEvent('reading:reward-hub-ready'));
  }

  function unmount() {
    isMounted = false;
    window.removeEventListener('reading:member-changed', renderFloatingPill);
    closeHubModal();
    document.getElementById('reward-hub-pill')?.remove();
    applyHierarchyStyling();
    window.dispatchEvent(new CustomEvent('reading:reward-hub-unmounted'));
  }

  return {
    mount,
    unmount,
    onSettingsRender: applyHierarchyStyling,
    onLangChange: () => {
      renderFloatingPill();
      applyHierarchyStyling();
      if (modalOpen) renderHubModal();
    }
  };
})());
