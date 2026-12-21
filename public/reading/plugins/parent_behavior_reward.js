PluginManager.define('parent_behavior_reward', (() => {
  'use strict';

  const PARENT_ID = 'reward_hub';
  const PLUGIN_ID = 'parent_behavior_reward';
  const ITEMS_KEY = 'reading_parent_reward_items_v1';
  let isMounted = false;

  const DEFAULT_ITEMS = [
    { id: 'self_study', icon: '📚', hk: '自主學習 / 主動閱讀', cn: '自主学习 / 主动阅读', en: 'Self-Directed Study', ja: '自主学習・読書', coins: 3 },
    { id: 'study_progress', icon: '📈', hk: '學習進步 / 作業認真', cn: '学习进步 / 作业认真', en: 'Academic Progress', ja: '学習の進歩', coins: 3 },
    { id: 'exercise', icon: '🏃', hk: '積極鍛煉身體', cn: '积极锻炼身体', en: 'Active Exercise', ja: '運動・体操', coins: 2 },
    { id: 'good_eating', icon: '🥦', hk: '吃飯不挑食', cn: '吃饭不挑食', en: 'Healthy Eating', ja: '好き嫌いせず完食', coins: 2 },
    { id: 'good_behavior', icon: '🌈', hk: '表現良好 / 乖巧懂事', cn: '表现良好 / 乖巧懂事', en: 'Great Behavior', ja: '良い行い', coins: 2 },
    { id: 'rule_late', icon: '⏰', hk: '拖拉磨蹭 / 晚睡提醒', cn: '拖拉磨蹭 / 晚睡提醒', en: 'Bedtime Delay', ja: '夜更かし・時間オーバー', coins: -1 },
    { id: 'rule_temper', icon: '😤', hk: '亂發脾氣 / 不守規則', cn: '乱发脾气 / 不守规则', en: 'Breaking Rules', ja: 'ルール違反・かんしゃく', coins: -2 }
  ];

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

  function getItemTitle(item) {
    const l = getLang();
    if (l === 'ja') return item.ja || item.hk || item.en || '';
    if (l === 'en') return item.en || item.hk || '';
    if (l === 'cn') return item.cn || item.hk || '';
    return item.hk || item.cn || item.en || '';
  }

  function getItems() {
    try {
      const raw = JSON.parse(localStorage.getItem(ITEMS_KEY) || 'null');
      if (Array.isArray(raw) && raw.length > 0) return raw;
    } catch {}
    return DEFAULT_ITEMS.map(x => ({ ...x }));
  }

  function saveItems(list) {
    try { localStorage.setItem(ITEMS_KEY, JSON.stringify(list)); } catch {}
  }

  function getMembersList() {
    if (typeof FamilyManager !== 'undefined' && typeof FamilyManager.getMembers === 'function') {
      const list = FamilyManager.getMembers();
      if (Array.isArray(list) && list.length > 0) {
        const kidsOnly = list.filter(m => !m.canTutor);
        if (kidsOnly.length > 0) return kidsOnly;
      }
    }
    const active = (typeof FamilyManager !== 'undefined' && typeof FamilyManager.getActiveMember === 'function')
      ? FamilyManager.getActiveMember()
      : null;
    if (active && !active.canTutor) return [active];
    return [{ id: 'default', name: t('小朋友', '小朋友', 'Kid', 'お子さま'), avatar: '🧒' }];
  }

  // 強制家長密碼驗證（每次發獎前必須輸入正確密碼，不跳過）
  function verifyParentPassword(reasonText) {
    const savedPin = (localStorage.getItem('reading_parent_pin_v1') || '').trim();
    const hasPin = /^\d{4,6}$/.test(savedPin);

    return new Promise((resolve) => {
      document.getElementById('modal-pbr-pin-verify')?.remove();
      const a = Math.floor(Math.random() * 8) + 12;
      const b = Math.floor(Math.random() * 4) + 6;
      const mathAns = String(a * b);

      const overlay = document.createElement('div');
      overlay.id = 'modal-pbr-pin-verify';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:100500;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

      overlay.innerHTML = `
        <div style="background:#FFFDF7;border:2.5px solid #F59E0B;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;box-shadow:0 22px 45px rgba(0,0,0,0.35);text-align:center;">
          <div style="font-size:34px;margin-bottom:4px;">🔐</div>
          <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#78350F;">${t('家長密碼確認頒獎', '家长密码确认颁奖', 'Parent PIN Required', '保護者パスワード確認')}</h3>
          <p style="margin:0 0 12px;font-size:13px;color:#92400E;line-height:1.45;">
            ${reasonText}
          </p>
          <div style="background:#FEF3C7;border:1.5px solid #FDE68A;border-radius:12px;padding:9px;margin-bottom:10px;font-size:15px;font-weight:900;color:#78350F;">
            ${hasPin ? t('🔑 請輸入 4～6 位家長密碼', '🔑 请输入 4～6 位家长密码', '🔑 Enter 4–6 digit PIN', '🔑 4〜6桁のパスワードを入力') : `🧮 ${t('請計算驗證題', '请计算验证题', 'Solve', '確認問題')}: ${a} × ${b} = ?`}
          </div>
          <input id="pbr-pin-inp" type="tel" inputmode="numeric" maxlength="6" placeholder="${hasPin ? t('輸入家長密碼', '输入家长密码', 'Enter PIN', 'パスワード') : t('輸入答案', '输入答案', 'Answer', '答え')}"
            style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #F59E0B;background:#FFF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
          <div id="pbr-pin-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="pbr-pin-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">${t('取消', '取消', 'Cancel', 'キャンセル')}</button>
            <button type="button" id="pbr-pin-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#D97706;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">${t('確認發放', '确认发放', 'Confirm Award', '決定')}</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);
      const inp = overlay.querySelector('#pbr-pin-inp');
      const err = overlay.querySelector('#pbr-pin-err');
      setTimeout(() => inp && inp.focus(), 40);

      const close = (ok) => { overlay.remove(); resolve(ok); };
      const submit = () => {
        const val = (inp.value || '').trim();
        const pass = hasPin ? (val === savedPin) : (val === mathAns);
        if (pass) {
          close(true);
        } else {
          err.textContent = hasPin ? t('❌ 家長密碼錯誤，請重新輸入', '❌ 家长密码错误，请重新输入', '❌ Incorrect PIN', '❌ パスワードが違います') : t('❌ 答案不正確，請重試', '❌ 答案不正确，请重试', '❌ Wrong answer', '❌ 答えが違います');
          inp.value = '';
          inp.focus();
        }
      };

      overlay.querySelector('#pbr-pin-ok').onclick = submit;
      overlay.querySelector('#pbr-pin-cancel').onclick = () => close(false);
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') submit();
        else if (e.key === 'Escape') close(false);
      };
    });
  }

  function applyDeltaToMember(uid, deltaCoins, logReason) {
    if (deltaCoins > 0) {
      if (window.RewardHub && typeof window.RewardHub.addCoins === 'function') {
        window.RewardHub.addCoins(deltaCoins, logReason, uid);
      }
      return;
    }
    // 負數扣幣：優先使用 RewardHub.spendCoins，若餘額不足以全額扣除則扣至 0 並寫入明細
    const absAmt = Math.abs(deltaCoins);
    if (window.RewardHub && typeof window.RewardHub.spendCoins === 'function') {
      const ok = window.RewardHub.spendCoins(absAmt, logReason, uid);
      if (!ok) {
        // 餘額不足時直接操作帳本扣至 0，確保負數懲戒依然生效並留存紀錄
        try {
          const raw = JSON.parse(localStorage.getItem('reading_reward_hub_v1') || '{}');
          const b = raw[uid] || { coins: 0, logs: [] };
          const actualDeduct = Math.min(b.coins || 0, absAmt);
          b.coins = Math.max(0, (b.coins || 0) - absAmt);
          b.logs = Array.isArray(b.logs) ? b.logs : [];
          b.logs.unshift({ ts: Date.now(), delta: -actualDeduct, reason: logReason + (actualDeduct < absAmt ? ' (已扣至0)' : '') });
          raw[uid] = b;
          localStorage.setItem('reading_reward_hub_v1', JSON.stringify(raw));
          window.dispatchEvent(new CustomEvent('reading:coins-changed', { detail: { memberId: uid, delta: -actualDeduct, balance: b.coins, reason: logReason } }));
        } catch {}
      }
    }
  }

  async function grantBehaviorReward(targetUid, targetName, title, coins) {
    let nCoins = Math.round(Number(coins) || 0);
    if (nCoins === 0) nCoins = 1;
    const isDeduct = nCoins < 0;
    const signedStr = isDeduct ? String(nCoins) : ('+' + nCoins);

    const reasonSummary = isDeduct
      ? t(
          `扣除【${targetName}】「${title}」 <span style="color:#DC2626;font-weight:900;">${signedStr} 枚金幣</span>`,
          `扣除【${targetName}】「${title}」 <span style="color:#DC2626;font-weight:900;">${signedStr} 枚金币</span>`,
          `Deduct [${targetName}] "${title}" <span style="color:#DC2626;font-weight:900;">${signedStr} Coin(s)</span>`,
          `【${targetName}】から「${title}」で <span style="color:#DC2626;font-weight:900;">${signedStr} コイン</span> を減らす`
        )
      : t(
          `獎勵【${targetName}】「${title}」 <span style="color:#16A34A;font-weight:900;">${signedStr} 枚金幣</span>`,
          `奖励【${targetName}】「${title}」 <span style="color:#16A34A;font-weight:900;">${signedStr} 枚金币</span>`,
          `Award [${targetName}] "${title}" <span style="color:#16A34A;font-weight:900;">${signedStr} Coin(s)</span>`,
          `【${targetName}】に「${title}」で <span style="color:#16A34A;font-weight:900;">${signedStr} コイン</span> を贈る`
        );

    const verified = await verifyParentPassword(reasonSummary);
    if (!verified) return false;

    const logReason = isDeduct
      ? t(`家長扣幣：${title}`, `家长扣币：${title}`, `Parent Deduction: ${title}`, `減点：${title}`)
      : t(`家長頒獎：${title}`, `家长颁奖：${title}`, `Parent Award: ${title}`, `ごほうび：${title}`);
    const members = getMembersList();

    if (targetUid === '__ALL__') {
      for (const m of members) {
        applyDeltaToMember(m.id, nCoins, `${logReason} (${m.name})`);
      }
    } else {
      applyDeltaToMember(targetUid, nCoins, logReason);
    }

    if (isDeduct && typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(t(`⚠️ 已扣除【${targetName}】${Math.abs(nCoins)} 枚金幣（${title}）`, `⚠️ 已扣除【${targetName}】${Math.abs(nCoins)} 枚金币（${title}）`, `⚠️ Deducted ${Math.abs(nCoins)} coin(s) from ${targetName}`, `⚠️ 【${targetName}】から ${Math.abs(nCoins)} コイン減らしました`));
    }

    if (window.RewardHub && typeof window.RewardHub.refresh === 'function') {
      window.RewardHub.refresh();
    }
    return true;
  }

  // 渲染頒獎台面板內容（嵌入獎勵中心分頁或獨立彈窗）
  function renderAwardPanel(container) {
    if (!container) return;
    const members = getMembersList();
    const activeMember = (typeof FamilyManager !== 'undefined' && typeof FamilyManager.getActiveMember === 'function') ? FamilyManager.getActiveMember() : members[0];
    let selectedUid = activeMember ? activeMember.id : (members[0]?.id || 'default');
    let editMode = false;

    const render = () => {
      const items = getItems();
      const memberChips = members.map(m => {
        const active = m.id === selectedUid;
        return `<button type="button" data-pbr-uid="${m.id}" style="padding:6px 12px;border-radius:999px;border:2px solid ${active ? '#D97706' : '#E2E8F0'};background:${active ? '#FEF3C7' : '#FFF'};color:${active ? '#92400E' : '#475569'};font-size:13px;font-weight:900;cursor:pointer;display:flex;align-items:center;gap:4px;">${m.avatar || '🧒'} ${m.name}</button>`;
      }).join('');

      const allChip = members.length > 1
        ? `<button type="button" data-pbr-uid="__ALL__" style="padding:6px 12px;border-radius:999px;border:2px solid ${selectedUid === '__ALL__' ? '#D97706' : '#E2E8F0'};background:${selectedUid === '__ALL__' ? '#FEF3C7' : '#FFF'};color:${selectedUid === '__ALL__' ? '#92400E' : '#475569'};font-size:13px;font-weight:900;cursor:pointer;">👨‍👩‍👧‍👦 ${t('全部小朋友', '全部小朋友', 'All Kids', '全員')}</button>`
        : '';

      const cardsHtml = items.map((it, idx) => {
        const label = getItemTitle(it);
        if (editMode) {
          return `
            <div style="display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:12px;background:#FFF;border:1.5px solid #FDE68A;">
              <input type="text" data-edit-icon="${idx}" value="${it.icon}" style="width:34px;text-align:center;padding:4px;border-radius:6px;border:1px solid #CBD5E1;font-size:15px;">
              <input type="text" data-edit-name="${idx}" value="${label.replace(/"/g, '&quot;')}" style="flex:1;min-width:100px;padding:5px 8px;border-radius:6px;border:1px solid #CBD5E1;font-size:13px;font-weight:700;">
              <input type="number" data-edit-coins="${idx}" min="-50" max="100" value="${it.coins}" style="width:54px;text-align:center;padding:5px 4px;border-radius:6px;border:1px solid #F59E0B;font-size:13px;font-weight:900;">
              <span style="font-size:12px;font-weight:800;color:#B45309;">🪙</span>
              <button type="button" data-del-idx="${idx}" style="border:none;background:#FEE2E2;color:#DC2626;border-radius:6px;padding:5px 8px;font-size:12px;font-weight:800;cursor:pointer;">✕</button>
            </div>
          `;
        }
        const isNeg = Number(it.coins) < 0;
        const badgeText = isNeg ? `${it.coins} 🪙` : `+${it.coins} 🪙`;
        return `
          <button type="button" data-award-idx="${idx}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:14px;border:1.5px solid ${isNeg ? '#FECACA' : '#FDE68A'};background:${isNeg ? 'linear-gradient(135deg,#FEF2F2,#FEE2E2)' : 'linear-gradient(135deg,#FFFBEB,#FEF3C7)'};cursor:pointer;text-align:left;transition:transform .12s;">
            <span style="display:flex;align-items:center;gap:8px;font-size:14px;font-weight:800;color:${isNeg ? '#991B1B' : '#78350F'};">
              <span style="font-size:20px;">${it.icon || (isNeg ? '⚠️' : '🌟')}</span>
              <span>${label}</span>
            </span>
            <span style="background:${isNeg ? '#DC2626' : '#F59E0B'};color:#FFF;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:900;white-space:nowrap;">${badgeText}</span>
          </button>
        `;
      }).join('');

      container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
            <span style="font-size:12px;font-weight:900;color:#92400E;">👧 ${t('選擇獎勵對象：', '选择奖励对象：', 'Select Kid:', '対象を選ぶ：')}</span>
            <button type="button" id="pbr-toggle-edit" style="padding:4px 10px;border-radius:999px;border:1px solid #F59E0B;background:${editMode ? '#D97706' : '#FFF'};color:${editMode ? '#FFF' : '#B45309'};font-size:11px;font-weight:800;cursor:pointer;">
              ${editMode ? '✅ ' + t('完成項目管理', '完成项目管理', 'Done Editing', '編集完了') : '⚙️ ' + t('管理/新增獎勵項目', '管理/新增奖励项目', 'Edit / Add Items', '項目を編集・追加')}
            </button>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:6px;">${memberChips}${allChip}</div>

          <div style="display:flex;flex-direction:column;gap:7px;">${cardsHtml}</div>

          ${editMode ? `
            <div style="background:#F8FAFC;border:1.5px dashed #CBD5E1;border-radius:12px;padding:10px;display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:12px;font-weight:900;color:#334155;">➕ ${t('新增自訂獎勵項目', '新增自定义奖励项目', 'Add Custom Reward Item', '新しいごほうび項目を追加')}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <input type="text" id="pbr-new-icon" value="🌟" maxlength="4" style="width:40px;text-align:center;padding:6px;border-radius:8px;border:1px solid #CBD5E1;font-size:16px;">
                <input type="text" id="pbr-new-name" placeholder="${t('項目名稱（如：主動整理玩具）', '项目名称（如：主动整理玩具）', 'Behavior name', '項目名（例：お片付け）')}" style="flex:1;min-width:140px;padding:6px 10px;border-radius:8px;border:1px solid #CBD5E1;font-size:13px;">
                <input type="number" id="pbr-new-coins" value="2" min="-50" max="100" style="width:58px;text-align:center;padding:6px;border-radius:8px;border:1px solid #F59E0B;font-size:13px;font-weight:800;">
                <button type="button" id="pbr-add-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#16A34A;color:#FFF;font-size:12px;font-weight:800;cursor:pointer;">➕ ${t('新增', '新增', 'Add', '追加')}</button>
              </div>
              <button type="button" id="pbr-save-edits" style="padding:8px;border-radius:9px;border:none;background:#2563EB;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">💾 ${t('儲存全部項目修改', '保存全部项目修改', 'Save All Changes', '変更を保存')}</button>
            </div>
          ` : `
            <div style="background:#FFF;border:1px solid #E2E8F0;border-radius:12px;padding:9px 10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <input type="text" id="pbr-custom-reason" placeholder="${t('✍️ 臨時特別表揚事由（可自填）', '✍️ 临时特别表扬事由（可自填）', '✍️ Custom praise reason', '✍️ 特別ごほうび理由')}" style="flex:1;min-width:140px;padding:6px 9px;border-radius:8px;border:1px solid #CBD5E1;font-size:12px;">
              <input type="number" id="pbr-custom-coins" value="2" min="-50" max="100" style="width:52px;text-align:center;padding:6px 4px;border-radius:8px;border:1px solid #F59E0B;font-size:12px;font-weight:900;">
              <button type="button" id="pbr-custom-send" style="padding:6px 11px;border-radius:8px;border:none;background:#D97706;color:#FFF;font-size:12px;font-weight:900;cursor:pointer;">🔐 ${t('密碼頒發', '密码颁发', 'Award', '授与')}</button>
            </div>
          `}
        </div>
      `;

      container.querySelectorAll('[data-pbr-uid]').forEach(btn => {
        btn.onclick = () => { selectedUid = btn.dataset.pbrUid; render(); };
      });

      const toggleEditBtn = container.querySelector('#pbr-toggle-edit');
      if (toggleEditBtn) {
        toggleEditBtn.onclick = async () => {
          if (!editMode) {
            const ok = await verifyParentPassword(t('編輯或新增好習慣獎勵項目', '编辑或新增好习惯奖励项目', 'Edit behavior reward items', 'ごほうび項目を編集'));
            if (!ok) return;
          }
          editMode = !editMode;
          render();
        };
      }

      if (!editMode) {
        container.querySelectorAll('[data-award-idx]').forEach(btn => {
          btn.onclick = async () => {
            const it = items[Number(btn.dataset.awardIdx)];
            if (!it) return;
            const targetObj = selectedUid === '__ALL__' ? { name: t('全部小朋友', '全部小朋友', 'All Kids', '全員') } : members.find(m => m.id === selectedUid);
            await grantBehaviorReward(selectedUid, targetObj?.name || '', getItemTitle(it), it.coins);
          };
        });

        const customSendBtn = container.querySelector('#pbr-custom-send');
        if (customSendBtn) {
          customSendBtn.onclick = async () => {
            const reasonTxt = (container.querySelector('#pbr-custom-reason')?.value || '').trim() || t('表現優秀特別獎', '表现优秀特别奖', 'Special Praise', '特別賞');
            const rawC = parseInt(container.querySelector('#pbr-custom-coins')?.value || '2', 10); const cVal = (Number.isFinite(rawC) && rawC !== 0) ? Math.max(-50, Math.min(100, rawC)) : 2;
            const targetObj = selectedUid === '__ALL__' ? { name: t('全部小朋友', '全部小朋友', 'All Kids', '全員') } : members.find(m => m.id === selectedUid);
            const ok = await grantBehaviorReward(selectedUid, targetObj?.name || '', reasonTxt, cVal);
            if (ok && container.querySelector('#pbr-custom-reason')) {
              container.querySelector('#pbr-custom-reason').value = '';
            }
          };
        }
      } else {
        container.querySelectorAll('[data-del-idx]').forEach(btn => {
          btn.onclick = () => {
            const idx = Number(btn.dataset.delIdx);
            const next = getItems();
            if (next.length <= 1) return;
            next.splice(idx, 1);
            saveItems(next);
            render();
          };
        });

        const addBtn = container.querySelector('#pbr-add-btn');
        if (addBtn) {
          addBtn.onclick = () => {
            const ic = (container.querySelector('#pbr-new-icon')?.value || '🌟').trim() || '🌟';
            const nm = (container.querySelector('#pbr-new-name')?.value || '').trim();
            const rawN = parseInt(container.querySelector('#pbr-new-coins')?.value || '2', 10); const cn = (Number.isFinite(rawN) && rawN !== 0) ? Math.max(-50, Math.min(100, rawN)) : 2;
            if (!nm) return;
            const next = getItems();
            next.push({ id: 'custom_' + Date.now(), icon: ic, hk: nm, cn: nm, en: nm, ja: nm, coins: cn });
            saveItems(next);
            render();
          };
        }

        const saveBtn = container.querySelector('#pbr-save-edits');
        if (saveBtn) {
          saveBtn.onclick = () => {
            const cur = getItems();
            const updated = cur.map((it, idx) => {
              const ic = (container.querySelector(`[data-edit-icon="${idx}"]`)?.value || it.icon).trim() || '🌟';
              const nm = (container.querySelector(`[data-edit-name="${idx}"]`)?.value || getItemTitle(it)).trim();
              const rawE = parseInt(container.querySelector(`[data-edit-coins="${idx}"]`)?.value || String(it.coins), 10); const cn = (Number.isFinite(rawE) && rawE !== 0) ? Math.max(-50, Math.min(100, rawE)) : it.coins;
              return { ...it, icon: ic, hk: nm, cn: nm, en: nm, ja: nm, coins: cn };
            });
            saveItems(updated);
            editMode = false;
            render();
          };
        }
      }
    };

    render();
  }

  function openStandaloneModal() {
    document.getElementById('modal-pbr-standalone')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modal-pbr-standalone';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10085;background:rgba(15,23,42,0.58);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `
      <div style="background:#FFFDF7;border:2.5px solid #F59E0B;border-radius:22px;max-width:440px;width:100%;max-height:86vh;overflow-y:auto;padding:18px;box-shadow:0 20px 50px rgba(0,0,0,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="font-size:17px;color:#78350F;">🏅 ${t('家長好習慣與表現頒獎台', '家长好习惯与表现颁奖台', 'Parent Behavior Reward', 'ごほうび授与ボード')}</strong>
          <button type="button" id="pbr-close-modal" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:30px;height:30px;font-weight:900;cursor:pointer;">✕</button>
        </div>
        <div id="pbr-standalone-body"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#pbr-close-modal').onclick = () => overlay.remove();
    overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
    renderAwardPanel(overlay.querySelector('#pbr-standalone-body'));
  }

  window.ParentBehaviorRewardPlugin = {
    getItems,
    saveItems,
    renderAwardPanel,
    openStandaloneModal
  };

  function mount() {
    isMounted = true;
  }

  function unmount() {
    isMounted = false;
    document.getElementById('modal-pbr-standalone')?.remove();
  }

  return {
    mount,
    unmount,
    renderAdminConfig(container) {
      renderAwardPanel(container);
    }
  };
})());
