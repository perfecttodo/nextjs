PluginManager.define('gift_physical_rewards', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const PLUGIN_ID = 'gift_physical_rewards';
  const ITEMS_KEY = 'reading_physical_gifts_v1';
  const VOUCHERS_KEY = 'reading_physical_vouchers_v1';
  let isMounted = false;

  const DEFAULT_GIFTS = [
    { id: 'mcd_meal', icon: '🍔', hk: '麥當勞漢堡餐', cn: '麦当劳汉堡餐', en: 'McDonald\'s Burger Meal', ja: 'マクドナルド・バーガーセット', cost: 50 },
    { id: 'motion_sticker', icon: '✨', hk: '動感貼紙', cn: '动感贴纸', en: 'Animated Stickers', ja: 'キラキラシール', cost: 40 },
    { id: 'pineapple_bun', icon: '🥐', hk: '菠蘿包', cn: '菠萝包', en: 'Pineapple Bun', ja: 'パイナップルパン', cost: 20 }
  ];

  const getLang = () => {
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') ? (VOICE_PREFS.at(voiceIdx)?.id || 'hk') : 'hk';
    const sId = (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') ? (SCRIPT_PREFS.at(scriptIdx)?.id || 'hk') : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };

  const t = (hk, cn, en, ja) => {
    const l = getLang();
    if (l === 'ja') return ja || en || hk;
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function getGiftTitle(item) {
    const l = getLang();
    if (l === 'ja') return item.ja || item.hk || item.en || '';
    if (l === 'en') return item.en || item.hk || '';
    if (l === 'cn') return item.cn || item.hk || '';
    return item.hk || item.cn || item.en || '';
  }

  function getCatalog() {
    try {
      const raw = JSON.parse(localStorage.getItem(ITEMS_KEY) || 'null');
      if (Array.isArray(raw)) return raw;
    } catch {}
    return DEFAULT_GIFTS.map(x => ({ ...x }));
  }

  function saveCatalog(list) {
    try { localStorage.setItem(ITEMS_KEY, JSON.stringify(list)); } catch {}
    syncGiftsToHub();
  }

  function getVouchers() {
    try {
      const raw = JSON.parse(localStorage.getItem(VOUCHERS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  }

  function saveVouchers(list) {
    try { localStorage.setItem(VOUCHERS_KEY, JSON.stringify(list)); } catch {}
  }

  // 家長密碼驗證（防記憶遮罩）
  function verifyParentPin(reasonText) {
    const savedPin = (localStorage.getItem('reading_parent_pin_v1') || '').trim();
    const hasPin = /^\d{4,6}$/.test(savedPin);

    return new Promise((resolve) => {
      document.getElementById('modal-gpr-pin')?.remove();
      const a = Math.floor(Math.random() * 8) + 12;
      const b = Math.floor(Math.random() * 4) + 6;
      const mathAns = String(a * b);

      const overlay = document.createElement('div');
      overlay.id = 'modal-gpr-pin';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:100999;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

      overlay.innerHTML = `
        <div style="background:#FFFDF7;border:2.5px solid #F59E0B;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;box-shadow:0 22px 45px rgba(0,0,0,0.35);text-align:center;">
          <div style="font-size:34px;margin-bottom:4px;">🔐🛍️</div>
          <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#78350F;">${t('輔導員／家長安全驗證', '辅导员／家长安全验证', 'Tutor / Parent Verification', '保護者セキュリティ確認')}</h3>
          <p style="margin:0 0 12px;font-size:13px;color:#92400E;line-height:1.45;">${reasonText}</p>
          <div style="background:#FEF3C7;border:1.5px solid #FDE68A;border-radius:12px;padding:9px;margin-bottom:10px;font-size:15px;font-weight:900;color:#78350F;">
            ${hasPin ? t('🔑 請輸入 4～6 位家長密碼', '🔑 请输入 4～6 位家长密码', '🔑 Enter 4–6 digit PIN', '🔑 4〜6桁の保護者PINを入力') : `🧮 ${t('請計算驗證題', '请计算验证题', 'Solve', '計算確認')}: ${a} × ${b} = ?`}
          </div>
          <input id="gpr-pin-inp" type="tel" inputmode="numeric" maxlength="6" autocomplete="off" data-lpignore="true" placeholder="${hasPin ? t('輸入家長密碼', '输入家长密码', 'Enter PIN', 'PINを入力') : t('輸入答案', '输入答案', 'Answer', '答え')}"
            style="-webkit-text-security:disc;text-security:disc;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #F59E0B;background:#FFF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;">
          <div id="gpr-pin-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="gpr-pin-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">${t('取消', '取消', 'Cancel', 'キャンセル')}</button>
            <button type="button" id="gpr-pin-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#D97706;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">${t('確認進入', '确认进入', 'Confirm', '確認')}</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);
      const inp = overlay.querySelector('#gpr-pin-inp');
      const err = overlay.querySelector('#gpr-pin-err');
      setTimeout(() => inp && inp.focus(), 40);

      const close = (ok) => { overlay.remove(); resolve(ok); };
      const submit = () => {
        const val = (inp.value || '').trim();
        const pass = hasPin ? (val === savedPin) : (val === mathAns);
        if (pass) {
          close(true);
        } else {
          err.textContent = hasPin ? t('❌ 家長密碼錯誤，無法操作', '❌ 家长密码错误，无法操作', '❌ Incorrect PIN', '❌ PINが違います') : t('❌ 答案不正確，請重試', '❌ 答案不正确，请重试', '❌ Wrong answer', '❌ 答えが違います');
          inp.value = '';
          inp.focus();
        }
      };

      overlay.querySelector('#gpr-pin-ok').onclick = submit;
      overlay.querySelector('#gpr-pin-cancel').onclick = () => close(false);
      inp.onkeydown = (e) => { if (e.key === 'Enter') submit(); else if (e.key === 'Escape') close(false); };
    });
  }

  // 小朋友成功兌換後彈出實物禮物兌換憑證卡
  function showVoucherCelebration(voucher) {
    document.getElementById('modal-gpr-voucher')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modal-gpr-voucher';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100995;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

    const dt = new Date(voucher.ts).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    overlay.innerHTML = `
      <div style="background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border:3px dashed #F59E0B;border-radius:24px;max-width:350px;width:100%;padding:22px 18px;box-shadow:0 24px 55px rgba(217,119,6,0.35);text-align:center;">
        <div style="font-size:48px;margin-bottom:4px;">${voucher.icon || '🎁'}🎉</div>
        <div style="display:inline-block;padding:3px 12px;border-radius:99px;background:#D97706;color:#FFF;font-size:11px;font-weight:900;margin-bottom:6px;">
          🎟️ ${t('實物禮物兌換憑證', '实物礼物兑换凭证', 'Physical Gift Voucher', 'リアルごほうび引換券')}
        </div>
        <h3 style="margin:0 0 6px;font-size:20px;font-weight:900;color:#78350F;">${voucher.title} ×${voucher.qty}</h3>
        <div style="background:#FFF;border-radius:14px;padding:10px 12px;border:1.5px solid #FDE68A;margin:10px 0 14px;font-size:13px;color:#92400E;line-height:1.6;">
          <div>👧 ${t('兌換人', '兑换人', 'Kid', 'お名前')}：<strong>${voucher.memberAvatar || '🧒'} ${voucher.memberName}</strong></div>
          <div>🪙 ${t('消耗金幣', '消耗金币', 'Coins Spent', '使用コイン')}：<strong>${voucher.totalCoins} ${t('枚', '枚', 'Coins', '枚')}</strong></div>
          <div>🕒 ${t('兌換時間', '兑换时间', 'Time', '日時')}：<strong>${dt}</strong></div>
        </div>
        <p style="margin:0 0 14px;font-size:12px;font-weight:800;color:#B45309;">
          📣 ${t('快拿著這個畫面找爸爸、媽媽或輔導員兌現禮物吧！', '快拿着这个画面找爸爸、妈妈或辅导员兑现礼物吧！', 'Show this voucher to your parents or tutor to claim your gift!', 'パパ・ママにこの画面を見せてプレゼントをもらおう！')}
        </p>
        <button type="button" id="gpr-v-close" style="width:100%;padding:10px;border-radius:12px;border:none;background:#D97706;color:#FFF;font-size:14px;font-weight:900;cursor:pointer;">
          ✨ ${t('太棒了！收好憑證', '太棒了！收好凭证', 'Awesome! Keep Voucher', 'やったー！閉じる')}
        </button>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#gpr-v-close').onclick = () => overlay.remove();
  }

  function syncGiftsToHub() {
    if (!window.RewardHub || typeof window.RewardHub.registerGift !== 'function') return;
    // 先清理舊的物理禮物註冊項
    if (typeof window.RewardHub.unregisterGift === 'function') {
      DEFAULT_GIFTS.forEach(d => window.RewardHub.unregisterGift('phys_' + d.id));
      for (let i = 0; i < 60; i++) {
        // 清理可能存在的自訂 ID
      }
      if (Array.isArray(window.__registeredPhysGiftIds)) {
        window.__registeredPhysGiftIds.forEach(rid => window.RewardHub.unregisterGift(rid));
      }
    }
    window.__registeredPhysGiftIds = [];

    if (!isMounted) return;
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && (!PluginManager.isEnabled(PARENT_ID) || !PluginManager.isEnabled(PLUGIN_ID))) {
      return;
    }

    const catalog = getCatalog();
    catalog.forEach((item, idx) => {
      const regId = 'phys_' + item.id;
      window.__registeredPhysGiftIds.push(regId);
      window.RewardHub.registerGift({
        id: regId,
        order: 20 + idx,
        icon: item.icon || '🎁',
        allowMulti: true,
        titles: {
          hk: item.hk || item.cn || item.en || '實物禮物',
          cn: item.cn || item.hk || item.en || '实物礼物',
          en: item.en || item.hk || 'Physical Gift',
          ja: item.ja || item.hk || 'リアルギフト'
        },
        descs: {
          hk: '🛍️ 實物獎勵｜兌換後憑證找輔導員／家長兌現',
          cn: '🛍️ 实物奖励｜兑换后凭证找辅导员／家长兑现',
          en: '🛍️ Physical Reward | Redeem with parent/tutor',
          ja: '🛍️ リアルごほうび｜交換後に保護者へ見せてね'
        },
        getCost: () => Math.max(1, Number(item.cost) || 10),
        onRedeem: ({ qty, totalCoins }) => {
          const active = (typeof FamilyManager !== 'undefined' && typeof FamilyManager.getActiveMember === 'function')
            ? FamilyManager.getActiveMember()
            : { id: 'default', name: t('小朋友', '小朋友', 'Kid', 'お子さま'), avatar: '🧒' };
          const voucher = {
            id: 'v_' + Date.now(),
            giftId: item.id,
            icon: item.icon || '🎁',
            title: getGiftTitle(item),
            qty: qty || 1,
            totalCoins: totalCoins || item.cost,
            memberId: active.id,
            memberName: active.name,
            memberAvatar: active.avatar || '🧒',
            ts: Date.now(),
            fulfilled: false
          };
          const list = getVouchers();
          list.unshift(voucher);
          saveVouchers(list);
          showVoucherCelebration(voucher);
        }
      });
    });

    if (typeof window.RewardHub.refresh === 'function') {
      window.RewardHub.refresh();
    }
  }

  // 打開輔導員／家長實物禮物管理與兌換券核銷視窗（需家長密碼驗證）
  async function openManagerModal() {
    const ok = await verifyParentPin(t('管理實物禮物定價及核銷小朋友兌換憑證', '管理实物礼物定价及核销小朋友兑换凭证', 'Manage physical gifts & fulfill vouchers', 'ギフト設定と引換券の確認'));
    if (!ok) return;

    document.getElementById('modal-gpr-manager')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modal-gpr-manager';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100992;background:rgba(15,23,42,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;';

    const renderManagerBody = () => {
      const catalog = getCatalog();
      const vouchers = getVouchers();
      const pendingVouchers = vouchers.filter(v => !v.fulfilled);

      const giftsRows = catalog.map((it, idx) => `
        <div style="display:flex;align-items:center;gap:6px;padding:7px 9px;border-radius:11px;background:#FFFBEB;border:1.5px solid #FDE68A;">
          <input type="text" data-gpr-icon="${idx}" value="${it.icon || '🎁'}" maxlength="4" style="width:36px;text-align:center;padding:5px;border-radius:7px;border:1px solid #CBD5E1;font-size:16px;">
          <input type="text" data-gpr-name="${idx}" value="${getGiftTitle(it).replace(/"/g, '&quot;')}" style="flex:1;min-width:95px;padding:6px 8px;border-radius:7px;border:1px solid #CBD5E1;font-size:13px;font-weight:800;">
          <input type="number" data-gpr-cost="${idx}" min="1" max="9999" value="${it.cost}" style="width:62px;text-align:center;padding:6px 4px;border-radius:7px;border:1.5px solid #F59E0B;font-size:13px;font-weight:900;color:#B45309;">
          <span style="font-size:12px;">🪙</span>
          <button type="button" data-gpr-del="${idx}" style="border:none;background:#FEE2E2;color:#DC2626;border-radius:7px;padding:6px 8px;font-size:12px;font-weight:900;cursor:pointer;">✕</button>
        </div>
      `).join('');

      const voucherRows = pendingVouchers.length === 0
        ? `<div style="text-align:center;padding:12px;font-size:12px;color:#64748B;">${t('暫無待核銷的實物兌換憑證', '暂无待核销的实物兑换凭证', 'No pending gift vouchers', '未交換の引換券はありません')}</div>`
        : pendingVouchers.map(v => {
            const dt = new Date(v.ts).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
            return `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:11px;background:#F0FDF4;border:1.5px solid #86EFAC;">
                <div style="min-width:0;">
                  <div style="font-size:13px;font-weight:900;color:#14532D;">${v.icon || '🎁'} ${v.title} ×${v.qty}</div>
                  <div style="font-size:11px;color:#166534;">${v.memberAvatar || '🧒'} ${v.memberName} · ${v.totalCoins}🪙 · ${dt}</div>
                </div>
                <button type="button" data-gpr-fulfill="${v.id}" style="flex-shrink:0;padding:6px 10px;border-radius:9px;border:none;background:#16A34A;color:#FFF;font-size:11px;font-weight:900;cursor:pointer;">✅ ${t('標記已兌現', '标记已兑现', 'Fulfill', '交換完了')}</button>
              </div>
            `;
          }).join('');

      overlay.innerHTML = `
        <div style="background:#FFF;border-radius:22px;max-width:440px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.3);">
          <div style="padding:14px 18px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);border-bottom:1px solid #F59E0B;display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:16px;color:#78350F;">🛍️ ${t('輔導員實物禮物管理台', '辅导员实物礼物管理台', 'Physical Gift Manager', 'リアルごほうび管理')}</strong>
            <button type="button" id="gpr-mgr-close" style="border:none;background:#F59E0B;color:#FFF;border-radius:9px;padding:5px 10px;font-weight:900;cursor:pointer;">✕</button>
          </div>

          <div style="padding:14px 16px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:14px;">
            <div>
              <div style="font-size:13px;font-weight:900;color:#15803D;margin-bottom:6px;">🎟️ ${t('待兌現憑證核銷（' + pendingVouchers.length + '）', '待兑现凭证核销（' + pendingVouchers.length + '）', 'Pending Vouchers (' + pendingVouchers.length + ')', '未交換の引換券（' + pendingVouchers.length + '）')}</div>
              <div style="display:flex;flex-direction:column;gap:6px;">${voucherRows}</div>
            </div>

            <div style="border-top:1px dashed #E2E8F0;padding-top:12px;">
              <div style="font-size:13px;font-weight:900;color:#92400E;margin-bottom:6px;">🎁 ${t('禮物商店上架清單與金幣定價', '礼物商店上架清单与金币定价', 'Gift Catalog & Coin Prices', 'ギフト一覧と必要コイン')}</div>
              <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:10px;">${giftsRows}</div>

              <div style="background:#F8FAFC;border:1.5px dashed #CBD5E1;border-radius:12px;padding:9px;display:flex;flex-direction:column;gap:7px;">
                <div style="font-size:12px;font-weight:800;color:#334155;">➕ ${t('新增實物禮物項目', '新增实物礼物项目', 'Add New Physical Gift', '新しいギフトを追加')}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <input type="text" id="gpr-add-icon" value="🎁" maxlength="4" style="width:40px;text-align:center;padding:6px;border-radius:8px;border:1px solid #CBD5E1;font-size:16px;">
                  <input type="text" id="gpr-add-name" placeholder="${t('禮物名稱（如：冰淇淋、看動畫30分鐘）', '礼物名称（如：冰淇淋、看动画30分钟）', 'Gift name', 'ギフト名')}" style="flex:1;min-width:140px;padding:6px 9px;border-radius:8px;border:1px solid #CBD5E1;font-size:13px;">
                  <input type="number" id="gpr-add-cost" value="30" min="1" max="9999" style="width:62px;text-align:center;padding:6px 4px;border-radius:8px;border:1.5px solid #F59E0B;font-size:13px;font-weight:900;">
                  <button type="button" id="gpr-add-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#16A34A;color:#FFF;font-size:12px;font-weight:900;cursor:pointer;">➕ ${t('新增', '新增', 'Add', '追加')}</button>
                </div>
              </div>

              <button type="button" id="gpr-save-all" style="width:100%;margin-top:10px;padding:10px;border-radius:11px;border:none;background:#2563EB;color:#FFF;font-size:14px;font-weight:900;cursor:pointer;">
                💾 ${t('儲存全部禮物設定並同步商店', '保存全部礼物设定并同步商店', 'Save All & Update Shop', '変更を保存してショップに反映')}
              </button>
            </div>
          </div>
        </div>
      `;

      overlay.querySelector('#gpr-mgr-close').onclick = () => overlay.remove();
      overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

      overlay.querySelectorAll('[data-gpr-fulfill]').forEach(btn => {
        btn.onclick = () => {
          const vid = btn.dataset.gprFulfill;
          const vList = getVouchers();
          const targetV = vList.find(x => x.id === vid);
          if (targetV) {
            targetV.fulfilled = true;
            targetV.fulfilledAt = Date.now();
            saveVouchers(vList);
            if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
              CustomUI.showToast(t('✅ 已標記該實物禮物為已兌現！', '✅ 已标记该实物礼物为已兑现！', '✅ Marked as fulfilled!', '✅ 交換済みにしました！'));
            }
            renderManagerBody();
          }
        };
      });

      overlay.querySelectorAll('[data-gpr-del]').forEach(btn => {
        btn.onclick = () => {
          const idx = Number(btn.dataset.gprDel);
          const list = getCatalog();
          list.splice(idx, 1);
          saveCatalog(list);
          renderManagerBody();
        };
      });

      overlay.querySelector('#gpr-add-btn').onclick = () => {
        const ic = (overlay.querySelector('#gpr-add-icon')?.value || '🎁').trim() || '🎁';
        const nm = (overlay.querySelector('#gpr-add-name')?.value || '').trim();
        const cs = Math.max(1, parseInt(overlay.querySelector('#gpr-add-cost')?.value || '30', 10) || 30);
        if (!nm) { overlay.querySelector('#gpr-add-name')?.focus(); return; }
        const list = getCatalog();
        list.push({ id: 'custom_' + Date.now(), icon: ic, hk: nm, cn: nm, en: nm, ja: nm, cost: cs });
        saveCatalog(list);
        renderManagerBody();
      };

      overlay.querySelector('#gpr-save-all').onclick = () => {
        const cur = getCatalog();
        const next = cur.map((it, idx) => {
          const ic = (overlay.querySelector(`[data-gpr-icon="${idx}"]`)?.value || it.icon).trim() || '🎁';
          const nm = (overlay.querySelector(`[data-gpr-name="${idx}"]`)?.value || getGiftTitle(it)).trim();
          const cs = Math.max(1, parseInt(overlay.querySelector(`[data-gpr-cost="${idx}"]`)?.value || String(it.cost), 10) || it.cost);
          return { ...it, icon: ic, hk: nm, cn: nm, en: nm, ja: nm, cost: cs };
        });
        saveCatalog(next);
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 已更新實物禮物清單與金幣定價！', '✅ 已更新实物礼物清单与金币定价！', '✅ Physical gifts updated!', '✅ リアルギフトを更新しました！'));
        }
        overlay.remove();
      };
    };

    renderManagerBody();
    document.body.appendChild(overlay);
  }

  window.PhysicalGiftPlugin = {
    getCatalog,
    saveCatalog,
    getVouchers,
    openManagerModal,
    syncGiftsToHub
  };

  function mount() {
    if (isMounted) return;
    isMounted = true;
    syncGiftsToHub();
  }

  function unmount() {
    isMounted = false;
    syncGiftsToHub();
  }

  window.addEventListener('reading:reward-hub-ready', () => {
    if (typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled(PLUGIN_ID)) {
      mount();
    }
  });
  window.addEventListener('reading:reward-hub-unmounted', unmount);

  return {
    mount,
    unmount
  };
})());
