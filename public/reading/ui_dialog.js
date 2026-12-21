const CustomUI = (() => {
  let toastTimer = null;
  let toastShownAt = 0;

  function hideToast() {
    clearTimeout(toastTimer);
    toastTimer = null;
    const el = document.getElementById('custom-toast');
    if (el) el.classList.remove('show');
  }

  function showToast(msg, duration = 3000) {
    const el = document.getElementById('custom-toast');
    if (!el) return;
    const ms = (typeof duration === 'number' && duration > 0) ? duration : 1800;
    el.textContent = msg;
    el.classList.add('show');
    toastShownAt = Date.now();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms);
  }

  // 點擊螢幕任何地方時立即收起提示（預留 150ms 避開觸發彈出的當次點擊）
  document.addEventListener('pointerdown', () => {
    const el = document.getElementById('custom-toast');
    if (el && el.classList.contains('show') && (Date.now() - toastShownAt > 150)) {
      hideToast();
    }
  }, true);

  function attachClearButton(dlgInput, showClear) {
    if (!dlgInput) return;
    let wrap = dlgInput.parentElement;
    if (!wrap || !wrap.classList.contains('dlg-input-wrap')) {
      wrap = document.createElement('div');
      wrap.className = 'dlg-input-wrap';
      Object.assign(wrap.style, { position: 'relative', width: '100%', display: 'inline-block' });
      dlgInput.parentNode.insertBefore(wrap, dlgInput);
      wrap.appendChild(dlgInput);
      dlgInput.style.paddingRight = '36px';
      dlgInput.style.boxSizing = 'border-box';

      const clr = document.createElement('button');
      clr.id = 'dlg-btn-clear';
      clr.type = 'button';
      clr.textContent = '✕';
      clr.setAttribute('aria-label', '清空');
      Object.assign(clr.style, {
        position: 'absolute', right: '8px', top: '42%', transform: 'translateY(-50%)',
        width: '22px', height: '22px', borderRadius: '50%', border: 'none',
        background: '#E2E8F0', color: '#475569', fontSize: '12px', fontWeight: 'bold',
        cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '0', lineHeight: '1', zIndex: '5'
      });
      clr.onclick = () => {
        dlgInput.value = '';
        clr.style.display = 'none';
        dlgInput.focus();
      };
      dlgInput.addEventListener('input', () => {
        clr.style.display = dlgInput.value ? 'flex' : 'none';
      });
      wrap.appendChild(clr);
    }
    const clrBtn = document.getElementById('dlg-btn-clear');
    if (clrBtn) {
      clrBtn.style.display = (showClear && dlgInput.value) ? 'flex' : 'none';
    }
  }

  
  function ensureCustomDialogDOM() {
    let modal = document.getElementById('custom-dialog');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'custom-dialog';
      modal.className = 'modal-backdrop hidden';
      modal.innerHTML = `
        <div class="modal-card" style="max-width:380px;padding:20px 18px;border-radius:22px;border:2.5px solid #FDE68A;background:#FFFDF7;box-shadow:0 18px 40px rgba(15,23,42,0.28);text-align:center;display:flex;flex-direction:column;gap:12px;">
          <h3 id="dlg-title" style="margin:0;font-size:18px;font-weight:900;color:#78350F;"></h3>
          <p id="dlg-desc" style="margin:0;font-size:14px;line-height:1.55;color:#475569;white-space:pre-line;"></p>
          <input id="dlg-input" type="text" class="hidden" style="width:100%;padding:10px 12px;border-radius:12px;border:2px solid #FCD34D;font-size:15px;box-sizing:border-box;" />
          <div id="dlg-extra"></div>
          <div style="display:flex;gap:10px;margin-top:4px;">
            <button type="button" id="dlg-cancel" style="flex:1;padding:10px 12px;border-radius:14px;border:1.5px solid #CBD5E1;background:#FFFFFF;color:#475569;font-size:15px;font-weight:800;cursor:pointer;">取消</button>
            <button type="button" id="dlg-delete" class="hidden" style="flex:1;padding:10px 12px;border-radius:14px;border:none;background:#EF4444;color:#FFFFFF;font-size:15px;font-weight:800;cursor:pointer;">刪除</button>
            <button type="button" id="dlg-ok" style="flex:1;padding:10px 12px;border-radius:14px;border:none;background:linear-gradient(135deg,#F59E0B,#EA580C);color:#FFFFFF;font-size:15px;font-weight:900;cursor:pointer;box-shadow:0 4px 12px rgba(245,158,11,0.3);">確定</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
    }
    // 確保彈窗層級永遠高於練字 iframe (z-index: 9500+)
    modal.style.zIndex = '12000';
    return modal;
  }

  function showConfirm(opts, legacyDesc = '') {
    const isObj = opts && typeof opts === 'object';
    const title = isObj ? (opts.title || '確認操作') : String(opts || '確認操作');
    const desc = isObj ? (opts.desc || '') : String(legacyDesc || '');
    const okText = (isObj && opts.okText) ? opts.okText : '確定';
    const cancelText = (isObj && opts.cancelText) ? opts.cancelText : '取消';

    return new Promise((resolve) => {
      const modal = ensureCustomDialogDOM();
      const dlgTitle = modal.querySelector('#dlg-title');
      const dlgDesc = modal.querySelector('#dlg-desc');
      const dlgInput = modal.querySelector('#dlg-input');
      const dlgExtra = modal.querySelector('#dlg-extra');
      const btnOk = modal.querySelector('#dlg-ok');
      const btnCancel = modal.querySelector('#dlg-cancel');
      const btnDel = modal.querySelector('#dlg-delete');

      dlgTitle.textContent = title;
      dlgDesc.textContent = desc;
      dlgDesc.style.whiteSpace = 'pre-line';
      dlgDesc.classList.toggle('hidden', !desc);

      if (dlgInput) {
        dlgInput.value = '';
        dlgInput.classList.add('hidden');
        dlgInput.style.display = 'none';
        if (dlgInput.parentElement && dlgInput.parentElement.classList.contains('dlg-input-wrap')) {
          dlgInput.parentElement.style.display = 'none';
        }
      }
      if (dlgExtra) dlgExtra.innerHTML = '';
      if (btnDel) btnDel.classList.add('hidden');
      btnOk.textContent = okText;
      btnCancel.textContent = cancelText;
      btnCancel.classList.remove('hidden');
      modal.classList.remove('hidden');

      const cleanup = (res) => {
        modal.classList.add('hidden');
        if (dlgInput) {
          dlgInput.style.display = '';
          if (dlgInput.parentElement && dlgInput.parentElement.classList.contains('dlg-input-wrap')) {
            dlgInput.parentElement.style.display = '';
          }
        }
        btnOk.onclick = null;
        btnCancel.onclick = null;
        modal.onclick = null;
        resolve(res);
      };

      btnOk.onclick = () => cleanup(true);
      btnCancel.onclick = () => cleanup(false);
      modal.onclick = (e) => { if (e.target === modal) cleanup(false); };
    });
  }

  function showPrompt({ title = '請輸入', desc = '', defaultValue = '', placeholder = '', okText = '確定', suggestions = [] }) {
    return new Promise((resolve) => {
      const modal = document.getElementById('modal-dialog');
      const dlgTitle = document.getElementById('dlg-title');
      const dlgDesc = document.getElementById('dlg-desc');
      const dlgExtra = document.getElementById('dlg-extra');
      const dlgInput = document.getElementById('dlg-input');
      const btnOk = document.getElementById('dlg-btn-ok');
      const btnCancel = document.getElementById('dlg-btn-cancel');
      const btnDel = document.getElementById('dlg-btn-delete');

      dlgTitle.textContent = title;
      dlgDesc.textContent = desc;
      if (Array.isArray(suggestions) && suggestions.length > 0) {
        dlgExtra.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-bottom:12px;">` +
          suggestions.map(s => `<button type="button" class="btn-mini quick-sug-btn" style="background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;">${s}</button>`).join('') +
          `</div>`;
        dlgExtra.querySelectorAll('.quick-sug-btn').forEach(btn => {
          btn.onclick = () => { dlgInput.value = btn.textContent; attachClearButton(dlgInput, true); };
        });
      } else {
        dlgExtra.innerHTML = '';
      }
      dlgInput.classList.remove('hidden');
      dlgInput.value = defaultValue;
      dlgInput.placeholder = placeholder;
      attachClearButton(dlgInput, true);
      btnDel.classList.add('hidden');
      btnCancel.classList.remove('hidden');
      btnOk.textContent = okText;
      btnCancel.textContent = '取消';

      modal.classList.remove('hidden');
      setTimeout(() => dlgInput.focus(), 50);

      const cleanup = (val) => {
        modal.classList.add('hidden');
        btnOk.onclick = null;
        btnCancel.onclick = null;
        resolve(val);
      };

      btnOk.onclick = () => cleanup(dlgInput.value);
      btnCancel.onclick = () => cleanup(null);
    });
  }

  // 專屬：新增或編輯家庭成員的自定義圖形化彈窗（選頭像 + 選輔導者/小朋友角色 + 改名/刪除）
  function showMemberEditor({ isEdit = false, member = null, canDelete = false }) {
    return new Promise((resolve) => {
      const modal = document.getElementById('modal-dialog');
      const dlgTitle = document.getElementById('dlg-title');
      const dlgDesc = document.getElementById('dlg-desc');
      const dlgExtra = document.getElementById('dlg-extra');
      const dlgInput = document.getElementById('dlg-input');
      const btnOk = document.getElementById('dlg-btn-ok');
      const btnCancel = document.getElementById('dlg-btn-cancel');
      const btnDel = document.getElementById('dlg-btn-delete');

      let selectedAvatar = member ? member.avatar : '👦';
      let selectedTutor = member ? member.canTutor : true;

      dlgTitle.textContent = isEdit ? '✏️ 編輯家庭成員' : '➕ 新增家庭成員';
      dlgDesc.textContent = '選擇代表頭像與角色身份：';
      dlgInput.classList.remove('hidden');
      dlgInput.value = member ? member.name : '';
      dlgInput.placeholder = '輸入名稱（例如：大哥哥、二寶、婆婆）';
      attachClearButton(dlgInput, true);

      const avatars = ['👨', '👩', '👦', '👧', '👶', '🧒', '👴', '👵', '🧑‍🏫', '🐣'];
      dlgExtra.innerHTML = `
        <div class="avatar-picker">
          ${avatars.map(av => `<button type="button" class="avatar-opt ${av === selectedAvatar ? 'selected' : ''}" data-av="${av}">${av}</button>`).join('')}
        </div>
        <div class="role-toggle-group">
          <button type="button" id="role-opt-tutor" class="role-opt-btn ${selectedTutor ? 'selected' : ''}">🎙️ 陪讀輔導者<br><span style="font-size:12px;font-weight:normal;">(父母/兄姊，可錄示範)</span></button>
          <button type="button" id="role-opt-kid" class="role-opt-btn ${!selectedTutor ? 'selected' : ''}">📖 學習小朋友<br><span style="font-size:12px;font-weight:normal;">(聽故事與跟讀練習)</span></button>
        </div>
        <div style="margin-top:12px;padding:10px 12px;border-radius:12px;background:#F5F3FF;border:1.5px solid #DDD6FE;text-align:left;">
          <div style="font-size:12px;font-weight:900;color:#5B21B6;margin-bottom:6px;">🔐 專屬登入密碼（選填，4～6 位數字，留空則免密）</div>
          <div style="display:flex;gap:6px;align-items:center;">
            <div style="position:relative;flex:1;display:flex;align-items:center;">
              <input id="mem-pin-inp" type="tel" inputmode="numeric" maxlength="6" autocomplete="off" data-lpignore="true" value="${(member && member.pin) ? String(member.pin).replace(/"/g, '&quot;') : ''}" placeholder="未設密碼（留空＝免密）" style="-webkit-text-security:disc;text-security:disc;width:100%;box-sizing:border-box;padding:7px 34px 7px 10px;border-radius:9px;border:1.5px solid #C4B5FD;background:#FFF;font-size:14px;font-weight:900;letter-spacing:2px;color:#1E293B;">
              <button type="button" id="mem-pin-eye" aria-label="顯示或隱藏密碼" style="position:absolute;right:6px;border:none;background:transparent;font-size:15px;cursor:pointer;padding:2px;line-height:1;">👁️</button>
            </div>
            <button type="button" id="mem-pin-reset-btn" style="padding:7px 10px;border-radius:9px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:12px;font-weight:900;white-space:nowrap;cursor:pointer;">🔄 清空重置</button>
          </div>
        </div>
      `;

      dlgExtra.querySelectorAll('.avatar-opt').forEach(btn => {
        btn.onclick = () => {
          selectedAvatar = btn.dataset.av;
          dlgExtra.querySelectorAll('.avatar-opt').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
        };
      });

      const btnTutor = dlgExtra.querySelector('#role-opt-tutor');
      const btnKid = dlgExtra.querySelector('#role-opt-kid');
      btnTutor.onclick = () => { selectedTutor = true; btnTutor.classList.add('selected'); btnKid.classList.remove('selected'); };
      btnKid.onclick = () => { selectedTutor = false; btnKid.classList.add('selected'); btnTutor.classList.remove('selected'); };
      const resetPinBtn = dlgExtra.querySelector('#mem-pin-reset-btn');
      const pinInputEl = dlgExtra.querySelector('#mem-pin-inp');
      const memEyeBtn = dlgExtra.querySelector('#mem-pin-eye');
      if (memEyeBtn && pinInputEl) {
        let mShown = false;
        memEyeBtn.onclick = () => {
          mShown = !mShown;
          pinInputEl.style.webkitTextSecurity = mShown ? 'none' : 'disc';
          pinInputEl.style.textSecurity = mShown ? 'none' : 'disc';
          memEyeBtn.textContent = mShown ? '🙈' : '👁️';
        };
      }
      if (resetPinBtn && pinInputEl) {
        resetPinBtn.onclick = () => {
          pinInputEl.value = '';
          if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
            CustomUI.showToast('🔄 已清空密碼為空（恢復免密登入）');
          }
          if (isEdit && btnOk) btnOk.click();
        };
      }

      if (isEdit && canDelete) {
        btnDel.classList.remove('hidden');
      } else {
        btnDel.classList.add('hidden');
      }

      btnOk.textContent = '✅ 保存';
      btnCancel.textContent = '取消';
      modal.classList.remove('hidden');
      setTimeout(() => dlgInput.focus(), 50);

      const cleanup = (res) => {
        modal.classList.add('hidden');
        dlgExtra.innerHTML = '';
        btnDel.classList.add('hidden');
        btnOk.onclick = null;
        btnCancel.onclick = null;
        btnDel.onclick = null;
        resolve(res);
      };

      btnOk.onclick = () => {
        const name = dlgInput.value.trim();
        if (!name) { showToast('⚠️ 請輸入成員名稱喔！'); return; }
        cleanup({ action: 'save', name, avatar: selectedAvatar, canTutor: selectedTutor });
      };
      btnDel.onclick = () => cleanup({ action: 'delete' });
      btnCancel.onclick = () => cleanup(null);
    });
  }

  return { showToast, showConfirm, showPrompt, showMemberEditor };
})();
