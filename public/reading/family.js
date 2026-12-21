const FamilyManager = (() => {
  const STORAGE_KEY = 'reading_family_members_v1';
  const ACTIVE_KEY = 'reading_active_member_id';
  const ACTIVE_TUTOR_KEY = 'reading_active_tutor_id';
  const LOCKED_OUT_KEY = 'reading_family_logged_out_v1';

  const DEFAULT_MEMBERS = [
    { id: 'm_baby', name: '寶寶', avatar: '🧒', canTutor: false, level: 1, voiceIdx: 0, scriptIdx: 0, isDefault: true },
    { id: 'm_mom', name: '媽媽', avatar: '👩', canTutor: true, level: 0, voiceIdx: 0, scriptIdx: 0, isDefault: true },
    { id: 'm_dad', name: '爸爸', avatar: '👨', canTutor: true, level: 0, voiceIdx: 0, scriptIdx: 0, isDefault: true }
  ];

  const DEFAULT_NAME_MAP = {
    '爸爸': { hk: '爸爸', tw: '爸爸', cn: '爸爸', en: 'Dad' },
    '媽媽': { hk: '媽媽', tw: '媽媽', cn: '妈妈', en: 'Mom' },
    '妈妈': { hk: '媽媽', tw: '媽媽', cn: '妈妈', en: 'Mom' },
    'Dad':  { hk: '爸爸', tw: '爸爸', cn: '爸爸', en: 'Dad' },
    'Mom':  { hk: '媽媽', tw: '媽媽', cn: '妈妈', en: 'Mom' },
    '哥哥': { hk: '哥哥', tw: '哥哥', cn: '哥哥', en: 'Brother' },
    'Brother': { hk: '哥哥', tw: '哥哥', cn: '哥哥', en: 'Brother' },
    '姊姊': { hk: '姊姊', tw: '姊姊', cn: '姐姐', en: 'Sister' },
    '姐姐': { hk: '姊姊', tw: '姊姊', cn: '姐姐', en: 'Sister' },
    'Sister': { hk: '姊姊', tw: '姊姊', cn: '姐姐', en: 'Sister' },
    '弟弟': { hk: '弟弟', tw: '弟弟', cn: '弟弟', en: 'Little Bro' },
    '妹妹': { hk: '妹妹', tw: '妹妹', cn: '妹妹', en: 'Little Sis' },
    '寶寶': { hk: '寶寶', tw: '寶寶', cn: '宝宝', en: 'Baby' },
    '宝宝': { hk: '寶寶', tw: '寶寶', cn: '宝宝', en: 'Baby' },
    'Baby': { hk: '寶寶', tw: '寶寶', cn: '宝宝', en: 'Baby' }
  };

  function getDisplayName(member, langKey) {
    if (!member || !member.name) return '';
    const entry = DEFAULT_NAME_MAP[member.name.trim()];
    if (!entry) return member.name;
    const key = langKey || (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && (window.isNonChineseVoice ? window.isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) : VOICE_PREFS.at(voiceIdx)?.id === 'en')
      ? 'en'
      : (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk'));
    return entry[key] || member.name;
  }

  function getMembers() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (e) {}
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_MEMBERS));
    return DEFAULT_MEMBERS;
  }

  function saveMembers(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  // 當前在線學習者（優先選擇非輔導成員；若全為輔導成員則回退首個成員）
  function getActiveMember() {
    const list = getMembers();
    const activeId = localStorage.getItem(ACTIVE_KEY);
    const learners = list.filter(m => !m.canTutor);
    if (learners.length > 0) {
      return learners.find(m => m.id === activeId) || learners[0];
    }
    return list.find(m => m.id === activeId) || list.at(0);
  }

  // 當前同時在線的輔導成員（可與學習小朋友並存；若為空字串 '' 表示目前無輔導者在線）
  function getActiveTutor() {
    const list = getMembers();
    const tutors = list.filter(m => m.canTutor);
    if (tutors.length === 0) return null;
    const raw = localStorage.getItem(ACTIVE_TUTOR_KEY);
    if (raw === '') return null; // 用戶主動設為離線
    if (raw) {
      const found = tutors.find(m => m.id === raw);
      if (found) return found;
    }
    // 預設第一位輔導者同時在線
    localStorage.setItem(ACTIVE_TUTOR_KEY, tutors[0].id);
    return tutors[0];
  }

  function promptMemberPinUnlock(targetMember, onSuccess) {
    document.getElementById('modal-member-login-pin')?.remove();
    const targetPin = String(targetMember.pin || '').trim();
    const parentPin = (localStorage.getItem('reading_parent_pin_v1') || '').trim();

    const overlay = document.createElement('div');
    overlay.id = 'modal-member-login-pin';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100999;background:rgba(15,23,42,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';

    overlay.innerHTML = `
      <div style="background:#FFF;border:2.5px solid #8B5CF6;border-radius:20px;max-width:330px;width:100%;padding:20px 18px;box-shadow:0 20px 45px rgba(91,33,182,0.3);text-align:center;">
        <div style="font-size:38px;margin-bottom:4px;">${targetMember.avatar || '🧒'}🔐</div>
        <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#4C1D95;">切換至【${targetMember.name}】</h3>
        <p style="margin:0 0 12px;font-size:12px;color:#64748B;line-height:1.45;">
          此帳號已設定專屬保護密碼<br>
          <span style="font-size:11px;color:#7C3AED;">（請輸入專屬密碼，忘記時可輸入家長密碼解鎖）</span>
        </p>
        <input id="mlp-inp" type="tel" inputmode="numeric" maxlength="6" placeholder="輸入 4～6 位密碼"
          style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #8B5CF6;background:#FAF5FF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
        <div id="mlp-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="mlp-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">取消</button>
          <button type="button" id="mlp-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#7C3AED;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">確認登入</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    const inp = overlay.querySelector('#mlp-inp');
    const err = overlay.querySelector('#mlp-err');
    setTimeout(() => inp && inp.focus(), 40);

    const close = () => overlay.remove();
    const verify = () => {
      const val = (inp.value || '').trim();
      const matchMember = val && val === targetPin;
      const matchParent = (/^\d{4,6}$/.test(parentPin) && val === parentPin);
      if (matchMember || matchParent) {
        close();
        if (typeof onSuccess === 'function') onSuccess();
      } else {
        err.textContent = '❌ 密碼不正確，請重新輸入';
        inp.value = '';
        inp.focus();
      }
    };

    overlay.querySelector('#mlp-ok').onclick = verify;
    overlay.querySelector('#mlp-cancel').onclick = close;
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') verify();
      else if (e.key === 'Escape') close();
    };
  }

  function applyMemberSwitchDirect(id, list, target) {
    try { localStorage.removeItem(LOCKED_OUT_KEY); } catch {}
    if (target.canTutor && list.some(m => !m.canTutor)) {
      const curTutor = getActiveTutor();
      if (curTutor && curTutor.id === target.id) {
        localStorage.setItem(ACTIVE_TUTOR_KEY, '');
      } else {
        localStorage.setItem(ACTIVE_TUTOR_KEY, target.id);
      }
      return getActiveMember();
    }
    localStorage.setItem(ACTIVE_KEY, id);
    return getActiveMember();
  }

  function setActiveMember(id) {
    const list = getMembers();
    const target = list.find(m => m.id === id);
    if (!target) return getActiveMember();

    const curActive = getActiveMember();
    const hasPin = /^\d{4,6}$/.test(String(target.pin || '').trim());

    // 若切換到不同成員且該成員設有專屬密碼，彈出專屬密碼驗證視窗
    if (hasPin && (!curActive || curActive.id !== target.id)) {
      promptMemberPinUnlock(target, () => {
        applyMemberSwitchDirect(id, list, target);
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(`🔓 歡迎回來，${target.avatar || ''} ${target.name}！`);
        }
        setTimeout(() => location.reload(), 260);
      });
      return curActive;
    }

    return applyMemberSwitchDirect(id, list, target);
  }

  function updateActiveMemberPrefs(patch) {
    const list = getMembers();
    const cur = getActiveMember() || list.at(0);
    if (!cur) return null;
    const idx = list.findIndex(m => m.id === cur.id);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...patch };
      saveMembers(list);
    }
  }


  function verifyParentForMemberChange(actionLabel) {
    const lockEnabled = (typeof PluginManager === 'undefined' || !PluginManager.isEnabled || PluginManager.isEnabled('parent_lock'));
    if (!lockEnabled) return Promise.resolve(true);

    const savedPin = (localStorage.getItem('reading_parent_pin_v1') || '').trim();
    const hasPin = /^\d{4,6}$/.test(savedPin);
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined') ? (VOICE_PREFS.at(voiceIdx)?.id || 'hk') : 'hk';
    const sId = (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') ? (SCRIPT_PREFS.at(scriptIdx)?.id || 'hk') : 'hk';
    const isEn = (typeof isNonChineseVoice === 'function' ? isNonChineseVoice(vId) : vId === 'en') && vId !== 'ja';
    const isJa = vId === 'ja';
    const isCn = sId === 'cn';
    const tr = (hk, cn, en, ja) => isJa ? (ja || en) : (isEn ? en : (isCn ? cn : hk));

    return new Promise((resolve) => {
      document.getElementById('modal-fam-pin-lock')?.remove();
      const a = Math.floor(Math.random() * 8) + 12;
      const b = Math.floor(Math.random() * 4) + 6;
      const mathAns = String(a * b);

      const overlay = document.createElement('div');
      overlay.id = 'modal-fam-pin-lock';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:100999;background:rgba(15,23,42,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
      overlay.innerHTML = `
        <div style="background:#FFFDF7;border:2.5px solid #F59E0B;border-radius:20px;max-width:340px;width:100%;padding:20px 18px;box-shadow:0 22px 45px rgba(0,0,0,0.35);text-align:center;">
          <div style="font-size:34px;margin-bottom:4px;">🛡️🔒</div>
          <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#78350F;">${tr('家長安全驗證', '家长安全验证', 'Parent Verification', '保護者セキュリティ確認')}</h3>
          <p style="margin:0 0 12px;font-size:13px;color:#92400E;line-height:1.45;">
            ${tr('需家長授權才能', '需家长授权才能', 'Parent approval required to ', '保護者確認が必要です：')}<strong>${actionLabel}</strong><br>
            <span style="font-size:11px;color:#B45309;">${tr('（防止小朋友私自新建帳號或修改輔導員權限）', '（防止小朋友私自新建账号或修改辅导员权限）', '(Prevents kids from creating bypass accounts)', '（お子さまによる新規アカウント作成を防止します）')}</span>
          </p>
          <div style="background:#FEF3C7;border:1.5px solid #FDE68A;border-radius:12px;padding:9px;margin-bottom:10px;font-size:15px;font-weight:900;color:#78350F;">
            ${hasPin ? tr('🔑 請輸入 4～6 位家長密碼', '🔑 请输入 4～6 位家长密码', '🔑 Enter 4–6 digit Parent PIN', '🔑 4〜6桁の保護者PINを入力') : `🧮 ${tr('請計算驗證題', '请计算验证题', 'Solve', '計算確認')}: ${a} × ${b} = ?`}
          </div>
          <input id="fam-pin-inp" type="tel" inputmode="numeric" maxlength="6" placeholder="${hasPin ? tr('輸入家長密碼', '输入家长密码', 'Enter PIN', 'PINを入力') : tr('輸入答案', '输入答案', 'Answer', '答え')}"
            style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:2px solid #F59E0B;background:#FFF;font-size:18px;font-weight:900;text-align:center;letter-spacing:4px;color:#1E293B;outline:none;margin-bottom:8px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
          <div id="fam-pin-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="fam-pin-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">${tr('取消', '取消', 'Cancel', 'キャンセル')}</button>
            <button type="button" id="fam-pin-ok" style="flex:1;padding:9px;border-radius:11px;border:none;background:#D97706;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">${tr('確認解鎖', '确认解锁', 'Verify', '確認')}</button>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);
      const inp = overlay.querySelector('#fam-pin-inp');
      const err = overlay.querySelector('#fam-pin-err');
      setTimeout(() => inp && inp.focus(), 40);

      const close = (ok) => { overlay.remove(); resolve(ok); };
      const submit = () => {
        const val = (inp.value || '').trim();
        const pass = hasPin ? (val === savedPin) : (val === mathAns);
        if (pass) {
          close(true);
        } else {
          err.textContent = hasPin ? tr('❌ 家長密碼錯誤，無法操作', '❌ 家长密码错误，无法操作', '❌ Incorrect PIN', '❌ PINが違います') : tr('❌ 答案不正確，請重試', '❌ 答案不正确，请重试', '❌ Wrong answer', '❌ 答えが違います');
          inp.value = '';
          inp.focus();
        }
      };

      overlay.querySelector('#fam-pin-ok').onclick = submit;
      overlay.querySelector('#fam-pin-cancel').onclick = () => close(false);
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') submit();
        else if (e.key === 'Escape') close(false);
      };
    });
  }

  async function addCustomMember() {
    const ok = await verifyParentForMemberChange('新增家庭成員');
    if (!ok) return null;
    const res = await CustomUI.showMemberEditor({ isEdit: false });
    if (!res || res.action !== 'save') return null;
    const list = getMembers();
    const newMember = {
      id: 'm_' + Date.now(),
      name: res.name,
      avatar: res.avatar,
      canTutor: res.canTutor,
      pin: res.pin || '',
      level: res.canTutor ? 0 : 1,
      voiceIdx: 0,
      scriptIdx: 0,
      isDefault: false
    };
    list.push(newMember);
    saveMembers(list);
    if (newMember.canTutor) localStorage.setItem(ACTIVE_TUTOR_KEY, newMember.id);
    else localStorage.setItem(ACTIVE_KEY, newMember.id);
    CustomUI.showToast(`🎉 已新增成員：${newMember.avatar} ${newMember.name}`);
    return newMember;
  }

  function pickMemberToManage(list) {
    return new Promise((resolve) => {
      document.getElementById('modal-pick-manage-member')?.remove();
      const overlay = document.createElement('div');
      overlay.id = 'modal-pick-manage-member';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:10060;background:rgba(15,23,42,0.58);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;padding:16px;';

      const rowsHtml = list.map(m => {
        const badge = m.canTutor
          ? '<span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#FEF3C7;color:#92400E;">🎓 輔導員</span>'
          : '<span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#E0F2FE;color:#0369A1;">🧒 學習者</span>';
        return `<button type="button" data-pick-mid="${m.id}" style="display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:10px 12px;border-radius:12px;border:1.5px solid #E2E8F0;background:#FFF;cursor:pointer;text-align:left;">
          <span style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:900;color:#1E293B;">
            <span style="font-size:22px;">${m.avatar || '🧒'}</span>
            <span>${m.name}</span>
          </span>
          ${badge}
        </button>`;
      }).join('');

      overlay.innerHTML = `
        <div style="background:#FFFDF7;border:2px solid #DDD6FE;border-radius:20px;max-width:360px;width:100%;padding:18px;box-shadow:0 20px 45px rgba(0,0,0,0.28);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:16px;color:#4C1D95;">👨‍👩‍👧‍👦 選擇要編輯或刪除的成員</strong>
            <button type="button" id="pmm-close" style="border:none;background:#F1F5F9;border-radius:99px;width:28px;height:28px;font-weight:900;cursor:pointer;">✕</button>
          </div>
          <p style="margin:0 0 10px;font-size:12px;color:#64748B;">點擊任意小朋友或輔導員，即可修改資料或刪除多餘成員：</p>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:55vh;overflow-y:auto;">${rowsHtml}</div>
        </div>
      `;

      document.body.appendChild(overlay);
      const close = (val) => { overlay.remove(); resolve(val); };
      overlay.querySelector('#pmm-close').onclick = () => close(null);
      overlay.onclick = (e) => { if (e.target === overlay) close(null); };
      overlay.querySelectorAll('[data-pick-mid]').forEach(btn => {
        btn.onclick = () => close(btn.dataset.pickMid);
      });
    });
  }

  async function editCurrentMember(targetMemberId) {
    const ok = await verifyParentForMemberChange('編輯或刪除家庭成員');
    if (!ok) return null;
    const list = getMembers();
    if (list.length === 0) return null;

    let chosenId = targetMemberId;
    if (!chosenId) {
      if (list.length === 1) {
        chosenId = list[0].id;
      } else {
        chosenId = await pickMemberToManage(list);
        if (!chosenId) return null;
      }
    }

    const idx = list.findIndex(m => m.id === chosenId);
    if (idx === -1) return null;
    const targetMember = list[idx];

    const res = await CustomUI.showMemberEditor({ isEdit: true, member: targetMember, canDelete: list.length > 1 });
    if (!res) return null;

    if (res.action === 'delete') {
      list.splice(idx, 1);
      saveMembers(list);
      if (localStorage.getItem(ACTIVE_TUTOR_KEY) === targetMember.id) {
        const nextTutor = list.find(m => m.canTutor);
        localStorage.setItem(ACTIVE_TUTOR_KEY, nextTutor ? nextTutor.id : '');
      }
      CustomUI.showToast(`🗑️ 已刪除成員：${targetMember.avatar || ''} ${targetMember.name}`);
      const nextLearner = list.find(m => !m.canTutor) || list.at(0);
      return nextLearner ? setActiveMember(nextLearner.id) : null;
    }

    if (res.action === 'save') {
      list[idx] = { ...list[idx], name: res.name, avatar: res.avatar, canTutor: res.canTutor, pin: res.pin || '' };
      saveMembers(list);
      CustomUI.showToast(`✅ 已更新：${res.avatar} ${res.name}`);
      return list[idx];
    }
    return null;
  }


  // 小朋友自助設定/修改/取消自己的專屬密碼（無需家長密碼；若已設密碼則需輸入舊密碼驗證）
  function openSelfPinManager() {
    const cur = getActiveMember();
    if (!cur) return;
    document.getElementById('modal-kid-self-pin')?.remove();

    const oldPin = String(cur.pin || '').trim();
    const hasOldPin = /^\d{4,6}$/.test(oldPin);

    const overlay = document.createElement('div');
    overlay.id = 'modal-kid-self-pin';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100999;background:rgba(15,23,42,0.65);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;';

    overlay.innerHTML = `
      <div style="background:#FFF;border:2.5px solid #8B5CF6;border-radius:20px;max-width:350px;width:100%;padding:20px 18px;box-shadow:0 20px 45px rgba(91,33,182,0.28);text-align:center;">
        <div style="font-size:36px;margin-bottom:4px;">${cur.avatar || '🧒'}🔐</div>
        <h3 style="margin:0 0 6px;font-size:17px;font-weight:900;color:#4C1D95;">【${cur.name}】的專屬密碼設定</h3>
        <p style="margin:0 0 12px;font-size:12px;color:#64748B;line-height:1.45;">
          設定 4～6 位數字密碼保護自己的金幣與進度<br>
          <span style="font-size:11px;color:#7C3AED;">（如忘記密碼，可請輔導員在「✏️ 編輯」中清空重置）</span>
        </p>
        ${hasOldPin ? `
          <div style="text-align:left;margin-bottom:8px;">
            <label style="display:block;font-size:11px;font-weight:800;color:#475569;margin-bottom:3px;">1. 請先輸入目前舊密碼：</label>
            <input id="ksp-old" type="tel" inputmode="numeric" maxlength="6" placeholder="輸入舊密碼" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1.5px solid #CBD5E1;font-size:16px;font-weight:900;text-align:center;letter-spacing:3px;;-webkit-text-security:disc;text-security:disc;" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true">
          </div>
        ` : ''}
        <div style="text-align:left;margin-bottom:8px;">
          <label style="display:block;font-size:11px;font-weight:800;color:#475569;margin-bottom:3px;">${hasOldPin ? '2. 輸入新密碼（留空則取消密碼）：' : '請輸入新密碼（4～6 位數字）：'}</label>
          <div style="position:relative;display:flex;align-items:center;">
            <input id="ksp-new" type="tel" inputmode="numeric" maxlength="6" autocomplete="off" data-lpignore="true" placeholder="${hasOldPin ? '留空＝取消密碼' : '例如：1234'}" style="-webkit-text-security:disc;text-security:disc;width:100%;box-sizing:border-box;padding:8px 38px 8px 10px;border-radius:10px;border:2px solid #8B5CF6;background:#FAF5FF;font-size:16px;font-weight:900;text-align:center;letter-spacing:3px;">
            <button type="button" id="ksp-new-eye" aria-label="顯示或隱藏密碼" style="position:absolute;right:8px;border:none;background:transparent;font-size:16px;cursor:pointer;padding:2px 4px;line-height:1;">👁️</button>
          </div>
        </div>
        <div id="ksp-err" style="min-height:18px;font-size:12px;font-weight:800;color:#DC2626;margin-bottom:8px;"></div>
        <div style="display:flex;gap:8px;">
          <button type="button" id="ksp-cancel" style="flex:1;padding:9px;border-radius:11px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px;font-weight:800;cursor:pointer;">取消</button>
          <button type="button" id="ksp-save" style="flex:1;padding:9px;border-radius:11px;border:none;background:#7C3AED;color:#FFF;font-size:13px;font-weight:900;cursor:pointer;">💾 儲存設定</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    const oldInp = overlay.querySelector('#ksp-old');
    const newInp = overlay.querySelector('#ksp-new');
    const eyeBtn = overlay.querySelector('#ksp-new-eye');
    if (eyeBtn && newInp) {
      let shown = false;
      eyeBtn.onclick = () => {
        shown = !shown;
        newInp.style.webkitTextSecurity = shown ? 'none' : 'disc';
        newInp.style.textSecurity = shown ? 'none' : 'disc';
        eyeBtn.textContent = shown ? '🙈' : '👁️';
      };
    }
    const errEl = overlay.querySelector('#ksp-err');
    setTimeout(() => (oldInp || newInp)?.focus(), 40);

    const close = () => overlay.remove();
    overlay.querySelector('#ksp-cancel').onclick = close;
    overlay.onclick = (e) => { if (e.target === overlay) close(); };

    overlay.querySelector('#ksp-save').onclick = () => {
      if (hasOldPin) {
        const vOld = (oldInp?.value || '').trim();
        if (vOld !== oldPin) {
          errEl.textContent = '❌ 舊密碼不正確（忘記請找輔導員清空重置）';
          if (oldInp) { oldInp.value = ''; oldInp.focus(); }
          return;
        }
      }
      const vNew = (newInp?.value || '').trim();
      if (vNew !== '' && !/^\d{4,6}$/.test(vNew)) {
        errEl.textContent = '❌ 密碼必須為 4～6 位純數字（或留空取消）';
        newInp?.focus();
        return;
      }
      updateActiveMemberPrefs({ pin: vNew });
      close();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(vNew ? `🔐 【${cur.name}】已設定專屬密碼！` : `🔓 【${cur.name}】已取消密碼（恢復免密）`);
      }
      if (typeof renderFamilyBar === 'function') renderFamilyBar();
      syncSelfPinButtonLabel();
    };
  }

  function syncSelfPinButtonLabel() {
    const btn = document.getElementById('btn-kid-self-pin');
    if (!btn) return;
    const cur = getActiveMember();
    const hasPin = cur && /^\d{4,6}$/.test(String(cur.pin || '').trim());
    btn.textContent = hasPin ? '🔐 改密碼' : '🔐 設密碼';
  }

  
  // 鎖定並退出當前學習小朋友帳號，寫入持久化鎖定狀態（支援家長密碼一鍵進入）
  function logoutCurrentMember(isRestore = false) {
    try { localStorage.setItem(LOCKED_OUT_KEY, '1'); } catch {}
    const cur = getActiveMember();
    const list = getMembers();
    const learners = list.filter(m => !m.canTutor);
    const tutors = list.filter(m => m.canTutor);
    const hasCurPin = cur && /^\d{4,6}$/.test(String(cur.pin || '').trim());

    document.getElementById('modal-member-lock-screen')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'modal-member-lock-screen';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100990;background:linear-gradient(135deg,#EEF2FF 0%,#FEF3C7 100%);display:flex;align-items:center;justify-content:center;padding:18px;overflow-y:auto;';

    const kidCardsHtml = (learners.length ? learners : list).map(m => {
      const mHasPin = /^\d{4,6}$/.test(String(m.pin || '').trim());
      return `<button type="button" data-unlock-mid="${m.id}" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:15px 10px;border-radius:18px;border:2px solid ${mHasPin ? '#C4B5FD' : '#FDE68A'};background:#FFF;box-shadow:0 8px 20px rgba(15,23,42,0.08);cursor:pointer;transition:transform .12s;">
        <span style="font-size:38px;line-height:1;">${m.avatar || '🧒'}</span>
        <span style="font-size:15px;font-weight:900;color:#1E293B;">${m.name}</span>
        <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:${mHasPin ? '#F5F3FF' : '#FEF3C7'};color:${mHasPin ? '#6D28D9' : '#B45309'};">
          ${mHasPin ? '🔒 需密碼進入' : '✨ 免密直接進入'}
        </span>
      </button>`;
    }).join('');

    const tutorRowHtml = tutors.length ? `
      <div style="margin-top:6px;padding-top:12px;border-top:1px dashed #E2E8F0;">
        <div style="font-size:11px;font-weight:800;color:#92400E;margin-bottom:8px;">👨‍👩‍👧 家長／輔導員通道（需家長密碼驗證）</div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-bottom:8px;">
          ${tutors.map(t => `
            <button type="button" data-unlock-tutor="${t.id}" style="display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1.5px solid #F59E0B;background:#FFFBEB;color:#92400E;font-size:13px;font-weight:900;cursor:pointer;">
              <span>${t.avatar || '👩'}</span>
              <span>${t.name}</span>
              <span style="font-size:11px;opacity:0.85;">🛡️</span>
            </button>
          `).join('')}
        </div>
      </div>
    ` : '';

    overlay.innerHTML = `
      <div style="background:rgba(255,255,255,0.96);border:2.5px solid #DDD6FE;border-radius:26px;max-width:440px;width:100%;padding:22px 18px;box-shadow:0 24px 60px rgba(76,29,149,0.18);text-align:center;">
        <div style="font-size:36px;margin-bottom:4px;">👋📚</div>
        <h2 style="margin:0 0 6px;font-size:20px;font-weight:900;color:#4C1D95;">誰要開始閱讀呢？</h2>
        <p style="margin:0 0 14px;font-size:13px;color:#64748B;">
          ${cur ? `已安全退出【${cur.name}】的帳號${hasCurPin ? '（已鎖定保護）' : ''}` : '請點選自己的頭像開始閱讀'}
        </p>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:11px;margin-bottom:10px;">
          ${kidCardsHtml}
        </div>
        ${tutorRowHtml}
        <button type="button" id="btn-lock-parent-bypass" style="width:100%;margin-top:6px;padding:10px 14px;border-radius:14px;border:1.5px solid #F59E0B;background:linear-gradient(135deg,#FEF3C7,#FDE68A);color:#78350F;font-size:13px;font-weight:900;cursor:pointer;">
          🛡️ 家長密碼一鍵進入（管理／陪讀）
        </button>
      </div>
    `;

    document.body.appendChild(overlay);
    if (!isRestore && typeof CustomUI !== 'undefined' && CustomUI.showToast && cur) {
      CustomUI.showToast(`🚪 已退出【${cur.name}】的帳號`);
    }

    // 1. 點擊小朋友頭像
    overlay.querySelectorAll('[data-unlock-mid]').forEach(btn => {
      btn.onclick = () => {
        const targetId = btn.dataset.unlockMid;
        const target = list.find(x => x.id === targetId);
        if (!target) return;
        const targetPin = String(target.pin || '').trim();
        const hasPin = /^\d{4,6}$/.test(targetPin);

        if (hasPin) {
          promptMemberPinUnlock(target, () => {
            applyMemberSwitchDirect(targetId, list, target);
            overlay.remove();
            if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
              CustomUI.showToast(`🔓 歡迎回來，${target.avatar || ''} ${target.name}！`);
            }
            setTimeout(() => location.reload(), 200);
          });
        } else {
          applyMemberSwitchDirect(targetId, list, target);
          overlay.remove();
          if (typeof window.switchFamilyMember === 'function') {
            window.switchFamilyMember(targetId);
          } else {
            location.reload();
          }
        }
      };
    });

    // 2. 點擊輔導員頭像或「🛡️ 家長密碼一鍵進入」：驗證家長密碼後立即解除鎖定進入
    const handleParentEnter = async (tutorId) => {
      const ok = await verifyParentForMemberChange('家長解鎖進入閱讀器');
      if (!ok) return;
      try { localStorage.removeItem(LOCKED_OUT_KEY); } catch {}
      if (tutorId) {
        localStorage.setItem(ACTIVE_TUTOR_KEY, tutorId);
      }
      overlay.remove();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast('🛡️ 家長已驗證解鎖進入！');
      }
      setTimeout(() => location.reload(), 180);
    };

    overlay.querySelectorAll('[data-unlock-tutor]').forEach(btn => {
      btn.onclick = () => handleParentEnter(btn.dataset.unlockTutor);
    });

    const bypassBtn = overlay.querySelector('#btn-lock-parent-bypass');
    if (bypassBtn) {
      bypassBtn.onclick = () => handleParentEnter(null);
    }
  }

  if (typeof window !== 'undefined') {
    const restoreLockIfNeeded = () => {
      try {
        if (localStorage.getItem(LOCKED_OUT_KEY) === '1' && !document.getElementById('modal-member-lock-screen')) {
          logoutCurrentMember(true);
        }
      } catch {}
    };
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', restoreLockIfNeeded);
    } else {
      setTimeout(restoreLockIfNeeded, 0);
    }
    window.addEventListener('load', restoreLockIfNeeded);
  }

  return {
    getDisplayName,
    openSelfPinManager,
    logoutCurrentMember,
    getMembers,
    getActiveMember,
    getActiveTutor,
    setActiveMember,
    updateActiveMemberPrefs,
    addCustomMember,
    editCurrentMember
  };
})();
