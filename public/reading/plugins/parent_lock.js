// 可插拔外掛：🛡️ 家長防作弊安全鎖（保護高級設定、手動調整金幣、成員編輯及自身關閉操作）
PluginManager.define('parent_lock', (() => {
  const PIN_KEY = 'reading_parent_pin_v1';
  let unlockedUntil = 0;
  let isMounted = false;

  const getLang = () => {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  const getPin = () => (localStorage.getItem(PIN_KEY) || '').trim();
  const isTemporarilyUnlocked = () => Date.now() < unlockedUntil;
  const grantSession = (mins = 10) => { unlockedUntil = Date.now() + mins * 60 * 1000; };

  function lockNow() {
    unlockedUntil = 0;
    const advBody = document.getElementById('adv-settings-body');
    if (advBody && advBody.style.display !== 'none') {
      const hdr = document.getElementById('adv-settings-toggle-hdr');
      if (hdr) hdr.click();
    }
    if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(t('🔒 已重新鎖定家長設定', '🔒 已重新锁定家长设置', '🔒 Parent Lock engaged'));
    }
  }

  function promptVerify(reasonText = '') {
    if (!isMounted || isTemporarilyUnlocked()) return Promise.resolve(true);

    return new Promise((resolve) => {
      document.getElementById('modal-parent-lock')?.remove();
      const savedPin = getPin();
      const hasPin = /^\d{4,6}$/.test(savedPin);

      const a = Math.floor(Math.random() * 8) + 12; // 12~19
      const b = Math.floor(Math.random() * 4) + 6;  // 6~9
      const mathAns = String(a * b);

      const overlay = document.createElement('div');
      overlay.id = 'modal-parent-lock';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

      overlay.innerHTML = `
        <div style="background:#FFFDF7;border:2px solid #F59E0B;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;box-shadow:0 20px 40px rgba(0,0,0,0.3);text-align:center;">
          <div style="font-size:34px;margin-bottom:4px;">🛡️</div>
          <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#78350F;">${t('家長安全驗證', '家长安全验证', 'Parent Verification')}</h3>
          <p style="margin:0 0 12px;font-size:13px;color:#92400E;line-height:1.45;">
            ${t('請完成驗證以', '请完成验证以', 'Verify to ')}<strong>${reasonText || t('繼續操作', '继续操作', 'continue')}</strong><br>
            <span style="font-size:11px;color:#B45309;">${t('（防止小朋友私自修改金幣與闖關規則）', '（防止小朋友私自修改金币与闯关规则）', '(Prevents kids from changing rules or coins)')}</span>
          </p>
          <div style="background:#FEF3C7;border:1.5px solid #FDE68A;border-radius:12px;padding:10px;margin-bottom:12px;font-size:16px;font-weight:900;color:#78350F;">
            ${hasPin ? t('🔑 請輸入 4～6 位家長密碼', '🔑 请输入 4～6 位家长密码', '🔑 Enter 4–6 digit PIN') : `🧮 ${t('請計算', '请计算', 'Solve')}: ${a} × ${b} = ?`}
          </div>
          <input id="pl-verify-input" type="tel" inputmode="numeric" maxlength="6" placeholder="${hasPin ? t('輸入家長密碼', '输入家长密码', 'Enter PIN') : t('輸入計算結果', '输入计算结果', 'Answer')}"
            style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #F59E0B;background:#FFF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
          <div id="pl-verify-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="pl-btn-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">${t('取消', '取消', 'Cancel')}</button>
            <button type="button" id="pl-btn-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#D97706;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">${t('確認解鎖', '确认解锁', 'Unlock')}</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);
      const inp = overlay.querySelector('#pl-verify-input');
      const err = overlay.querySelector('#pl-verify-err');
      setTimeout(() => inp && inp.focus(), 40);

      const close = (ok) => { overlay.remove(); resolve(ok); };
      const submit = () => {
        const val = (inp.value || '').trim();
        const pass = hasPin ? (val === savedPin) : (val === mathAns);
        if (pass) {
          grantSession(10);
          close(true);
        } else {
          err.textContent = hasPin ? t('❌ 密碼不正確，請重試', '❌ 密码不正确，请重试', '❌ Incorrect PIN') : t('❌ 計算結果不正確，請重試', '❌ 计算结果不正确，请重试', '❌ Incorrect answer');
          inp.value = '';
          inp.focus();
        }
      };

      overlay.querySelector('#pl-btn-ok').onclick = submit;
      overlay.querySelector('#pl-btn-cancel').onclick = () => close(false);
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') submit();
        else if (e.key === 'Escape') close(false);
      };
    });
  }

  function openPinSetupModal() {
    document.getElementById('modal-parent-pin-setup')?.remove();
    const curPin = getPin();
    const overlay = document.createElement('div');
    overlay.id = 'modal-parent-pin-setup';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.68);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `
      <div style="background:#FFFDF7;border:2px solid #0284C7;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;text-align:center;">
        <h3 style="margin:0 0 8px;font-size:16px;font-weight:900;color:#0369A1;">🔑 ${t('設定家長防作弊密碼 (PIN)', '设定家长防作弊密码 (PIN)', 'Set Parent PIN')}</h3>
        <p style="margin:0 0 12px;font-size:12px;color:#475569;">${t('設定 4～6 位數字密碼（留空則改用算術題驗證）', '设定 4～6 位数字密码（留空则改用算术题验证）', 'Enter 4–6 digits (leave empty for math lock)')}</p>
        <input id="pl-new-pin" type="tel" inputmode="numeric" maxlength="6" value="${curPin}" placeholder="2580"
          style="width:100%;box-sizing:border-box;padding:10px;border-radius:12px;border:2px solid #38BDF8;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;margin-bottom:12px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" data-lpignore="true">
        <div style="display:flex;gap:8px;">
          <button type="button" id="pl-pin-cancel" style="flex:1;padding:9px;border-radius:11px;border:1px solid #CBD5E1;background:#F8FAFC;color:#475569;font-weight:800;cursor:pointer;">${t('取消', '取消', 'Cancel')}</button>
          <button type="button" id="pl-pin-save" style="flex:1;padding:9px;border-radius:11px;border:none;background:#0284C7;color:#FFF;font-weight:900;cursor:pointer;">${t('儲存密碼', '储存密码', 'Save PIN')}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#pl-pin-cancel').onclick = () => overlay.remove();
    overlay.querySelector('#pl-pin-save').onclick = () => {
      const v = (overlay.querySelector('#pl-new-pin').value || '').trim();
      if (v && !/^\d{4,6}$/.test(v)) {
        alert(t('請輸入 4 到 6 位純數字密碼！', '请输入 4 到 6 位纯数字密码！', 'Please enter 4–6 digits!'));
        return;
      }
      if (v) localStorage.setItem(PIN_KEY, v);
      else localStorage.removeItem(PIN_KEY);
      overlay.remove();
      injectInlineControls();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(v ? t('✅ 已更新家長防作弊密碼！', '✅ 已更新家长防作弊密码！', '✅ Parent PIN saved!') : t('✅ 已切換為算術題驗證模式！', '✅ 已切换为算术题验证模式！', '✅ Switched to math lock!'));
      }
    };
  }

  async function onCaptureClick(e) {
    if (!isMounted || isTemporarilyUnlocked()) return;

    // 1. 攔截展開「高級設定」
    const advHdr = e.target.closest('#adv-settings-toggle-hdr');
    if (advHdr) {
      const advBody = document.getElementById('adv-settings-body');
      const isOpening = !advBody || advBody.style.display === 'none';
      if (isOpening) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const ok = await promptVerify(t('展開高級設定', '展开高级设置', 'expand Advanced Settings'));
        if (ok) advHdr.click();
      }
      return;
    }

    // 2. 攔截編輯/刪除家庭成員
    const editMemberBtn = e.target.closest('[onclick*="handleEditMember"], #btn-edit-member');
    if (editMemberBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const ok = await promptVerify(t('編輯或刪除家庭成員', '编辑或删除家庭成员', 'edit family members'));
      if (ok) editMemberBtn.click();
      return;
    }

    // 3. 攔截獎賞中心「家長手動加減金幣」按鈕
    const adjCoinBtn = e.target.closest('[data-rh-adj]');
    if (adjCoinBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const ok = await promptVerify(t('手動調整金幣數量', '手动调整金币数量', 'adjust coins manually'));
      if (ok) adjCoinBtn.click();
      return;
    }

    // 4. 攔截關閉本安全鎖外掛自身（防止小朋友自行關閉安全鎖）
    const selfToggleBtn = e.target.closest('button[onclick*="PluginManager.toggle(\'parent_lock\')"]');
    if (selfToggleBtn && isMounted) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const ok = await promptVerify(t('關閉家長防作弊安全鎖', '关闭家长防作弊安全锁', 'disable Parent Lock'));
      if (ok) selfToggleBtn.click();
    }
  }

  // 在高級設定面板的「家長防作弊安全鎖」那一列注入「🔑 設定密碼」與「🔒 立即鎖定」快捷按鈕
  function injectInlineControls() {
    document.querySelectorAll('.plock-sub-bar').forEach(el => el.remove());
    if (!isMounted) return;
    const body = document.getElementById('adv-settings-body');
    if (!body) return;
    const toggleBtn = body.querySelector('button[onclick*="PluginManager.toggle(\'parent_lock\')"]');
    const row = toggleBtn ? toggleBtn.closest('.setting-row') : null;
    if (!row) return;

    // 讓主列與下方子操作列無縫銜接，不改變主列內部任何寬度比例
    row.style.marginBottom = '0';
    row.style.borderBottomLeftRadius = '0';
    row.style.borderBottomRightRadius = '0';
    row.style.borderBottom = 'none';

    const subBar = document.createElement('div');
    subBar.className = 'plock-sub-bar';
    const pStyle = getComputedStyle(row);
    const bg = (pStyle.backgroundColor && pStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') ? pStyle.backgroundColor : '#FFFDF7';
    const bd = (pStyle.borderColor && pStyle.borderColor !== 'rgba(0, 0, 0, 0)') ? pStyle.borderColor : '#FDE68A';

    subBar.style.cssText = [
      'display: flex',
      'align-items: center',
      'justify-content: space-between',
      'gap: 8px',
      'margin: 0 0 12px 0',
      'padding: 7px 14px',
      'background: ' + bg,
      'border: 1.5px solid ' + bd,
      'border-top: 1px dashed rgba(217, 119, 6, 0.25)',
      'border-radius: 0 0 14px 14px'
    ].join(';');

    const hasPin = /^\d{4,6}$/.test(getPin());
    const statusText = hasPin
      ? t('└ 🔐 已設專屬密碼保護', '└ 🔐 已设专属密码保护', '└ 🔐 Custom PIN active')
      : t('└ 🧮 目前為算術題驗證', '└ 🧮 目前为算术题验证', '└ 🧮 Math challenge active');

    subBar.innerHTML =
      '<span style="font-size:12px;font-weight:800;color:#92400E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + statusText + '</span>' +
      '<div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;">' +
        '<button type="button" class="plock-btn-pin" style="padding:4px 10px;border-radius:8px;border:1px solid #F59E0B;background:#FFFBEB;color:#B45309;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;">' +
          (hasPin ? t('🔑 改密碼', '🔑 改密码', '🔑 Change PIN') : t('🔑 設密碼', '🔑 设密码', '🔑 Set PIN')) +
        '</button>' +
        '<button type="button" class="plock-btn-lock" style="padding:4px 10px;border-radius:8px;border:1px solid #CBD5E1;background:#FFFFFF;color:#475569;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap;">' +
          t('🔒 立即上鎖', '🔒 立即上锁', '🔒 Lock Now') +
        '</button>' +
      '</div>';

    row.insertAdjacentElement('afterend', subBar);
    subBar.querySelector('.plock-btn-pin').onclick = () => openPinSetupModal();
    subBar.querySelector('.plock-btn-lock').onclick = () => lockNow();
  }

  function mount() {
    if (isMounted) return;
    isMounted = true;
    unlockedUntil = 0; // 每次刷新重新上鎖
    document.addEventListener('click', onCaptureClick, true);
    window.ParentLock = { promptVerify, openPinSetupModal, lockNow, isEnabled: () => isMounted };
    setTimeout(injectInlineControls, 30);
  }

  function unmount() {
    if (!isMounted) return;
    isMounted = false;
    unlockedUntil = 0;
    document.removeEventListener('click', onCaptureClick, true);
    document.querySelectorAll('.plock-sub-bar, .plock-inline-actions').forEach(el => el.remove());
    const body = document.getElementById('adv-settings-body');
    const btn = body && body.querySelector('button[onclick*="PluginManager.toggle(\'parent_lock\')"]');
    const row = btn && btn.closest('.setting-row');
    if (row) { row.style.marginBottom = ''; row.style.borderBottomLeftRadius = ''; row.style.borderBottomRightRadius = ''; row.style.borderBottom = ''; }
    delete window.ParentLock;
  }

  return {
    mount,
    unmount,
    onSettingsRender: () => { setTimeout(injectInlineControls, 15); }
  };
})());
