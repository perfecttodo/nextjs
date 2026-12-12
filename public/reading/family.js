const FamilyManager = (() => {
  const STORAGE_KEY = 'reading_family_members_v1';
  const ACTIVE_KEY = 'reading_active_member_id';
  const ACTIVE_TUTOR_KEY = 'reading_active_tutor_id';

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

  function setActiveMember(id) {
    const list = getMembers();
    const target = list.find(m => m.id === id);
    if (!target) return getActiveMember();

    // 若點擊的是輔導成員（canTutor），則在「在線陪讀 / 離線」之間切換，同時保持當前學習小朋友在線
    if (target.canTutor && list.some(m => !m.canTutor)) {
      const curTutor = getActiveTutor();
      if (curTutor && curTutor.id === target.id) {
        localStorage.setItem(ACTIVE_TUTOR_KEY, ''); // 再次點擊已選中輔導者 -> 切換為離線
      } else {
        localStorage.setItem(ACTIVE_TUTOR_KEY, target.id);
      }
      return getActiveMember();
    }

    localStorage.setItem(ACTIVE_KEY, id);
    return getActiveMember();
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

  async function addCustomMember() {
    const res = await CustomUI.showMemberEditor({ isEdit: false });
    if (!res || res.action !== 'save') return null;
    const list = getMembers();
    const newMember = {
      id: 'm_' + Date.now(),
      name: res.name,
      avatar: res.avatar,
      canTutor: res.canTutor,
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

  async function editCurrentMember() {
    const list = getMembers();
    // 優先允許從所有成員中選擇或編輯當前學習者/在線輔導者
    const cur = getActiveMember();
    const idx = list.findIndex(m => m.id === cur.id);
    if (idx === -1) return null;

    const res = await CustomUI.showMemberEditor({ isEdit: true, member: cur, canDelete: list.length > 1 });
    if (!res) return null;

    if (res.action === 'delete') {
      list.splice(idx, 1);
      saveMembers(list);
      CustomUI.showToast(`🗑️ 已刪除成員：${cur.name}`);
      const nextMember = list.at(0) || getMembers().at(0);
      return nextMember ? setActiveMember(nextMember.id) : null;
    }

    if (res.action === 'save') {
      list[idx] = { ...list[idx], name: res.name, avatar: res.avatar, canTutor: res.canTutor };
      saveMembers(list);
      CustomUI.showToast(`✅ 已更新：${res.avatar} ${res.name}`);
      return list[idx];
    }
    return null;
  }

  return {
    getDisplayName,
    getMembers,
    getActiveMember,
    getActiveTutor,
    setActiveMember,
    updateActiveMemberPrefs,
    addCustomMember,
    editCurrentMember
  };
})();
