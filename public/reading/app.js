const btnFontSize = document.getElementById('btn-font-size');
const FONT_SIZES = [
  { scale: 1.0, zh_hant: '🔠 標準', zh_hans: '🔠 标准', en: '🔠 Normal' },
  { scale: 1.25, zh_hant: '🔠 大字', zh_hans: '🔠 大字', en: '🔠 Large' },
  { scale: 1.5, zh_hant: '🔠 特大', zh_hans: '🔠 特大', en: '🔠 Extra Large' },
  { scale: 0.85, zh_hant: '🔠 適中', zh_hans: '🔠 适中', en: '🔠 Compact' }
];
let fontSizeIdx = Number(localStorage.getItem('reading_fontSizeIdx')) || 0;
let tapToJump = localStorage.getItem('reading_tapToJump') === 'true';
let readAlongMode = localStorage.getItem('reading_readAlongMode') || 'timed';
let lastKidBlob = null, lastKidTimings = {};
const LEVEL_LIST_API = (lvl) => `./stories/level_${lvl}.json`;
const levelStoriesCache = {};
const DETAIL_API = (id) => `./stories/${id}.json`;

let allStories = [], currentStory = null;
let ttsAudioEl = new Audio(), rafId = null, wakeLock = null;
let isReadingAlong = false, recognition = null, mediaRecorder = null, audioChunks = [], readCursor = 0;

// 語音偏好：hk(粵語) / tw(國語) / cn(普通話) / en(English)
const VOICE_PREFS = [
  { id: 'hk', label: '🗣️ 粵語' },
  { id: 'tw', label: '🗣️ 國語' },
  { id: 'cn', label: '🗣️ 普通話' },
  { id: 'en', label: '🗣️ English' }
];
// 字形偏好：hk(港澳繁體) / tw(台灣繁體) / cn(簡體中文)
const SCRIPT_PREFS = [
  { id: 'hk', label: '🔤 港澳繁', fullLabel: '🔤 港澳繁體' },
  { id: 'tw', label: '🔤 台灣繁', fullLabel: '🔤 台灣繁體' },
  { id: 'cn', label: '🔤 简体', fullLabel: '🔤 简体中文' }
];
const SPEEDS = [
  { rate: 1.0, label: '🐇 1.0x' },
  { rate: 0.8, label: '🐢 0.8x' },
  { rate: 0.7, label: '🐌 0.7x' },
  { rate: 0.5, label: '🦥 0.5x' },
  { rate: 1.2, label: '🚀 1.2x' }
];
const REPEAT_MODES = [
  { id: 'none', label: '⏹️ 單篇' },
  { id: 'single', label: '🔂 單篇循環' },
  { id: 'list', label: '🔁 連續循環' },
  { id: 'random', label: '🔀 隨機循環' }
];

let voiceIdx = Number(localStorage.getItem('reading_voiceIdx')) || 0;
let scriptIdx = Number(localStorage.getItem('reading_scriptIdx')) || 0;
let speedIdx = Number(localStorage.getItem('reading_speedIdx')) || 0;
let playMode = localStorage.getItem('reading_playMode') || 'exact';
let repeatIdx = Number(localStorage.getItem('reading_repeatIdx')) || 0;

const viewList = document.getElementById('view-list');
const viewReader = document.getElementById('view-reader');
const storyGrid = document.getElementById('story-grid');
const storyContent = document.getElementById('story-content');
const btnPlayTts = document.getElementById('btn-play-tts');
const btnReadAlong = document.getElementById('btn-read-along');
const btnSpeed = document.getElementById('btn-speed');
const btnMode = document.getElementById('btn-mode');
const btnRepeat = document.getElementById('btn-repeat');
let useParentVoice = localStorage.getItem('reading_useParentVoice') === 'true';
let storyParentRecs = [];
let selectedParentRecIdx = 0;

const btnParentRec = document.getElementById('btn-parent-rec');
const btnParentPlay = document.getElementById('btn-parent-play');
const modalPreview = document.getElementById('modal-preview');
const previewAudio = document.getElementById('preview-audio');
const previewLabelInput = document.getElementById('preview-label-input');
const modalManager = document.getElementById('modal-manager');
const managerList = document.getElementById('manager-list');

function updateParentButtonsUI() {
  const hasRec = storyParentRecs.length > 0;
  btnParentPlay.style.display = hasRec ? 'inline-block' : 'none';
  const rowP = document.getElementById('row-parent-play'); if (rowP) rowP.style.display = hasRec ? 'flex' : 'none';
  if (!hasRec) useParentVoice = false;
  const curRec = storyParentRecs[selectedParentRecIdx];
  const timeTag = curRec ? new Date(curRec.createdAt).toLocaleTimeString('zh-HK', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  if (useParentVoice && curRec) {
    btnParentPlay.textContent = `👨‍👩‍👧 ${curRec.label} ${timeTag}(開)`;
    btnParentPlay.style.background = '#F59E0B';
    btnParentPlay.style.color = '#FFF';
  } else {
    btnParentPlay.textContent = hasRec ? `👨‍👩‍👧 ${curRec.label} ${timeTag}` : '👨‍👩‍👧 陪讀聲';
    btnParentPlay.style.background = '#FEF3C7';
    btnParentPlay.style.color = '#B45309';
  }
  updateHeaderStatusPill();
  applyUiLanguage();
  if (typeof applyFontSize === 'function') applyFontSize();
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
}

// 點擊「👨‍👩‍👧 父母聲」：在「關閉 -> 錄音1 -> 錄音2...」之間循環切換
btnParentPlay.addEventListener('click', async () => {
  if (storyParentRecs.length === 0) return;
  if (!useParentVoice) {
    useParentVoice = true;
    selectedParentRecIdx = 0;
  } else if (selectedParentRecIdx + 1 < storyParentRecs.length) {
    selectedParentRecIdx++;
  } else {
    useParentVoice = false;
  }
  localStorage.setItem('reading_useParentVoice', useParentVoice);
  if (useParentVoice) await ParentVoice.activateRecord(storyParentRecs[selectedParentRecIdx]);
  updateParentButtonsUI();
  applyTrackToReader(false);
});


function setRecordingLock(mode) {
  // mode: 'parent' (父母錄音中) | 'kid' (小朋友跟讀中) | 'none' (解除鎖定)
  const lockIdsForParent = ['btn-back', 'btn-open-settings', 'btn-parent-play', 'btn-reader-voice', 'btn-reader-script', 'btn-repeat', 'btn-read-mode', 'btn-tap-jump', 'btn-mode', 'btn-speed', 'btn-play-tts', 'btn-read-along'];
  const lockIdsForKid = ['btn-parent-rec', 'btn-parent-play', 'btn-reader-voice', 'btn-reader-script', 'btn-repeat', 'btn-read-mode', 'btn-tap-jump', 'btn-mode', 'btn-speed', 'btn-play-tts'];

  const allIds = Array.from(new Set([...lockIdsForParent, ...lockIdsForKid]));
  allIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = false;
  });

  if (mode === 'parent') {
    lockIdsForParent.forEach(id => { const el = document.getElementById(id); if (el) el.disabled = true; });
  } else if (mode === 'kid') {
    lockIdsForKid.forEach(id => { const el = document.getElementById(id); if (el) el.disabled = true; });
  }
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
}

btnParentRec.addEventListener('click', () => {
  modalSettings.classList.add('hidden');
  if (ParentVoice.isRecording()) { ParentVoice.stopGuidedRecording(); return; }
  stopTtsPlayback(); stopReadAlong(); clearHighlight(); requestWakeLock(); setRecordingLock('parent');
  const vPref = VOICE_PREFS[voiceIdx];
  ParentVoice.startGuidedRecording({
    storyId: currentStory.id,
    storyTitle: getDisplayTitle(currentStory),
    langId: vPref.id,
    langLabel: vPref.label.replace('🗣️ ', ''),
    tokens: getCurrentTrack().tokens,
    speedRate: SPEEDS[speedIdx].rate,
    onHighlight: (idx) => highlightToken(idx),
    onPreviewReady: (previewUrl) => {
      setRecordingLock('none'); releaseWakeLock(); clearHighlight();
      previewAudio.src = previewUrl;
      renderQuickTutorTags();
      const curTutor = (FamilyManager.getActiveTutor && FamilyManager.getActiveTutor()) || FamilyManager.getActiveMember();
      const fallbackTutorLabel = VOICE_PREFS.at(voiceIdx).id === 'en' ? `${curTutor.avatar} ${FamilyManager.getDisplayName(curTutor)}'s Voice` : `${curTutor.avatar} ${FamilyManager.getDisplayName(curTutor)}的聲音`;
      previewLabelInput.value = fallbackTutorLabel;
      modalPreview.classList.remove('hidden');
    },
    onCancel: () => { setRecordingLock('none'); releaseWakeLock(); clearHighlight(); }
  });
});

document.getElementById('btn-discard-rec').addEventListener('click', () => {
  previewAudio.pause();
  ParentVoice.discardPending();
  modalPreview.classList.add('hidden');
});

document.getElementById('btn-confirm-save').addEventListener('click', async () => {
  previewAudio.pause();
  if (previewLabelInput.value.trim()) localStorage.setItem('reading_lastTutorRecLabel', previewLabelInput.value.trim());
  const saved = await ParentVoice.confirmSavePending(previewLabelInput.value);
  modalPreview.classList.add('hidden');
  if (saved) {
    useParentVoice = true;
    selectedParentRecIdx = 0;
    localStorage.setItem('reading_useParentVoice', 'true');
    await applyTrackToReader(false);
  }
});

// 父母錄音管理中心邏輯
document.getElementById('btn-open-manager').addEventListener('click', () => {
  
  openManagerModal();
});
modalManager.addEventListener('click', (e) => { if (e.target === modalManager) { managerList.querySelectorAll('audio').forEach(a => a.pause()); modalManager.classList.add('hidden'); } });
document.getElementById('btn-close-manager-bottom').addEventListener('click', () => document.getElementById('btn-close-manager').click());
document.getElementById('btn-close-manager').addEventListener('click', () => {
  managerList.querySelectorAll('audio').forEach(a => a.pause());
  modalManager.classList.add('hidden');
});

async function openManagerModal() {
  modalManager.classList.remove('hidden');
  await renderManagerList();
}

let managerFilterLabel = 'ALL';
async function renderManagerList() {
  if (typeof PluginManager !== 'undefined') PluginManager.notifyHook('onManagerRender');
  
  
  const allList = await ParentVoice.getAllRecordings();
  const filterBar = document.getElementById('manager-filter-bar');
  if (filterBar) {
    const uniqueLabels = Array.from(new Set(allList.map(r => r.label)));
    filterBar.innerHTML = `<button class="btn-mini" style="background:${managerFilterLabel === 'ALL' ? '#F59E0B' : '#F1F5F9'};color:${managerFilterLabel === 'ALL' ? '#fff' : '#334155'};" onclick="setManagerFilter('ALL')">📚 全部 (${allList.length})</button>` +
      uniqueLabels.map(lbl => {
        const cnt = allList.filter(r => r.label === lbl).length;
        const active = managerFilterLabel === lbl;
        return `<button class="btn-mini" style="background:${active ? '#F59E0B' : '#FEF3C7'};color:${active ? '#fff' : '#92400E'};" data-mgr-act="setManagerFilter" data-rec-id="${lbl.replace(/'/g, "\'")}">${lbl} (${cnt})</button>`;
      }).join('');
  }
  const list = managerFilterLabel === 'ALL' ? allList : allList.filter(r => r.label === managerFilterLabel);
  if (list.length === 0) {
    managerList.innerHTML = '<p style="color:#64748B;padding:24px 0;">目前還沒有保存任何錄音喔！<br>打開任一故事點擊「🎤 自己讀」或「🎙️ 開始錄製」即可保存。</p>';
    return;
  }
  const batchBar = document.getElementById('manager-batch-bar');
  if (batchBar) batchBar.style.display = list.length > 0 ? 'flex' : 'none';
  managerList.innerHTML = list.map((rec, idx) => {
    const url = URL.createObjectURL(rec.blob);
    const dateStr = new Date(rec.createdAt).toLocaleString('zh-HK', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    const ext = (rec.blob && rec.blob.type && rec.blob.type.includes('mp4')) ? 'm4a' : 'webm';
    return `
      <div class="rec-item">
        <div class="rec-item-header">
          <label class="rec-item-title" style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="rec-batch-chk" value="${rec.id}" onchange="syncBatchDeleteUI()" style="width:19px;height:19px;accent-color:#F59E0B;flex-shrink:0;" /><span>#${list.length - idx} 📖 ${rec.storyTitle} · <span style="color:#D97706;">${rec.label}</span></span></label>
          <div class="rec-item-meta">語言：${rec.langLabel} ｜ 時長：<span id="dur-${rec.id}">${getRecEstimatedDuration(rec) || '--:--'}</span> ｜ ${dateStr}</div>
        </div>
        <audio controls playsinline src="${url}" style="width:100%;height:40px;" onloadedmetadata="if(isFinite(this.duration)){const el=document.getElementById('dur-${rec.id}');if(el)el.textContent=formatSecMMSS(this.duration);}"></audio>
        <div class="rec-item-btns">
          <button class="btn-mini" style="background:#FEF3C7;color:#B45309;border:1px solid #F59E0B;" data-mgr-act="playRecInStory" data-rec-id="${rec.id}">▶️ 故事播放</button>
          <a class="btn-mini" style="background:#DCFCE7;color:#15803D;text-decoration:none;display:inline-flex;align-items:center;" href="${url}" download="${rec.storyTitle}_${rec.label}.${ext}">⬇️ 下載</a>
          <button class="btn-mini" style="background:#E0F2FE;color:#0369A1;" onclick="handleRenameRec('${rec.id}', '${rec.label.replace(/'/g, "\'")}')">✏️ 改名</button>
          <button class="btn-mini" style="background:#FEE2E2;color:#B91C1C;" data-mgr-act="handleDeleteRec" data-rec-id="${rec.id}">🗑️ 刪除</button>
        </div>
      </div>`;
  }).join('');
  if (typeof syncBatchDeleteUI === 'function') syncBatchDeleteUI();
}

window.setManagerFilter = async (lbl) => {
  managerFilterLabel = lbl;
  await renderManagerList();
};


window.playRecInStory = async (recId) => {
  
  const allList = await ParentVoice.getAllRecordings();
  const targetRec = allList.find(r => r.id === recId);
  if (!targetRec) return;

  // 1. 關閉錄音庫彈窗並暫停試聽音頻
  managerList.querySelectorAll('audio').forEach(a => a.pause());
  modalManager.classList.add('hidden');

  // 2. 自動切換到該錄音錄製時的語音（如粵語/國語/普通話/英文）
  const vIdx = VOICE_PREFS.findIndex(v => v.id === targetRec.langId);
  if (vIdx !== -1 && vIdx !== voiceIdx) {
    voiceIdx = vIdx;
    localStorage.setItem('reading_voiceIdx', voiceIdx);
    FamilyManager.updateActiveMemberPrefs({ voiceIdx });
    syncPrefButtons();
    renderFamilyBar();
  }

  // 3. 啟用陪讀/家庭錄音模式，並開啟對應的故事書
  useParentVoice = true;
  localStorage.setItem('reading_useParentVoice', 'true');
  await openStory(targetRec.storyId, false);

  // 4. 精準定位到這一筆錄音（即使同一個人錄了多次也能選中對應那一筆）并開始同步高亮播放
  const foundIdx = storyParentRecs.findIndex(r => r.id === recId);
  if (foundIdx !== -1) {
    selectedParentRecIdx = foundIdx;
    await ParentVoice.activateRecord(storyParentRecs[foundIdx]);
    updateParentButtonsUI();
    ttsAudioEl.src = storyParentRecs[foundIdx].url;
    applyCurrentPlaybackRate();
    ttsAudioEl.load();
  }

  // 保持待播就緒狀態，讓底部按鈕明確顯示「🎧 聽XX講故事」，由用戶點擊開始播放
  stopTtsPlayback();
  clearHighlight();
  const playLbl = btnPlayTts.querySelector('.label');
  if (playLbl) playLbl.textContent = getListenButtonLabel();
};

window.handleRenameRec = async (id, oldName) => {
  const nextName = await CustomUI.showPrompt({ title: '✏️ 修改錄音名稱', desc: '請輸入新的錄音標籤名稱：', defaultValue: oldName, okText: '保存' });
  if (nextName && nextName.trim()) {
    await ParentVoice.renameRecording(id, nextName.trim());
    await renderManagerList();
    CustomUI.showToast('✅ 錄音名稱已更新');
  }
};

window.handleDeleteRec = async (id) => {
  const ok = await CustomUI.showConfirm({ title: '🗑️ 刪除錄音', desc: '確定要刪除這段錄音嗎？刪除後無法恢復喔。', okText: '確定刪除', isDanger: true });
  if (ok) {
    await ParentVoice.deleteRecording(id);
    await renderManagerList();
    CustomUI.showToast('🗑️ 錄音已刪除');
  }
};

const recordPanel = document.getElementById('record-panel');
const recordedAudioEl = document.getElementById('recorded-audio');


const modalSettings = document.getElementById('modal-settings');
document.getElementById('btn-open-settings').addEventListener('click', () => modalSettings.classList.remove('hidden'));
document.getElementById('btn-close-settings').addEventListener('click', () => modalSettings.classList.add('hidden'));
modalSettings.addEventListener('click', (e) => { if (e.target === modalSettings) modalSettings.classList.add('hidden'); });
document.getElementById('btn-stop-rec-inline').addEventListener('click', () => ParentVoice.stopGuidedRecording());

function updateHeaderStatusPill() {
  const pill = document.getElementById('header-status-pill');
  if (!pill) return;
  const vName = VOICE_PREFS.at(voiceIdx).label.replace('🗣️ ', '');
  const spName = SPEEDS.at(speedIdx).rate + 'x';
  const curRec = storyParentRecs.at(selectedParentRecIdx);
  const pTag = (useParentVoice && curRec) ? ` · 👨‍👩‍👧${curRec.label}` : '';
  pill.textContent = `${vName} · ${spName}${pTag}`;
}



const QUICK_PAIRS = [
  ['q-voice', 'btn-reader-voice'],
  ['q-speed', 'btn-speed'],
  ['q-font', 'btn-font-size'],
  ['q-repeat', 'btn-repeat'],
  ['q-parent', 'btn-parent-play']
];

QUICK_PAIRS.forEach(([qId, targetId]) => {
  const qBtn = document.getElementById(qId);
  const tBtn = document.getElementById(targetId);
  if (qBtn && tBtn) {
    qBtn.addEventListener('click', () => tBtn.click());
  }
});

function syncQuickButtonsState() {
  QUICK_PAIRS.forEach(([qId, targetId]) => {
    const qBtn = document.getElementById(qId);
    const tBtn = document.getElementById(targetId);
    if (!qBtn || !tBtn) return;
    qBtn.textContent = tBtn.textContent;
    qBtn.disabled = tBtn.disabled;
    if (qId === 'q-parent') {
      const hasRec = storyParentRecs.length > 0;
      qBtn.style.setProperty('display', hasRec ? '' : 'none', hasRec ? '' : 'important');
      qBtn.style.background = tBtn.style.background;
      qBtn.style.color = tBtn.style.color;
    }
  });
}


function getListenButtonLabel() {
  if (!ttsAudioEl.paused) return tUI('pause');
  const curRec = storyParentRecs.at(selectedParentRecIdx);
  if (useParentVoice && curRec && curRec.label) {
    const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
    const sId = SCRIPT_PREFS.at(scriptIdx).id;
    let speaker = curRec.label
      .replace(/的聲音|的声音|的朗讀|的朗读|'s Voice|'s Reading/gi, '')
      .trim();
    if (speaker.length > 8) speaker = speaker.slice(0, 8) + '…';
    if (isEn) return `Listen to ${speaker}`;
    return sId === 'cn' ? `听${speaker}讲故事` : `聽${speaker}講故事`;
  }
  return tUI('listen');
}


function formatSecMMSS(sec) {
  if (!isFinite(sec) || isNaN(sec) || sec < 0) return '00:00';
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function getRecEstimatedDuration(rec) {
  if (rec && rec.timings) {
    const vals = Object.values(rec.timings);
    if (vals.length > 0) {
      const maxEnd = Math.max(...vals.map(pair => Number(pair.at(1)) || 0));
      if (maxEnd > 0) return formatSecMMSS(maxEnd);
    }
  }
  return '';
}



let watermarkEnabled = localStorage.getItem('reading_watermark') === 'true';

function ensureWatermarkLoaded(enable) {
  if (enable) {
    if (typeof WatermarkPlugin !== 'undefined') {
      WatermarkPlugin.mount();
      return;
    }
    if (!document.querySelector('script[data-wm-plugin]')) {
      const s = document.createElement('script');
      s.src = './watermark_plugin.js?v=2';
      s.dataset.wmPlugin = '1';
      document.head.appendChild(s);
    }
  } else if (typeof WatermarkPlugin !== 'undefined') {
    WatermarkPlugin.unmount();
  }
}

function syncWatermarkUI() {
  const btn = document.getElementById('btn-watermark');
  const lbl = document.getElementById('lbl-watermark');
  if (lbl) lbl.textContent = tUI('lblWatermark');
  if (!btn) return;
  btn.textContent = watermarkEnabled ? tUI('sfxOn').replace('🔊 ', '') : tUI('sfxOff').replace('🔇 ', '');
  btn.style.background = watermarkEnabled ? '#0284C7' : '#F1F5F9';
  btn.style.color = watermarkEnabled ? '#FFF' : '#64748B';
}

document.getElementById('btn-watermark')?.addEventListener('click', () => {
  watermarkEnabled = !watermarkEnabled;
  localStorage.setItem('reading_watermark', watermarkEnabled);
  ensureWatermarkLoaded(watermarkEnabled);
  syncWatermarkUI();
});

// 頁面初始化時，僅當使用者先前已開啟浮水印才載入檔案


function syncSoundFxUI() {
  const btn = document.getElementById('btn-sound-fx');
  const lbl = document.getElementById('lbl-sound-fx');
  if (lbl) lbl.textContent = tUI('lblSoundFx');
  if (!btn || typeof SoundFX === 'undefined') return;
  const on = SoundFX.isEnabled();
  btn.textContent = on ? tUI('sfxOn') : tUI('sfxOff');
  btn.style.background = on ? '#0284C7' : '#F1F5F9';
  btn.style.color = on ? '#FFF' : '#64748B';
}
document.getElementById('btn-sound-fx')?.addEventListener('click', () => {
  if (typeof SoundFX !== 'undefined') SoundFX.toggle();
  syncSoundFxUI();
});

if (typeof PluginManager !== 'undefined') {
  PluginManager.registerMeta({ id: 'story_progression', defaultEnabled: true, src: './plugins/story_progression.js?v=42', titles: { hk: '🔒 故事順序闖關解鎖', tw: '🔒 故事順序闖關解鎖', cn: '🔒 故事顺序闯关解锁', en: '🔒 Sequential Story Unlock' }, descs: { hk: '完成前一個故事後才解鎖下一個（支持按孩子獨立記錄進度）', tw: '完成前一個故事後才解鎖下一個（支持按孩子獨立記錄進度）', cn: '完成前一个故事后才解锁下一个（支持按孩子独立记录进度）', en: 'Unlock stories sequentially after completing the previous one' } });
  PluginManager.registerMeta({ id: 'attempt_quota', src: './plugins/attempt_quota.js?v=10', titles: { hk: '🎯 學習次數上限與達標鎖定', tw: '🎯 學習次數上限與達標鎖定', cn: '🎯 学习次数上限与达标锁定', en: '🎯 Practice Attempt Limit' }, descs: { hk: '限制自己讀與測驗次數，達標後自動顯示已完成', tw: '限制自己讀與測驗次數，達標後自動顯示已完成', cn: '限制自己读与测验次数，达标后自动显示已完成', en: 'Limit Read Along & Quiz attempts and mark Done' } });
  PluginManager.registerMeta({ id: 'obs_cam_recorder', src: './plugins/obs_cam_recorder.js?v=3', titles: { hk: '📹 攝像頭浮窗與 OBS 自動錄製', tw: '📹 攝像頭浮窗與 OBS 自動錄製', cn: '📹 摄像头浮窗与 OBS 自动录制', en: '📹 Camera PiP & OBS Auto-Record' }, descs: { hk: '右下角可拖放攝像頭預覽，自己讀或測驗時自動啟動 OBS 錄製並以用戶名+故事名保存', tw: '右下角可拖放攝像頭預覽，自己讀或測驗時自動啟動 OBS 錄製並以用戶名+故事名保存', cn: '右下角可拖放摄像头预览，自己读或测验时自动启动 OBS 录制并以用户名+故事名保存', en: 'Draggable PiP camera + auto OBS recording named User_Story' } });
      PluginManager.registerMeta({ id: 'quiz_fill_blank', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_fill_blank.js?v=5', titles: { hk: '🔤 詞彙填空測驗', tw: '🔤 詞彙填空測驗', cn: '🔤 词汇填空测验', en: '🔤 Vocabulary Fill-in Quiz' }, descs: { hk: '測驗子插件：根據故事內容進行詞彙填空與提示練習', tw: '測驗子插件：根據故事內容進行詞彙填空與提示練習', cn: '测验子插件：根据故事内容进行词汇填空与提示练习', en: 'Quiz Sub-Plugin: story vocabulary fill-in-the-blank' } });
  PluginManager.registerMeta({ id: 'handwriting_practice', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/handwriting_practice.js?v=6', titles: { hk: '✍️ 漢字筆順手寫練習', tw: '✍️ 漢字筆順手寫練習', cn: '✍️ 汉字笔顺手写练习', en: '✍️ Chinese Stroke Handwriting' }, descs: { hk: '作為測驗的第 2 個必過關卡，按正確筆順手寫本篇核心生字後才算過關', tw: '作為測驗的第 2 個必過關卡，按正確筆順手寫本篇核心生字後才算過關', cn: '作为测验的第 2 个必过关卡，按正确笔顺手写本篇核心生字后才算过关', en: 'Step 2 of Story Quiz: write story characters in correct stroke order' } });
    PluginManager.registerMeta({ id: 'quiz_audio_match', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_audio_match.js?v=1', titles: { hk: '🎧 聽音辨字詞測驗', tw: '🎧 聽音辨字詞測驗', cn: '🎧 听音辨字词测验', en: '🎧 Audio Word Match' }, descs: { hk: '測驗子插件：聆聽標準讀音並從四個故事字詞中選出正確答案', tw: '測驗子插件：聆聽標準讀音並從四個故事字詞中選出正確答案', cn: '测验子插件：聆听标准读音并从四个故事字词中选出正确答案', en: 'Quiz Sub-Plugin: listen and match the spoken word' } });
  PluginManager.registerMeta({ id: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_exam.js?v=43', titles: { hk: '📝 故事綜合測驗（總控）', tw: '📝 故事綜合測驗（總控）', cn: '📝 故事综合测验（总控）', en: '📝 Story Quiz Hub (Master)' }, descs: { hk: '開啟閱讀後的綜合測驗關卡，統一管理下方各項測驗子插件與成績記錄', tw: '開啟閱讀後的綜合測驗關卡，統一管理下方各項測驗子插件與成績記錄', cn: '开启阅读后的综合测验关卡，统一管理下方各项测验子插件与成绩记录', en: 'Master switch for post-reading quizzes, sub-modules & score center' } });
}

function applyUiLanguage() {
  if (typeof syncSoundFxUI === 'function') syncSoundFxUI();
  if (typeof PluginManager !== 'undefined') { PluginManager.renderSettingsSection(); PluginManager.notifyHook('onLangChange'); }
  const setTxt = (sel, txt) => { const el = document.querySelector(sel); if (el) el.textContent = txt; };
  setTxt('#view-list .top-bar h1', tUI('appTitle'));
  setTxt('#btn-open-guide', tUI('guideBtn')); setTxt('#modal-guide h3', tUI('guideTitle')); setTxt('#modal-guide .btn-manager-bottom-close', tUI('guideBtnStart')); if (typeof renderGuideModalContent === 'function') renderGuideModalContent(); setTxt('#btn-open-manager', tUI('recLibrary'));
  if (typeof renderFamilyBar === 'function') renderFamilyBar();
  if (typeof updateHeaderStatusPill === 'function') updateHeaderStatusPill();
  setTxt('#btn-back', tUI('back'));
  const catBtn = document.getElementById('btn-open-catalog');
  if (catBtn) { const vId = VOICE_PREFS.at(voiceIdx).id; const sId = SCRIPT_PREFS.at(scriptIdx).id; catBtn.textContent = vId === 'en' ? '📚 List' : (sId === 'cn' ? '📚 目录' : '📚 目錄'); }
  setTxt('#btn-open-settings', tUI('settings'));
  const isTapOn = typeof tapToJump !== 'undefined' ? tapToJump : (localStorage.getItem('reading_tapToJump') === 'true');
  setTxt('#btn-tap-jump', isTapOn ? tUI('tapJumpOn') : tUI('tapJumpOff'));
  setTxt('#btn-play-tts .label', getListenButtonLabel());
  setTxt('#btn-read-along .label', isReadingAlong ? tUI('finishRead') : tUI('readAlong'));

  setTxt('#modal-settings h3', tUI('settingsTitle'));
  setTxt('#btn-close-settings', tUI('done'));
  const rows = document.querySelectorAll('#modal-settings .setting-row label');
  const lblKeys = ['lblVoice', 'lblScript', 'lblFontSize', 'lblSpeed', 'lblMode', 'lblRepeat', 'lblReadMode', 'lblSoundFx', 'lblParentPlay', 'lblParentRec'];
  rows.forEach((lbl, idx) => { if (lblKeys.at(idx)) lbl.textContent = tUI(lblKeys.at(idx)); });

  setTxt('#btn-mode', playMode === 'exact' ? tUI('modeExact') : tUI('modeFluent'));
  const repMap = ['repNone', 'repSingle', 'repList', 'repRandom'];
  setTxt('#btn-repeat', tUI(repMap.at(repeatIdx)));
  const curReadMode = typeof readAlongMode !== 'undefined' ? readAlongMode : (localStorage.getItem('reading_readAlongMode') || 'timed');
  setTxt('#btn-read-mode', curReadMode === 'timed' ? tUI('readTimed') : tUI('readSpeech'));
  if (!ParentVoice.isRecording()) setTxt('#btn-parent-rec', tUI('startRec'));

  setTxt('#record-panel span', tUI('kidRecTitle'));
  setTxt('#btn-close-record', tUI('close'));
  setTxt('#btn-loop', recordedAudioEl.loop ? tUI('loopOn') : tUI('loopPlay'));
  const btnSaveDb = document.getElementById('btn-save-kid-db');
  if (btnSaveDb && !btnSaveDb.disabled) btnSaveDb.textContent = tUI('saveToSys');
  setTxt('#btn-download', tUI('download'));

  setTxt('#modal-preview h3', tUI('previewTitle'));
  setTxt('#modal-preview p', tUI('previewDesc'));
  setTxt('#modal-preview label', tUI('previewLabel'));
  setTxt('#btn-discard-rec', tUI('discardRec'));
  setTxt('#btn-confirm-save', tUI('confirmSave'));
  setTxt('#modal-manager h3', tUI('managerTitle'));
  setTxt('#btn-close-manager-bottom', tUI('done'));
}

function syncPrefButtons() {
  const isEnVoice = VOICE_PREFS.at(voiceIdx).id === 'en';
  const scriptBtnEl = document.getElementById('btn-pref-script');
  if (scriptBtnEl) {
    scriptBtnEl.style.display = isEnVoice ? 'none' : '';
    const scriptRow = scriptBtnEl.closest('.setting-row');
    if (scriptRow) scriptRow.style.display = isEnVoice ? 'none' : '';
  }
  document.getElementById('btn-pref-voice').textContent = VOICE_PREFS[voiceIdx].label;
  document.getElementById('btn-pref-script').textContent = SCRIPT_PREFS[scriptIdx].fullLabel;
  document.getElementById('btn-reader-voice').textContent = VOICE_PREFS[voiceIdx].label;
  document.getElementById('btn-reader-script').textContent = SCRIPT_PREFS[scriptIdx].label;
  btnSpeed.textContent = SPEEDS[speedIdx].label;
  btnMode.textContent = playMode === 'exact' ? '🎯 精讀' : '📖 故事';
  btnRepeat.textContent = REPEAT_MODES[repeatIdx].label;
  updateHeaderStatusPill();
  applyUiLanguage();
  if (typeof applyFontSize === 'function') applyFontSize();
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
}
syncPrefButtons();

function cycleVoice() {
  voiceIdx = (voiceIdx + 1) % VOICE_PREFS.length;
  localStorage.setItem('reading_voiceIdx', voiceIdx); FamilyManager.updateActiveMemberPrefs({ voiceIdx }); renderFamilyBar();
  syncPrefButtons();
  if (allStories.length) renderStoryList(allStories);
  if (currentStory && viewReader.classList.contains('active')) applyTrackToReader(false);
}

function cycleScript() {
  scriptIdx = (scriptIdx + 1) % SCRIPT_PREFS.length;
  localStorage.setItem('reading_scriptIdx', scriptIdx); FamilyManager.updateActiveMemberPrefs({ scriptIdx });
  syncPrefButtons();
  if (allStories.length) renderStoryList(allStories);
  if (currentStory && viewReader.classList.contains('active')) {
    updateTitleAndTokensText();
  }
}

document.getElementById('btn-pref-voice').addEventListener('click', cycleVoice);
document.getElementById('btn-reader-voice').addEventListener('click', cycleVoice);
document.getElementById('btn-pref-script').addEventListener('click', cycleScript);
document.getElementById('btn-reader-script').addEventListener('click', cycleScript);


function applyCurrentPlaybackRate() {
  const rate = SPEEDS.at(speedIdx).rate;
  ttsAudioEl.defaultPlaybackRate = rate;
  ttsAudioEl.playbackRate = rate;
}
ttsAudioEl.addEventListener('loadedmetadata', applyCurrentPlaybackRate);
ttsAudioEl.addEventListener('playing', applyCurrentPlaybackRate);



function applyFontSize() {
  const item = FONT_SIZES.at(fontSizeIdx) || FONT_SIZES.at(0);
  document.documentElement.style.setProperty('--story-font-scale', item.scale);
  if (btnFontSize) {
    const langKey = getUiLangKey(VOICE_PREFS.at(voiceIdx).id, SCRIPT_PREFS.at(scriptIdx).id);
    btnFontSize.textContent = item[langKey] || item.zh_hant;
  }
  const lbl = document.getElementById('lbl-font-size');
  if (lbl) lbl.textContent = tUI('lblFontSize');
}
applyFontSize();

if (btnFontSize) {
  btnFontSize.addEventListener('click', () => {
    fontSizeIdx = (fontSizeIdx + 1) % FONT_SIZES.length;
    localStorage.setItem('reading_fontSizeIdx', fontSizeIdx);
    applyFontSize();
    syncQuickButtonsState();
  });
}

btnSpeed.addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  localStorage.setItem('reading_speedIdx', speedIdx);
  syncPrefButtons();
  applyCurrentPlaybackRate();
});

btnMode.addEventListener('click', () => {
  playMode = playMode === 'exact' ? 'fluent' : 'exact';
  localStorage.setItem('reading_playMode', playMode);
  syncPrefButtons();
  if (currentStory) applyTrackToReader(false);
});

btnRepeat.addEventListener('click', () => {
  repeatIdx = (repeatIdx + 1) % REPEAT_MODES.length;
  localStorage.setItem('reading_repeatIdx', repeatIdx);
  syncPrefButtons();
});



/* ==================== 右上角雙角色用戶狀態膠囊與懸浮切換選單 ==================== */
function renderTopRightUserPills() {
  if (typeof FamilyManager === 'undefined') return;
  const learner = FamilyManager.getActiveMember();
  const tutor = FamilyManager.getActiveTutor ? FamilyManager.getActiveTutor() : null;

  const pillHtml = `
    <span style="display:inline-flex;align-items:center;gap:4px;">
      <span>${learner.avatar}</span>
      <span style="max-width:56px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${FamilyManager.getDisplayName(learner)}</span>
    </span>
    ${tutor ? `
      <span style="opacity:0.45;font-weight:normal;">+</span>
      <span style="display:inline-flex;align-items:center;gap:3px;color:#0369A1;">
        <span>${tutor.avatar}</span>
        <span style="max-width:48px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${FamilyManager.getDisplayName(tutor)}</span>
        <span style="width:6px;height:6px;border-radius:50%;background:#10B981;display:inline-block;"></span>
      </span>
    ` : ''}
    <span style="font-size:10px;opacity:0.65;margin-left:1px;">▾</span>
  `;

  // 1. 注入或更新「首頁頂部欄」右上角膠囊
  const listTopBar = document.querySelector('#view-list .top-bar');
  if (listTopBar) {
    let btnL = document.getElementById('top-user-pill-list');
    if (!btnL) {
      btnL = document.createElement('button');
      btnL.id = 'top-user-pill-list';
      btnL.type = 'button';
      btnL.className = 'top-user-pill';
      btnL.style.cssText = 'display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:999px;border:1.5px solid #F59E0B;background:#FFFBEB;color:#78350F;font-size:13px;font-weight:bold;cursor:pointer;box-shadow:0 2px 6px rgba(245,158,11,0.15);margin-left:auto;flex-shrink:0;';
      listTopBar.appendChild(btnL);
    }
    btnL.innerHTML = pillHtml;
  }

  // 2. 注入或更新「故事閱讀頁」右上角雙頭像微膠囊（緊貼閱讀區右上角，不擠佔頂部導覽按鈕）
  const readerView = document.getElementById('view-reader');
  if (readerView) {
    let btnR = document.getElementById('top-user-pill-reader');
    if (!btnR) {
      btnR = document.createElement('button');
      btnR.id = 'top-user-pill-reader';
      btnR.type = 'button';
      btnR.className = 'top-user-pill';
      btnR.style.cssText = 'position:sticky;top:64px;float:right;margin:8px 14px 4px 8px;z-index:85;display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;border:1.5px solid #F59E0B;background:rgba(255,251,235,0.95);color:#78350F;font-size:13px;font-weight:bold;cursor:pointer;box-shadow:0 3px 10px rgba(245,158,11,0.18);';
      const articleEl = document.getElementById('story-content');
      if (articleEl && articleEl.parentElement) {
        articleEl.parentElement.insertBefore(btnR, articleEl);
      } else {
        readerView.appendChild(btnR);
      }
    }
    btnR.innerHTML = pillHtml;
  }
}

function toggleTopUserPopover(anchorBtn) {
  const existing = document.getElementById('top-user-popover');
  if (existing) { existing.remove(); return; }

  const members = FamilyManager.getMembers();
  const activeLearner = FamilyManager.getActiveMember();
  const activeTutor = FamilyManager.getActiveTutor ? FamilyManager.getActiveTutor() : null;
  const learners = members.filter(m => !m.canTutor);
  const tutors = members.filter(m => m.canTutor);

  const pop = document.createElement('div');
  pop.id = 'top-user-popover';
  pop.style.cssText = 'position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,0.25);';

  const rect = anchorBtn.getBoundingClientRect();
  const rightOffset = Math.max(10, window.innerWidth - rect.right);
  const topOffset = Math.min(window.innerHeight - 320, rect.bottom + 8);

  pop.innerHTML = `
    <div id="top-user-popover-card" style="position:fixed;top:${topOffset}px;right:${rightOffset}px;width:290px;max-width:calc(100vw - 20px);background:#fff;border:2px solid #FDE68A;border-radius:18px;padding:14px;box-shadow:0 16px 36px rgba(15,23,42,0.22);text-align:left;">
      <div style="font-size:12px;font-weight:bold;color:#B45309;margin-bottom:6px;">🎓 當前學習小朋友</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
        ${(learners.length ? learners : members).map(m => {
          const on = m.id === activeLearner.id;
          return `<button type="button" data-pop-switch="${m.id}" style="display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border-radius:12px;border:1.5px solid ${on ? '#F59E0B' : '#E2E8F0'};background:${on ? '#FEF3C7' : '#F8FAFC'};color:${on ? '#78350F' : '#475569'};font-size:13px;font-weight:bold;cursor:pointer;">
            <span>${m.avatar}</span><span>${FamilyManager.getDisplayName(m)}</span>${on ? '<span style="color:#D97706;">✓</span>' : ''}
          </button>`;
        }).join('')}
      </div>

      ${tutors.length ? `
        <div style="font-size:12px;font-weight:bold;color:#0369A1;margin-bottom:6px;">👨‍👩‍👧 同時在線輔導（點擊可切換/離線）</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
          ${tutors.map(m => {
            const on = activeTutor && m.id === activeTutor.id;
            return `<button type="button" data-pop-switch="${m.id}" style="display:inline-flex;align-items:center;gap:4px;padding:6px 10px;border-radius:12px;border:1.5px solid ${on ? '#0284C7' : '#E2E8F0'};background:${on ? '#E0F2FE' : '#F8FAFC'};color:${on ? '#0369A1' : '#475569'};font-size:13px;font-weight:bold;cursor:pointer;">
              <span>${m.avatar}</span><span>${FamilyManager.getDisplayName(m)}</span>${on ? '<span style="color:#10B981;">●</span>' : ''}
            </button>`;
          }).join('')}
        </div>
      ` : ''}

      <div style="display:flex;gap:8px;border-top:1px solid #F1F5F9;padding-top:10px;">
        <button type="button" id="pop-btn-add" style="flex:1;padding:6px;border-radius:10px;border:1px dashed #38BDF8;background:#F0F9FF;color:#0284C7;font-size:12px;font-weight:bold;cursor:pointer;">➕ 新增成員</button>
        <button type="button" id="pop-btn-edit" style="flex:1;padding:6px;border-radius:10px;border:1px dashed #CBD5E1;background:#F8FAFC;color:#475569;font-size:12px;font-weight:bold;cursor:pointer;">✏️ 改名/刪除</button>
      </div>
    </div>
  `;

  document.body.appendChild(pop);
  pop.addEventListener('click', (e) => {
    if (e.target === pop) { pop.remove(); return; }
    const sw = e.target.closest('[data-pop-switch]');
    if (sw) {
      window.switchFamilyMember(sw.dataset.popSwitch);
      pop.remove();
      return;
    }
    if (e.target.id === 'pop-btn-add') { pop.remove(); window.handleAddMember(); }
    if (e.target.id === 'pop-btn-edit') { pop.remove(); window.handleEditMember(); }
  });
}

document.addEventListener('click', (e) => {
  const pill = e.target.closest('.top-user-pill');
  if (pill) { e.stopPropagation(); toggleTopUserPopover(pill); }
});

function renderFamilyBar() {
  renderTopRightUserPills();
  const bar = document.getElementById('family-bar');
  if (!bar) return;
  const members = FamilyManager.getMembers();
  const activeLearner = FamilyManager.getActiveMember();
  const activeTutor = FamilyManager.getActiveTutor ? FamilyManager.getActiveTutor() : null;
  const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
  const tutorTag = isEn ? 'Tutor' : '輔導';
  const learnTag = isEn ? 'Learner' : '學習中';

  bar.innerHTML = members.map(m => {
    const isLearnerOnline = (m.id === activeLearner.id);
    const isTutorOnline = (activeTutor && m.id === activeTutor.id);
    const isOnline = isLearnerOnline || isTutorOnline;
    const badgeTxt = isTutorOnline ? `${tutorTag}●` : (m.canTutor ? tutorTag : (isLearnerOnline ? learnTag : ''));
    const extraStyle = isTutorOnline ? 'border-color:#0284C7;background:#E0F2FE;color:#0369A1;' : '';
    return `
      <button class="member-chip ${isOnline ? 'active' : ''}" style="${extraStyle}" data-mgr-act="switchFamilyMember" data-rec-id="${m.id}" title="${m.canTutor ? '點擊切換在線輔導/離線' : '點擊切換當前學習小朋友'}">
        <span>${m.avatar} ${FamilyManager.getDisplayName(m)}</span>
        ${badgeTxt ? `<span class="role-tag" style="${isTutorOnline ? 'background:#0284C7;color:#fff;' : ''}">${badgeTxt}</span>` : ''}
      </button>
    `;
  }).join('') + `
    <button class="member-chip" style="border-style:dashed;color:#0284C7;" onclick="handleAddMember()">➕ 新增成員</button>
    <button class="member-chip" style="border-style:dashed;color:#64748B;" onclick="handleEditMember()">✏️ 改名/刪除</button>
  `;

  // 只要當前有輔導者在線（或主成員本身具備輔導權限），設定面板中的「陪讀示範錄音」就自動可用
  const recBtn = document.getElementById('btn-parent-rec');
  if (recBtn && recBtn.parentElement) {
    recBtn.parentElement.style.display = (activeTutor || activeLearner.canTutor) ? 'flex' : 'none';
  }
}

window.switchFamilyMember = (id) => {
  const m = FamilyManager.setActiveMember(id);
  selectedLevel = [1, 2, 3, 4].includes(Number(m.level)) ? Number(m.level) : 1;
  voiceIdx = m.voiceIdx !== undefined ? m.voiceIdx : 0;
  scriptIdx = m.scriptIdx !== undefined ? m.scriptIdx : 0;
  localStorage.setItem('reading_selectedLevel', selectedLevel); FamilyManager.updateActiveMemberPrefs({ level: selectedLevel });
  localStorage.setItem('reading_voiceIdx', voiceIdx); FamilyManager.updateActiveMemberPrefs({ voiceIdx }); renderFamilyBar();
  localStorage.setItem('reading_scriptIdx', scriptIdx); FamilyManager.updateActiveMemberPrefs({ scriptIdx });
  syncPrefButtons();
  renderFamilyBar();
  renderStoryList(allStories);
  if (typeof currentStory !== 'undefined' && currentStory && document.getElementById('view-reader')?.classList.contains('active')) {
    if (typeof applyTrackToReader === 'function') applyTrackToReader(false);
    if (typeof renderQuickTutorTags === 'function') renderQuickTutorTags();
  }
};


window.handleEditMember = async () => {
  const updated = await FamilyManager.editCurrentMember();
  if (updated) switchFamilyMember(updated.id);
};

function renderQuickTutorTags() {
  const box = document.getElementById('quick-tutor-tags');
  if (!box) return;
  const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
  const tutors = FamilyManager.getMembers().filter(m => m.canTutor);
  const activeTutor = FamilyManager.getActiveTutor ? FamilyManager.getActiveTutor() : null;
  const inp = document.getElementById('preview-label-input');
  if (inp && activeTutor && !inp.value.trim()) {
    inp.value = isEn ? `${activeTutor.avatar} ${FamilyManager.getDisplayName(activeTutor)}'s Voice` : `${activeTutor.avatar} ${FamilyManager.getDisplayName(activeTutor)}的聲音`;
  }
  box.innerHTML = tutors.map(m => {
    const tagTxt = isEn ? `${m.avatar} ${FamilyManager.getDisplayName(m)}'s Voice` : `${m.avatar} ${FamilyManager.getDisplayName(m)}的聲音`;
    return `<button type="button" class="btn-mini" style="background:#FEF3C7;color:#92400E;border:1px solid #F59E0B;" onclick="document.getElementById('preview-label-input').value='${tagTxt.replace(/'/g, "\'")}'">${m.avatar} ${FamilyManager.getDisplayName(m)}</button>`;
  }).join('') + `<button type="button" class="btn-mini" style="background:#F1F5F9;color:#334155;border:1px solid #CBD5E1;" onclick="const inp=document.getElementById('preview-label-input');inp.value='';inp.focus();">✏️ 自定義</button>`;
}

window.handleAddMember = async () => {
  const added = await FamilyManager.addCustomMember();
  if (added) switchFamilyMember(added.id);
};

async function loadLevelStories(lvl) {
  const validLvl = [1, 2, 3, 4].includes(Number(lvl)) ? Number(lvl) : 1;
  if (!levelStoriesCache[validLvl]) {
    const res = await fetch(`${LEVEL_LIST_API(validLvl)}?t=${Date.now()}`);
    const rawList = await res.json();
    levelStoriesCache[validLvl] = Array.isArray(rawList) ? rawList.map(item => Object.assign({ level: validLvl }, item)) : [];
    // 同步合併進 allStories 供上下篇切換與快速選書抽屜使用
    const mergedMap = new Map(allStories.map(x => [x.id, x]));
    levelStoriesCache[validLvl].forEach(x => mergedMap.set(x.id, x));
    allStories = Array.from(mergedMap.values()); window.allStories = allStories;
  }
  return levelStoriesCache[validLvl];
}

async function ensureAllLevelsLoaded() {
  await Promise.all([1, 2, 3, 4].map(l => loadLevelStories(l).catch(() => [])));
}

async function init() {
  try {
    const activeM = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember() : {};
    selectedLevel = [1, 2, 3, 4].includes(Number(activeM.level)) ? Number(activeM.level) : selectedLevel;
    voiceIdx = activeM.voiceIdx !== undefined ? activeM.voiceIdx : voiceIdx;
    scriptIdx = activeM.scriptIdx !== undefined ? activeM.scriptIdx : scriptIdx;
    if (typeof syncPrefButtons === 'function') syncPrefButtons();
    if (typeof renderFamilyBar === 'function') renderFamilyBar();
  } catch (prefErr) {
    console.warn('init prefs error:', prefErr);
  }
  try {
    const list = await loadLevelStories(selectedLevel);
    renderStoryList(list);
  } catch (e) {
    console.error('init load stories error:', e);
    storyGrid.innerHTML = `<p style="text-align:center;width:100%;color:#DC2626;padding:24px;">⚠️ 加載出錯：${e.message || '請檢查網絡'}</p>`;
  }
}

function getDisplayTitle(storyObj) {
  const vId = VOICE_PREFS[voiceIdx].id;
  const sId = SCRIPT_PREFS[scriptIdx].id;
  if (!storyObj.titles) return storyObj.title || '';
  return vId === 'en' ? storyObj.titles.en : (storyObj.titles[sId] || storyObj.titles.hk);
}


let selectedLevel = [1, 2, 3, 4].includes(Number(localStorage.getItem('reading_selectedLevel'))) ? Number(localStorage.getItem('reading_selectedLevel')) : 1;

function getLevelTagText(lvl) {
  const vId = VOICE_PREFS.at(voiceIdx).id;
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  if (vId === 'en') return lvl === 1 ? 'Lv.1 Starter' : (lvl === 2 ? 'Lv.2 Growing' : (lvl === 3 ? 'Lv.3 Explorer' : '💰 Lv.4 Finance'));
  if (sId === 'cn') return lvl === 1 ? '🌱 启蒙 Lv.1' : (lvl === 2 ? '🌿 进阶 Lv.2' : (lvl === 3 ? '🌳 挑战 Lv.3' : '💰 财商 Lv.4'));
  return lvl === 1 ? '🌱 啟蒙 Lv.1' : (lvl === 2 ? '🌿 進階 Lv.2' : (lvl === 3 ? '🌳 挑戰 Lv.3' : '💰 財商 Lv.4'));
}

function updateLevelTabsUI() {
  const vId = VOICE_PREFS.at(voiceIdx).id;
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  const labels = vId === 'en'
    ? ['🌱 Lv.1 Starter', '🌿 Lv.2 Growing', '🌳 Lv.3 Explorer', '💰 Lv.4 Finance']
    : (sId === 'cn' ? ['🌱 启蒙 Lv.1', '🌿 进阶 Lv.2', '🌳 挑战 Lv.3', '💰 财商 Lv.4'] : ['🌱 啟蒙 Lv.1', '🌿 進階 Lv.2', '🌳 挑戰 Lv.3', '💰 財商 Lv.4']);
  document.querySelectorAll('#level-tabs .level-tab').forEach((btn, idx) => {
    btn.textContent = labels.at(idx);
    btn.classList.toggle('active', Number(btn.dataset.lvl) === selectedLevel);
  });
}

document.querySelectorAll('#level-tabs .level-tab').forEach(btn => {
  btn.addEventListener('click', async () => {
    selectedLevel = Number(btn.dataset.lvl) || 1;
    localStorage.setItem('reading_selectedLevel', selectedLevel); FamilyManager.updateActiveMemberPrefs({ level: selectedLevel });
    updateLevelTabsUI();
    try {
      const list = await loadLevelStories(selectedLevel);
      renderStoryList(list);
    } catch (e) {
      renderStoryList(allStories);
    }
  });
});

function renderStoryList(stories) {
  updateLevelTabsUI();
  const filtered = selectedLevel === 0 ? stories : stories.filter(s => (s.level || 1) === selectedLevel);
  const svg = 'data:image/svg+xml,<svg xmlns=%22http://w3.org viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 fill=%22%23FFE066%22/><text x=%2250%22 y=%2262%22 font-size=%2245%22 text-anchor=%22middle%22>📖</text></svg>';
  storyGrid.innerHTML = filtered.map(s => {
    const lvl = s.level || 1;
    return `
    <div class="story-card" role="button" tabindex="0" onclick="window.openStory && window.openStory('${s.id}')" data-story-id="${s.id}" data-rec-id="${s.id}">
      <img src="${s.cover || svg}" alt="${getDisplayTitle(s)}">
      <h3>${getDisplayTitle(s)}</h3>
      <div>
        <span class="lvl-badge lvl-${lvl}">${getLevelTagText(lvl)}</span>
        <span class="lang-tag">${VOICE_PREFS.at(voiceIdx).label.replace('🗣️ ', '')}</span>
      </div>
    </div>`;
  }).join('');
  if (typeof syncBatchDeleteUI === 'function') syncBatchDeleteUI();
}

async function openStory(id, autoPlay = false) {
  if (!id || typeof id !== 'string') return;
  if (typeof window.checkStoryCanOpen === 'function' && !window.checkStoryCanOpen(id)) return;
  _lastCheckedTokenIdx = -1;
  viewList.classList.remove('active'); viewReader.classList.add('active'); recordPanel.classList.add('hidden');
  storyContent.innerHTML = '載入故事中...';
  try {
    const res = await fetch(`${DETAIL_API(id)}?t=${Date.now()}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    currentStory = await res.json();
    window.currentStory = currentStory;
    await applyTrackToReader(autoPlay);
    if (typeof PluginManager !== 'undefined') {
      try { PluginManager.notifyHook('onStoryOpen'); } catch (hookErr) { console.warn('onStoryOpen hook error:', hookErr); }
    }
  } catch (err) {
    console.error('openStory failed:', id, err);
    storyContent.innerHTML = `<div style="text-align:center;padding:32px 16px;color:#DC2626;font-weight:bold;">⚠️ 故事載入失敗（${id}）：${err.message || '網絡錯誤'}<br><button type="button" onclick="document.getElementById('btn-back')?.click()" style="margin-top:12px;padding:8px 18px;border-radius:12px;border:none;background:#F59E0B;color:#fff;font-weight:bold;cursor:pointer;">返回首頁</button></div>`;
  }
}

window.openStory = openStory;

function getCurrentTrack() {
  const vId = VOICE_PREFS[voiceIdx].id;
  return currentStory.tracks[vId] || currentStory.tracks.hk;
}


function updateMediaSession() {
  if (!('mediaSession' in navigator) || !currentStory) return;
  const meta = allStories.find(s => s.id === currentStory.id);
  const coverUrl = meta && meta.cover ? new URL(meta.cover, window.location.href).href : '';
  navigator.mediaSession.metadata = new MediaMetadata({
    title: getDisplayTitle(currentStory),
    artist: '快樂小讀者 · ' + VOICE_PREFS[voiceIdx].label.replace('🗣️ ', ''),
    album: '兒童有聲故事書',
    artwork: coverUrl ? [{ src: coverUrl, sizes: '512x512', type: 'image/png' }] : []
  });
  navigator.mediaSession.setActionHandler('play', () => {
    ttsAudioEl.play();
    btnPlayTts.querySelector('.label').textContent = tUI('pause');
    syncHighlightLoop();
  });
  navigator.mediaSession.setActionHandler('pause', () => stopTtsPlayback());
  navigator.mediaSession.setActionHandler('nexttrack', () => {
    if (allStories.length > 0) {
      const curIdx = allStories.findIndex(s => s.id === currentStory.id);
      openStory(allStories[(curIdx + 1) % allStories.length].id, true);
    }
  });
  navigator.mediaSession.setActionHandler('previoustrack', () => {
    if (allStories.length > 0) {
      const curIdx = allStories.findIndex(s => s.id === currentStory.id);
      openStory(allStories[(curIdx - 1 + allStories.length) % allStories.length].id, true);
    }
  });
}

async function applyTrackToReader(autoPlay) {
  stopTtsPlayback(); clearHighlight();
  const track = getCurrentTrack();
  const rt = document.getElementById('reader-title'); if (rt) rt.textContent = getDisplayTitle(currentStory);
  renderTokens(track.tokens, track.lang);

  try {
    storyParentRecs = await Promise.race([
      ParentVoice.getRecordingsForStory(currentStory.id, VOICE_PREFS[voiceIdx].id),
      new Promise(res => setTimeout(() => res([]), 1200))
    ]);
  } catch (e) { storyParentRecs = []; }
  if (selectedParentRecIdx >= storyParentRecs.length) selectedParentRecIdx = 0;
  if (storyParentRecs.length > 0) {
    await ParentVoice.activateRecord(storyParentRecs[selectedParentRecIdx]);
  } else {
    await ParentVoice.activateRecord(null);
  }
  updateParentButtonsUI();

  const pData = ParentVoice.getActiveData();
  if (useParentVoice && pData) {
    ttsAudioEl.src = pData.url;
  } else {
    const rawAudio = (playMode === 'exact' && track.exactAudioUrl) ? track.exactAudioUrl : track.audioUrl;
  if (!rawAudio) {
    if (autoPlay && typeof window.playSyntheticStoryRead === 'function') {
      requestWakeLock(); btnPlayTts.querySelector('.label').textContent = tUI('pause');
      window.playSyntheticStoryRead(track, 0);
    }
    return;
  }
    ttsAudioEl.src = `${rawAudio}?t=${Date.now()}`;
  }
  applyCurrentPlaybackRate();
  ttsAudioEl.load();

  updateMediaSession();
  if (autoPlay) {
    requestWakeLock();
    ttsAudioEl.play();
    btnPlayTts.querySelector('.label').textContent = tUI('pause');
    syncHighlightLoop();
  }
}

function updateTitleAndTokensText() {
  const rt = document.getElementById('reader-title'); if (rt) rt.textContent = getDisplayTitle(currentStory);
  const track = getCurrentTrack();
  const sKey = `text_${SCRIPT_PREFS[scriptIdx].id}`;
  storyContent.querySelectorAll('.token').forEach(el => {
    const tok = track.tokens[Number(el.dataset.idx)];
    if (tok && !tok.isBreak) {
      const disp = tok[sKey] || tok.text;
      el.textContent = disp;
    }
  });
}

function renderTokens(tokens, lang) {
  const isEn = (lang || '').startsWith('en');
  const sKey = `text_${SCRIPT_PREFS[scriptIdx].id}`;
  let isFirstPara = true;
  let html = `<h2 class="story-title-heading">`;
  tokens.forEach((t, idx) => {
    if (t.isBreak) {
      if (isFirstPara) {
        html += `</h2><p class="story-para ${isEn ? 'en-para' : ''}">`;
        isFirstPara = false;
      } else {
        html += `</p><p class="story-para ${isEn ? 'en-para' : ''}">`;
      }
    } else {
      const disp = t[sKey] || t.text;
      html += `<span class="token ${t.isPunct ? 'punct' : ''}" data-idx="${idx}">${disp}</span>`;
    }
  });
  storyContent.innerHTML = html + (isFirstPara ? '</h2>' : '</p>');
  storyContent.querySelectorAll('.token:not(.punct)').forEach(el => el.addEventListener('click', () => playSingleToken(Number(el.dataset.idx), el)));
}





let kidGuidedTimer = null;
const btnReadMode = document.getElementById('btn-read-mode');

function syncReadModeUI() {
  btnReadMode.textContent = readAlongMode === 'timed' ? '⏱️ 提詞跟讀' : '🗣️ 識別跟讀';
}
syncReadModeUI();
  applyUiLanguage();

btnReadMode.addEventListener('click', () => {
  readAlongMode = readAlongMode === 'timed' ? 'speech' : 'timed';
  localStorage.setItem('reading_readAlongMode', readAlongMode);
  syncReadModeUI();
  applyUiLanguage();
  if (typeof applyFontSize === 'function') applyFontSize();
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
});

const btnTapJump = document.getElementById('btn-tap-jump');

function syncTapJumpUI() {
  if (tapToJump) {
    btnTapJump.textContent = '👆 點哪讀哪(開)';
    btnTapJump.style.background = '#0284C7';
    btnTapJump.style.color = '#FFF';
  } else {
    btnTapJump.textContent = '👆 點哪讀哪';
    btnTapJump.style.background = '#F0F9FF';
    btnTapJump.style.color = '#0369A1';
  }
}
syncTapJumpUI();
  applyUiLanguage();

btnTapJump.addEventListener('click', () => {
  tapToJump = !tapToJump;
  localStorage.setItem('reading_tapToJump', tapToJump);
  syncTapJumpUI();
  applyUiLanguage();
  if (typeof applyFontSize === 'function') applyFontSize();
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
});

function getTokenStartTime(idx) {
  const track = getCurrentTrack();
  const tok = track.tokens[idx];
  if (!tok) return 0;
  const pData = ParentVoice.getActiveData();
  if (useParentVoice && pData && pData.timings && pData.timings[idx]) {
    return Number(pData.timings[idx][0]) || 0;
  }
  if (playMode === 'exact' && tok.exactStart !== undefined) {
    return Number(tok.exactStart) || 0;
  }
  return Number(tok.start) || 0;
}

let wordPlayer = new Audio();

// ==================== Level 4 / 無 MP3 故事的高清多語音合成朗讀與點讀引擎 ====================
(function setupSyntheticStoryEngine() {
  let synthTimer = null;
  let synthPlaying = false;
  let synthCurIdx = 0;

  window.isSyntheticStoryPlaying = () => synthPlaying;

  window.stopSyntheticStoryRead = function stopSyntheticStoryRead() {
    synthPlaying = false;
    if (synthTimer) { clearTimeout(synthTimer); synthTimer = null; }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  };

  window.speakSingleTokenTTS = function speakSingleTokenTTS(token, el) {
    if (!token || !('speechSynthesis' in window)) {
      if (el) el.classList.remove('tapped');
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const vId = VOICE_PREFS[voiceIdx]?.id || 'hk';
      const sId = SCRIPT_PREFS[scriptIdx]?.id || 'hk';
      const txt = vId === 'en' ? token.text : (token['text_' + sId] || token.text);
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = vId === 'en' ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW'));
      u.rate = SPEEDS[speedIdx]?.rate || 1.0;
      u.onend = () => { if (el) el.classList.remove('tapped'); };
      u.onerror = () => { if (el) el.classList.remove('tapped'); };
      window.speechSynthesis.speak(u);
      setTimeout(() => { if (el) el.classList.remove('tapped'); }, 1800);
    } catch (e) {
      if (el) el.classList.remove('tapped');
    }
  };

  window.playSyntheticStoryRead = function playSyntheticStoryRead(track, startIdx = 0) {
    window.stopSyntheticStoryRead();
    if (!track || !Array.isArray(track.tokens) || track.tokens.length === 0) return;
    synthPlaying = true;
    synthCurIdx = Math.max(0, startIdx);
    const vId = VOICE_PREFS[voiceIdx]?.id || 'hk';
    const sId = SCRIPT_PREFS[scriptIdx]?.id || 'hk';
    const rate = SPEEDS[speedIdx]?.rate || 1.0;

    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const segText = track.tokens
          .slice(synthCurIdx)
          .filter(tk => !tk.isBreak)
          .map(tk => vId === 'en' ? tk.text : (tk['text_' + sId] || tk.text))
          .join(vId === 'en' ? ' ' : '');
        const u = new SpeechSynthesisUtterance(segText);
        u.lang = track.lang || (vId === 'en' ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW')));
        u.rate = rate;
        window.speechSynthesis.speak(u);
      } catch (e) {}
    }

    const stepNext = () => {
      if (!synthPlaying) return;
      while (synthCurIdx < track.tokens.length && track.tokens[synthCurIdx].isBreak) {
        synthCurIdx++;
      }
      if (synthCurIdx >= track.tokens.length) {
        synthPlaying = false;
        clearHighlight();
        btnPlayTts.querySelector('.label').textContent = getListenButtonLabel();
        ttsAudioEl.dispatchEvent(new Event('ended'));
        return;
      }
      const tk = track.tokens[synthCurIdx];
      highlightToken(synthCurIdx);
      const durMs = Math.max(190, ((tk.end - tk.start) * 1000) / rate);
      synthCurIdx++;
      synthTimer = setTimeout(stepNext, durMs);
    };
    stepNext();
  };
})();

function playSingleToken(idx, el) {
  if (!currentStory) return;
  // 若「👆 點哪讀哪」開啟且正在聽故事（或父母錄音中未鎖定），直接跳轉到該字詞繼續連播
  if (tapToJump && !isReadingAlong && !ParentVoice.isRecording()) {
    wordPlayer.pause();
    stopReadAlong();
    requestWakeLock();
    const targetSec = getTokenStartTime(idx);
    applyCurrentPlaybackRate();
    btnPlayTts.querySelector('.label').textContent = tUI('pause');
    highlightToken(idx);

    const curTr = getCurrentTrack();
    const hasAudioFile = curTr && ((playMode === 'exact' && curTr.exactAudioUrl) ? curTr.exactAudioUrl : curTr.audioUrl);
    if (!hasAudioFile && !(useParentVoice && ParentVoice.getActiveData())) {
      window.playSyntheticStoryRead(curTr, idx);
      return;
    }
    const startFromTarget = () => {
      try { ttsAudioEl.currentTime = targetSec; } catch (e) {}
      ttsAudioEl.play().then(() => syncHighlightLoop()).catch(() => {});
    };

    if (ttsAudioEl.readyState >= 1) {
      startFromTarget();
    } else {
      ttsAudioEl.addEventListener('loadedmetadata', startFromTarget, { once: true });
      ttsAudioEl.load();
    }
    return;
  }
  stopTtsPlayback();
  wordPlayer.pause();
  const token = getCurrentTrack().tokens[idx], rate = SPEEDS[speedIdx].rate;
  clearHighlight();
  storyContent.querySelectorAll('.token.tapped').forEach(x => x.classList.remove('tapped'));
  el.classList.add('tapped');

  if (useParentVoice && ParentVoice.playParentSingleWord(idx, rate, () => el.classList.remove('tapped'))) {
    return;
  }
  if (token && token.wordAudio) {
    wordPlayer.src = token.wordAudio;
    wordPlayer.playbackRate = rate;
    wordPlayer.onended = () => el.classList.remove('tapped');
    wordPlayer.onerror = () => el.classList.remove('tapped');
    wordPlayer.play().catch(() => window.speakSingleTokenTTS(token, el));
  } else if (token && !token.isPunct) {
    window.speakSingleTokenTTS(token, el);
  }
}

btnPlayTts.addEventListener('click', async () => {
  if (!ttsAudioEl.paused || (typeof window.isSyntheticStoryPlaying === 'function' && window.isSyntheticStoryPlaying())) {
    stopTtsPlayback();
    return;
  }
  stopReadAlong();
  requestWakeLock();
  applyCurrentPlaybackRate();
  if (typeof currentStory !== 'undefined' && currentStory && typeof getCurrentTrack === 'function') {
    const tr = getCurrentTrack();
    const rawUrl = tr && ((playMode === 'exact' && tr.exactAudioUrl) ? tr.exactAudioUrl : tr.audioUrl);
    if (!rawUrl && !(useParentVoice && ParentVoice.getActiveData())) {
      btnPlayTts.querySelector('.label').textContent = tUI('pause');
      window.playSyntheticStoryRead(tr, 0);
      return;
    }
  }
  try {
    await ttsAudioEl.play();
    btnPlayTts.querySelector('.label').textContent = tUI('pause');
    syncHighlightLoop();
  } catch (err) {
    console.warn('錄製音頻播放失敗，嘗試自動回退至標準故事音頻:', err);
    if (typeof currentStory !== 'undefined' && currentStory && typeof getCurrentTrack === 'function') {
      const tr = getCurrentTrack();
      const fallbackUrl = tr && ((playMode === 'exact' && tr.exactAudioUrl) ? tr.exactAudioUrl : tr.audioUrl);
      if (fallbackUrl) {
        useParentVoice = false;
        localStorage.setItem('reading_useParentVoice', 'false');
        if (typeof updateParentButtonsUI === 'function') updateParentButtonsUI();
        ttsAudioEl.src = `${fallbackUrl}?t=${Date.now()}`;
        applyCurrentPlaybackRate();
        ttsAudioEl.load();
        try {
          await ttsAudioEl.play();
          btnPlayTts.querySelector('.label').textContent = tUI('pause');
          syncHighlightLoop();
          if (typeof CustomUI !== 'undefined') CustomUI.showToast('⚠️ 該錄音格式不受當前瀏覽器支持，已自動切換回標準故事語音');
          return;
        } catch (e2) {}
      }
    }
    stopTtsPlayback();
    if (typeof CustomUI !== 'undefined') CustomUI.showToast('⚠️ 音頻載入失敗，請重試或重新錄製');
  }
});

function stopTtsPlayback() {
  if (typeof window.stopSyntheticStoryRead === 'function') window.stopSyntheticStoryRead();
  clearTimeout(window._autoNextStoryTimer); ttsAudioEl.pause(); cancelAnimationFrame(rafId); btnPlayTts.querySelector('.label').textContent = getListenButtonLabel(); }


function triggerStarCelebration() {
  if (typeof PluginManager !== 'undefined') PluginManager.notifyHook('onStoryComplete');
  if (typeof SoundFX !== "undefined") SoundFX.play("celebrate");
  // 移除舊的未結束動畫層
  const old = document.querySelector('.star-celebration-layer');
  if (old) old.remove();

  const layer = document.createElement('div');
  layer.className = 'star-celebration-layer';

  // 僅保留滿屏星星雨，不顯示中央文字橫幅以免遮擋故事正文

  // 2. 生成 36 顆滿屏隨機飄落的星星與彩帶
  const icons = ['⭐', '🌟', '✨', '🎉', '🏆', '💫'];
  for (let i = 0; i < 36; i++) {
    const star = document.createElement('span');
    star.className = 'falling-star';
    star.textContent = icons[i % icons.length];
    star.style.left = Math.random() * 96 + 'vw';
    star.style.fontSize = (22 + Math.random() * 24) + 'px';
    const dur = 2.0 + Math.random() * 1.4;
    const delay = Math.random() * 0.55;
    star.style.animationDuration = dur + 's';
    star.style.animationDelay = delay + 's';
    layer.appendChild(star);
  }

  document.body.appendChild(layer);
  setTimeout(() => { if (layer.parentNode) layer.remove(); }, 3600);
}

function handleStoryEnded() {
  triggerStarCelebration();
  clearHighlight();
  const mode = REPEAT_MODES[repeatIdx].id;
  const playLbl = btnPlayTts.querySelector('.label');
  const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
  const sId = SCRIPT_PREFS.at(scriptIdx).id;

  // 1. 單篇循環 (single)：停頓 2.2 秒後重播本篇
  if (mode === 'single') {
    ttsAudioEl.currentTime = 0;
    if (playLbl) playLbl.textContent = isEn ? '⏳ Replaying...' : (sId === 'cn' ? '⏳ 即将重播...' : '⏳ 即將重播...');
    clearTimeout(window._autoNextStoryTimer);
    window._autoNextStoryTimer = setTimeout(() => {
      if (!viewReader.classList.contains('active')) return;
      ttsAudioEl.play().then(() => {
        if (playLbl) playLbl.textContent = tUI('pause');
        syncHighlightLoop();
      }).catch(() => {});
    }, 2200);
    return;
  }

  // 2. 連續循環 (list) 或 隨機循環 (random)：先翻頁顯示新故事標題，停頓 2.8 秒再溫和開讀
  if ((mode === 'list' || mode === 'random') && allStories.length > 0) {
    let nextIdx = 0;
    if (mode === 'random' && allStories.length > 1) {
      const curIdx = allStories.findIndex(s => s.id === currentStory.id);
      do { nextIdx = Math.floor(Math.random() * allStories.length); } while (nextIdx === curIdx);
    } else {
      const curIdx = allStories.findIndex(s => s.id === currentStory.id);
      nextIdx = (curIdx + 1) % allStories.length;
    }
    const nextStory = allStories[nextIdx];
    openStory(nextStory.id, false).then(() => {
      const lbl = btnPlayTts.querySelector('.label');
      if (lbl) lbl.textContent = isEn ? '⏳ Next story...' : (sId === 'cn' ? '⏳ 即将开始...' : '⏳ 即將開始...');
      clearTimeout(window._autoNextStoryTimer);
      window._autoNextStoryTimer = setTimeout(() => {
        if (!viewReader.classList.contains('active') || !currentStory || currentStory.id !== nextStory.id) return;
        requestWakeLock();
        ttsAudioEl.play().then(() => {
          if (lbl) lbl.textContent = tUI('pause');
          syncHighlightLoop();
        }).catch(() => {});
      }, 2800);
    });
    return;
  }

  // 3. 單篇不循環：停留在結尾並恢復按鈕
  if (playLbl) playLbl.textContent = getListenButtonLabel();
  releaseWakeLock();
}

function syncHighlightLoop() {
  const t = ttsAudioEl.currentTime;
  const playLbl = btnPlayTts.querySelector('.label');
  if (playLbl && !ttsAudioEl.paused) {
    let totalDur = ttsAudioEl.duration;
    if ((!isFinite(totalDur) || isNaN(totalDur)) && useParentVoice && ParentVoice.getActiveData()) {
      const vals = Object.values(ParentVoice.getActiveData().timings || {});
      if (vals.length) totalDur = Math.max(...vals.map(p => Number(p.at(1)) || 0));
    }
    const durSuffix = (isFinite(totalDur) && totalDur > 0) ? ` ${formatSecMMSS(t)}/${formatSecMMSS(totalDur)}` : ` ${formatSecMMSS(t)}`;
    playLbl.textContent = tUI('pause') + durSuffix;
  }
  const tokens = getCurrentTrack().tokens;

  const pData = ParentVoice.getActiveData();
  if (useParentVoice && pData && pData.timings) {
    let activeIdx = -1;
    for (const [idxStr, range] of Object.entries(pData.timings)) {
      const [st, ed] = range; if (t >= st && t <= ed) { activeIdx = Number(idxStr); break; }
    }
    if (activeIdx !== -1) highlightToken(activeIdx);
  } else if (playMode === 'exact') {
    const activeIdx = tokens.findIndex(item => !item.isBreak && t >= (item.exactStart - 0.02) && t <= (item.exactEnd + 0.02));
    if (activeIdx !== -1) highlightToken(activeIdx);
  } else {
    let activeIdx = tokens.findIndex(item => !item.isBreak && !item.isPunct && t >= item.start && t <= item.end);
    if (activeIdx === -1) {
      for (let i = tokens.length - 1; i >= 0; i--) {
        if (!tokens[i].isBreak && !tokens[i].isPunct && t >= tokens[i].start) { activeIdx = i; break; }
      }
    }
    if (activeIdx !== -1) {
      let sStart = activeIdx, sEnd = activeIdx;
      while (sStart > 0 && !tokens[sStart - 1].isBreak && !tokens[sStart - 1].isPunct) sStart--;
      while (sEnd < tokens.length - 1 && !tokens[sEnd + 1].isBreak && !tokens[sEnd + 1].isPunct) sEnd++;
      highlightSentenceRange(sStart, sEnd, activeIdx);
    }
  }

  if (!ttsAudioEl.paused && !ttsAudioEl.ended) rafId = requestAnimationFrame(syncHighlightLoop);
}
ttsAudioEl.addEventListener('ended', handleStoryEnded);

function highlightSentenceRange(startIdx, endIdx, focusIdx) {
  const focusEl = storyContent.querySelector(`.token[data-idx="${focusIdx}"]`);
  const endEl = storyContent.querySelector(`.token[data-idx="${endIdx}"]`) || focusEl;
  if (focusEl) ensureTokenInView(focusEl, endEl);
  storyContent.querySelectorAll('.token.active, .token.sentence-active').forEach(el => el.classList.remove('active', 'sentence-active'));
  for (let i = startIdx; i <= endIdx; i++) {
    const el = storyContent.querySelector(`.token[data-idx="${i}"]`);
    if (el) el.classList.add('sentence-active');
  }
  if (focusEl) focusEl.classList.add('active');
}

btnReadAlong.addEventListener('click', () => { isReadingAlong ? stopReadAlong() : startReadAlong(); });

async function startReadAlong() {
  ParentVoice.unlockAudioContext();
  stopTtsPlayback(); clearHighlight(); recordPanel.classList.add('hidden');
  readCursor = 0; isReadingAlong = true; requestWakeLock();
  btnReadAlong.classList.add('recording');
  btnReadAlong.disabled = true;
  btnReadAlong.querySelector('.label').textContent = '準備中...';
  setRecordingLock('kid');

  let stream;
  try {
    stream = await ParentVoice.getCleanMicStream();
  } catch (err) {
    btnReadAlong.disabled = false;
    CustomUI.showToast('⚠️ 請允許使用麥克風權限');
    stopReadAlong();
    return;
  }

  const banner = document.getElementById('parent-rec-banner');
  const statusText = document.getElementById('rec-status-text');
  banner.style.display = 'block';
  ParentVoice.startWaveformMeter(stream);
  statusText.textContent = '🎤 倒數結束後才正式開始錄音喔...';

  const hintMsg = VOICE_PREFS.at(voiceIdx).id === 'en'
    ? '🎤 Get ready! Start reading after countdown...'
    : '🎤 小朋友請準備，倒數結束後開始自己讀...';
  const okToStart = await ParentVoice.runVisualCountdown(hintMsg, () => !isReadingAlong);
  btnReadAlong.disabled = false;

  if (!okToStart) {
    ParentVoice.stopWaveformMeter();
    banner.style.display = 'none';
    stream.getTracks().forEach(track => track.stop());
    return;
  }

  btnReadAlong.querySelector('.label').textContent = tUI('finishRead');
  if (readAlongMode === 'timed') {
    statusText.textContent = '🔴 正在跟讀錄音... 跟著黃色高亮慢慢讀（讀完自動結束）';
  } else {
    statusText.textContent = '🎤 語音識別跟讀中... 讀出高亮字詞會自動跳下一個';
    advanceToNextReadableToken(0);
  }

  mediaRecorder = new MediaRecorder(stream);
  audioChunks = [];
  mediaRecorder.ondataavailable = e => { if (e.data && e.data.size > 0) audioChunks.push(e.data); };
  mediaRecorder.onstop = () => {
    const peak = ParentVoice.stopWaveformMeter();
    banner.style.display = 'none';
    const actualMime = mediaRecorder.mimeType || 'audio/webm';
    lastKidBlob = new Blob(audioChunks, { type: actualMime });
    const url = URL.createObjectURL(lastKidBlob);
    recordedAudioEl.src = url;
    const dl = document.getElementById('btn-download');
    dl.href = url; dl.download = `${getDisplayTitle(currentStory)}_我的朗讀.${actualMime.includes('mp4') ? 'm4a' : 'webm'}`;
    const btnSaveDb = document.getElementById('btn-save-kid-db');
    btnSaveDb.disabled = false;
    const actKid = FamilyManager.getActiveMember();
    const isEnNow = VOICE_PREFS.at(voiceIdx).id === 'en';
    const targetTag = isEnNow ? `${actKid.avatar} ${FamilyManager.getDisplayName(actKid)}'s Reading` : `${actKid.avatar} ${FamilyManager.getDisplayName(actKid)}的朗讀`;
    btnSaveDb.textContent = `💾 保存為「${targetTag}」`;
    recordPanel.classList.remove('hidden');
    stream.getTracks().forEach(track => track.stop());
    if (peak < 3) CustomUI.showToast('⚠️ 偵測不到麥克風聲音，請檢查上方麥克風選項');
  };
  mediaRecorder.start(250);

  if (readAlongMode === 'timed') {
    // 定速提詞跟讀（與父母錄音相同的平滑高亮節奏）
    const tokens = getCurrentTrack().tokens;
    const readableIndices = [];
    tokens.forEach((t, i) => { if (!t.isBreak && !t.isPunct) readableIndices.push(i); });
    const rate = SPEEDS[speedIdx].rate;
    lastKidTimings = {};
    const kidStartTime = performance.now();
    let step = 0;

    function stepKidHighlight() {
      if (!isReadingAlong) return;
      if (step >= readableIndices.length) {
        triggerStarCelebration();
        setTimeout(() => stopReadAlong(), 450);
        return;
      }
      const tokIdx = readableIndices.at(step);
      const tokText = tokens.at(tokIdx).text || '';
      const charCount = Math.max(1, tokText.trim().length);
      const baseMs = /^[A-Za-z0-9]/.test(tokText) ? 950 : (650 + charCount * 240);
      const stepMs = Math.round(baseMs / rate);

      const nowSec = (performance.now() - kidStartTime) / 1000;
      lastKidTimings[tokIdx] = [Math.max(0, Math.round((nowSec - 0.05) * 1000) / 1000), Math.round((nowSec + stepMs / 1000 + 0.05) * 1000) / 1000];
      highlightToken(tokIdx);
      step++;
      kidGuidedTimer = setTimeout(stepKidHighlight, stepMs);
    }
    stepKidHighlight();
  } else {
    // 語音識別追蹤跟讀
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognition = new SpeechRecognition();
      recognition.lang = getCurrentTrack().lang || 'zh-HK';
      recognition.continuous = true; recognition.interimResults = true;
      recognition.onresult = (e) => {
        let text = '';
        for (let i = e.resultIndex; i < e.results.length; i++) text += e.results[i].transcript;
        matchSpokenText(text.toLowerCase());
      };
      recognition.onend = () => { if (isReadingAlong) recognition.start(); };
      recognition.start();
    }
  }
}

function matchSpokenText(spoken) {
  const tokens = getCurrentTrack().tokens; let checked = 0;
  const sKey = `text_${SCRIPT_PREFS[scriptIdx].id}`;
  for (let i = readCursor; i < tokens.length && checked < 3; i++) {
    if (tokens[i].isPunct || tokens[i].isBreak) continue;
    checked++;
    const targetWord = (tokens[i][sKey] || tokens[i].text).toLowerCase().trim();
    if (spoken.includes(targetWord) || spoken.includes(tokens[i].text.toLowerCase().trim())) {
      highlightToken(i); advanceToNextReadableToken(i + 1); break;
    }
  }
}

function advanceToNextReadableToken(startIdx) {
  const tokens = getCurrentTrack().tokens; let next = startIdx;
  while (next < tokens.length && (tokens[next].isPunct || tokens[next].isBreak)) next++;
  readCursor = next;
  if (readCursor < tokens.length) {
    highlightToken(readCursor);
  } else {
    triggerStarCelebration();
    setTimeout(() => stopReadAlong(), 450);
  }
}

function stopReadAlong() {
  if (!isReadingAlong) return;
  isReadingAlong = false;
  clearTimeout(kidGuidedTimer);
  releaseWakeLock();
  clearHighlight();
  btnReadAlong.classList.remove('recording'); btnReadAlong.querySelector('.label').textContent = tUI('readAlong'); setRecordingLock('none');
  if (recognition) { recognition.onend = null; recognition.stop(); }
  if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
}


document.getElementById('btn-save-kid-db').addEventListener('click', async () => {
  if (!lastKidBlob || !currentStory) return;
  const vId = VOICE_PREFS.at(voiceIdx).id;
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  const isEn = vId === 'en';
  const isCn = !isEn && sId === 'cn';

  const curReader = FamilyManager.getActiveMember();
  const curTutor = (FamilyManager.getActiveTutor && FamilyManager.getActiveTutor()) || null;
  const formatKidLabel = (m) => {
    const nm = FamilyManager.getDisplayName(m);
    if (isEn) return `${m.avatar} ${nm}'s Reading`;
    return isCn ? `${m.avatar} ${nm}的朗读` : `${m.avatar} ${nm}的朗讀`;
  };

  const defaultKidLabel = formatKidLabel(curReader);
  const allMembers = FamilyManager.getMembers();
  const learnerMembers = allMembers.filter(m => !m.canTutor);
  const candidateMembers = learnerMembers.length > 0 ? learnerMembers : allMembers;
  const memberLabels = candidateMembers.map(formatKidLabel);
  const suggestions = Array.from(new Set([defaultKidLabel, ...memberLabels]));

  const readerName = `${curReader.avatar} ${FamilyManager.getDisplayName(curReader)}`;
  const promptTitle = isEn
    ? `💾 Save Reading (${readerName})`
    : (isCn ? `💾 保存朗读录音（当前学习：${readerName}）` : `💾 保存朗讀錄音（當前學習：${readerName}）`);
  const promptDesc = isEn
    ? 'Auto-filled for the active learner. Confirm or pick another learner:'
    : (isCn ? '已按当前在线学习成员自动填写，可直接点确定或选其他小朋友：' : '已按當前在線學習成員自動填寫，可直接點確定或選其他小朋友：');

  const customName = await CustomUI.showPrompt({
    title: promptTitle,
    desc: promptDesc,
    defaultValue: defaultKidLabel,
    okText: '✅ 保存',
    suggestions
  });
  if (customName === null) return;
  if (customName.trim()) localStorage.setItem('reading_lastKidRecLabel', customName.trim());
  const vPref = VOICE_PREFS.at(voiceIdx);
  await ParentVoice.saveDirectRecording({
    storyId: currentStory.id,
    storyTitle: getDisplayTitle(currentStory),
    langId: vPref.id,
    langLabel: vPref.label.replace('🗣️ ', ''),
    label: customName.trim() || defaultKidLabel,
    memberId: curReader.id,
    learnerId: curReader.id,
    tutorId: curTutor ? curTutor.id : '',
    blob: lastKidBlob,
    timings: lastKidTimings
  });
  const btnSaveDb = document.getElementById('btn-save-kid-db');
  btnSaveDb.textContent = '🎉 已保存至系統';
  btnSaveDb.disabled = true;
  // 若當前正在該故事頁，刷新頂部錄音切換列表，讓小朋友也能用自己的聲音播故事！
  storyParentRecs = await ParentVoice.getRecordingsForStory(currentStory.id, vPref.id);
  updateParentButtonsUI();
});



document.addEventListener('click', (e) => {
  if (!recordPanel || recordPanel.classList.contains('hidden')) return;
  const dlgModal = document.getElementById('modal-dialog');
  if (dlgModal && !dlgModal.classList.contains('hidden')) return;
  if (!recordPanel.contains(e.target) && !btnReadAlong.contains(e.target)) {
    recordedAudioEl.pause();
    recordPanel.classList.add('hidden');
  }
});

document.getElementById('btn-close-record').addEventListener('click', () => {
  recordedAudioEl.pause();
  recordPanel.classList.add('hidden');
});

const btnLoop = document.getElementById('btn-loop');
btnLoop.addEventListener('click', () => {
  recordedAudioEl.loop = !recordedAudioEl.loop;
  btnLoop.classList.toggle('active', recordedAudioEl.loop);
  btnLoop.textContent = recordedAudioEl.loop ? '🔁 循環開啟中' : '🔁 循環播放錄音';
});

function highlightToken(idx) {
  const target = storyContent.querySelector(`.token[data-idx="${idx}"]`);
  if (target) ensureTokenInView(target);
  storyContent.querySelectorAll('.token.active, .token.sentence-active').forEach(el => el.classList.remove('active', 'sentence-active'));
  if (target) target.classList.add('active');
}

let _lastHighlightedIdx = -1;
let _lastCheckedTokenIdx = -1;

function findScrollableAncestor(el) {
  let cur = el ? el.parentElement : null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const st = window.getComputedStyle(cur);
    const oy = st.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && cur.scrollHeight > cur.clientHeight + 8) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return document.scrollingElement || document.documentElement;
}

function ensureTokenInView(el, endEl = null) {
  if (!el) return;
  const idx = Number(el.dataset.idx ?? -1);
  if (idx !== -1 && idx === _lastCheckedTokenIdx) return;
  _lastCheckedTokenIdx = idx;

  const rect = el.getBoundingClientRect();
  const lookAheadEl = endEl || (idx !== -1 ? storyContent.querySelector(`.token[data-idx="${idx + 2}"]`) : null) || el;
  const aheadRect = lookAheadEl.getBoundingClientRect();

  const vh = (window.visualViewport && window.visualViewport.height) ? window.visualViewport.height : window.innerHeight;
  const topBar = document.querySelector('#view-reader .top-bar');
  const footerDock = document.querySelector('footer.control-dock');

  const safeTop = (topBar && topBar.getBoundingClientRect().height > 0) ? (topBar.getBoundingClientRect().bottom + 14) : 96;
  // position: fixed 的 footer.control-dock 不能用 offsetParent 判斷，直接取其真實頂部座標 rect.top
  const footerTop = (footerDock && footerDock.getBoundingClientRect().height > 0) ? footerDock.getBoundingClientRect().top : vh;
  const rawBottom = Math.min(vh, footerTop);
  // 在 footer 頂部上方再留 36px 餘量，確保最後一個字的下邊緣完全露在 footer 之上
  const safeBottom = rawBottom - 36;

  if (rect.top >= safeTop && rect.bottom <= safeBottom && aheadRect.bottom <= safeBottom) {
    return;
  }

  const targetY = safeTop + Math.max(30, (safeBottom - safeTop) * 0.25);
  const deltaY = Math.round(rect.top - targetY);
  if (Math.abs(deltaY) < 8) return;

  const scroller = findScrollableAncestor(el);
  if (scroller === document.documentElement || scroller === document.body) {
    window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + deltaY)), behavior: 'smooth' });
  } else {
    scroller.scrollTo({ top: Math.max(0, Math.round(scroller.scrollTop + deltaY)), behavior: 'smooth' });
  }
}

function clearHighlight() {
  _lastHighlightedIdx = -1; storyContent.querySelectorAll('.token').forEach(el => el.classList.remove('active', 'sentence-active')); }
async function requestWakeLock() { try { if ('wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); document.getElementById('wake-badge').style.display = 'inline-block'; } } catch (e) {} }
function releaseWakeLock() { if (wakeLock) { wakeLock.release(); wakeLock = null; } document.getElementById('wake-badge').style.display = 'none'; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (!ttsAudioEl.paused) { requestWakeLock(); syncHighlightLoop(); }
    else if (isReadingAlong) { requestWakeLock(); }
  }
});
document.getElementById('btn-back').addEventListener('click', () => { ParentVoice.stopGuidedRecording(); stopTtsPlayback(); stopReadAlong(); recordedAudioEl.pause(); viewReader.classList.remove('active'); viewList.classList.add('active'); });

init();


function enableDesktopDragScroll(el) {
  if (!el || el.dataset.dragReady) return;
  el.dataset.dragReady = '1';
  let isDown = false, startX = 0, scrollLeft = 0, moved = false;

  el.addEventListener('mousedown', (e) => {
    isDown = true;
    moved = false;
    startX = e.pageX - el.offsetLeft;
    scrollLeft = el.scrollLeft;
  });
  window.addEventListener('mouseup', () => { isDown = false; });
  el.addEventListener('mousemove', (e) => {
    if (!isDown) return;
    const x = e.pageX - el.offsetLeft;
    const walk = x - startX;
    if (Math.abs(walk) > 5) moved = true;
    el.scrollLeft = scrollLeft - walk;
  });
  // 若剛才進行了拖拽動作，攔截隨後的按鈕 click 避免誤觸
  el.addEventListener('click', (e) => {
    if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; }
  }, true);
  // 滑鼠滾輪直接轉為橫向滾動
  el.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  }, { passive: false });
}

['manager-filter-bar', 'family-bar', 'level-tabs'].forEach(id => {
  enableDesktopDragScroll(document.getElementById(id));
});

document.getElementById('btn-open-guide')?.addEventListener('click', () => {
  if (typeof window.openLazyGuideModal === 'function') {
    window.openLazyGuideModal();
    return;
  }
  const s = document.createElement('script');
  s.src = './guide_modal.js?v=' + Date.now();
  s.onload = () => { if (typeof window.openLazyGuideModal === 'function') window.openLazyGuideModal(); };
  document.body.appendChild(s);
});


(function autoAdjustStoryPaddingForBanner() {
  const banner = document.getElementById('parent-rec-banner');
  const content = document.getElementById('story-content');
  if (!banner || !content) return;

  const syncPad = () => {
    const isVisible = banner.style.display !== 'none' && banner.offsetHeight > 0;
    const topOffset = isVisible ? (62 + banner.offsetHeight + 22) : 82;
    content.style.setProperty('padding-top', topOffset + 'px', 'important');
  };

  if (window.ResizeObserver) {
    new ResizeObserver(syncPad).observe(banner);
  }
  new MutationObserver(syncPad).observe(banner, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('resize', syncPad);
})();


window.syncBatchDeleteUI = () => {
  const allChks = Array.from(document.querySelectorAll('.rec-batch-chk'));
  const checked = allChks.filter(c => c.checked);
  const selAll = document.getElementById('chk-select-all-recs');
  const delBtn = document.getElementById('btn-batch-delete-recs');
  if (selAll) {
    selAll.checked = allChks.length > 0 && checked.length === allChks.length;
    selAll.indeterminate = checked.length > 0 && checked.length < allChks.length;
  }
  if (delBtn) {
    delBtn.textContent = `🗑️ 批量刪除 (${checked.length})`;
    delBtn.disabled = checked.length === 0;
    delBtn.style.opacity = checked.length === 0 ? '0.5' : '1';
  }
};

document.getElementById('chk-select-all-recs')?.addEventListener('change', (e) => {
  document.querySelectorAll('.rec-batch-chk').forEach(c => { c.checked = e.target.checked; });
  syncBatchDeleteUI();
});

document.getElementById('btn-batch-delete-recs')?.addEventListener('click', async () => {
  const ids = Array.from(document.querySelectorAll('.rec-batch-chk:checked')).map(c => c.value);
  if (ids.length === 0) return;
  const ok = await CustomUI.showConfirm({
    title: '🗑️ 批量刪除錄音',
    desc: `確定要永久刪除已選中的 ${ids.length} 筆錄音嗎？刪除後無法恢復喔。`,
    okText: `刪除 ${ids.length} 筆`,
    isDanger: true
  });
  if (!ok) return;
  for (const id of ids) {
    await ParentVoice.deleteRecording(id);
  }
  if (typeof SoundFX !== 'undefined') SoundFX.play('back', true);
  CustomUI.showToast(`🗑️ 已成功刪除 ${ids.length} 筆錄音`);
  await renderManagerList();
});


// 全域音頻互斥鎖：任何一個 <audio> 開始播放時，自動暫停其他所有正在播放的音頻，徹底防止多音軌重疊
document.addEventListener('play', (e) => {
  const current = e.target;
  if (!current || current.tagName !== 'AUDIO') return;
  document.querySelectorAll('audio').forEach(a => {
    if (a !== current && !a.paused) a.pause();
  });
  if (typeof ttsAudioEl !== 'undefined' && ttsAudioEl && ttsAudioEl !== current && !ttsAudioEl.paused) {
    stopTtsPlayback();
  }
}, true);


// 閱讀器內快捷切換故事（上一篇 / 下一篇 / 快速選書抽屜 / 左右滑動翻書）
async function switchRelativeStory(delta) {
  if (!allStories || allStories.length === 0 || !currentStory) return;
  const curIdx = allStories.findIndex(s => s.id === currentStory.id);
  const nextIdx = (curIdx + delta + allStories.length) % allStories.length;
  const target = allStories[nextIdx];
  if (typeof window.checkStoryCanOpen === 'function' && !window.checkStoryCanOpen(target.id)) return;
  const wasPlaying = !ttsAudioEl.paused;
  await openStory(target.id, false);
  if (wasPlaying) {
    requestWakeLock();
    ttsAudioEl.play().then(() => {
      const lbl = btnPlayTts.querySelector('.label');
      if (lbl) lbl.textContent = tUI('pause');
      syncHighlightLoop();
    }).catch(() => {});
  }
}

let switcherFilterLv = '1';

window.setSwitcherLv = async (lv) => {
  if (typeof window.checkLevelCanSelect === 'function' && !window.checkLevelCanSelect(lv)) return;
  switcherFilterLv = lv;
  await loadLevelStories(Number(lv));
  renderQuickStoryList();
};

window.renderQuickStoryList = () => {
  const listEl = document.getElementById('quick-story-list');
  const tabsEl = document.getElementById('switcher-level-tabs');
  const searchEl = document.getElementById('switcher-search-input');
  if (!listEl) return;

  const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  const titleKey = isEn ? 'en' : sId;
  const kw = (searchEl ? searchEl.value : '').trim().toLowerCase();

  if (tabsEl) {
    const tabDefs = [
      { id: '1', label: '🌱 Lv.1' },
      { id: '2', label: '🌿 Lv.2' },
      { id: '3', label: '🌳 Lv.3' },
      { id: '4', label: '💰 Lv.4' }
    ];
    tabsEl.innerHTML = tabDefs.map(t => {
      const act = String(switcherFilterLv) === t.id;
      const lvLocked = typeof window.isLevelLockedForUI === 'function' && window.isLevelLockedForUI(t.id);
      return `<button type="button" class="btn-mini" style="flex-shrink:0;padding:6px 12px;border-radius:14px;opacity:${lvLocked ? '0.55' : '1'};background:${act ? '#F59E0B' : '#F1F5F9'};color:${act ? '#FFF' : '#475569'};" data-mgr-act="setSwitcherLv" data-rec-id="${t.id}">${lvLocked ? '🔒 ' : ''}${t.label}</button>`;
    }).join('');
  }

  const targetLv = ['1', '2', '3', '4'].includes(String(switcherFilterLv)) ? String(switcherFilterLv) : '1';
  switcherFilterLv = targetLv;
  const lvlColors = { 1: '#10B981', 2: '#F59E0B', 3: '#8B5CF6', 4: '#EAB308' };
  const levelOnly = allStories.filter(st => String(st.level || 1) === targetLv);
  const indexedStories = levelOnly.map((st, idx) => ({ st, num: idx + 1 }));
  const filtered = indexedStories.filter(({ st, num }) => {
    if (!kw) return true;
    const allTitles = Object.values(st.titles || {}).join(' ').toLowerCase();
    return allTitles.includes(kw) || String(num) === kw || (`#${num}`).includes(kw);
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="color:#64748B;text-align:center;padding:24px 0;">${isEn ? 'No matching stories found' : '找不到符合的故事喔'}</p>`;
    return;
  }

  listEl.innerHTML = filtered.map(({ st, num }) => {
    const active = currentStory && st.id === currentStory.id;
    const locked = typeof window.isStoryLockedForUI === 'function' && window.isStoryLockedForUI(st.id);
    const tText = (st.titles && st.titles[titleKey]) || (st.titles && st.titles.hk) || st.id;
    const lv = st.level || 1;
    const rightBadge = locked
      ? `<span style="padding:2px 8px;border-radius:99px;background:#E2E8F0;color:#475569;font-size:11px;font-weight:800;flex-shrink:0;">🔒 ${isEn ? 'Locked' : '未解鎖'}</span>`
      : `<span style="font-size:15px;flex-shrink:0;">${active ? '📖' : '👉'}</span>`;
    return `
      <div class="quick-story-item ${active ? 'active' : ''}" role="button" tabindex="0" onclick="window.selectQuickStory && window.selectQuickStory('${st.id}')" style="${locked ? 'opacity:0.52;' : ''}" data-rec-id="${st.id}">
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <span style="background:${lvlColors[lv] || '#10B981'};color:#fff;font-size:11px;font-weight:bold;padding:3px 7px;border-radius:9px;flex-shrink:0;">Lv.${lv}</span>
          <span style="font-size:15px;font-weight:800;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${num}. ${tText}</span>
        </div>
        ${rightBadge}
      </div>`;
  }).join('');
};

async function openQuickStorySwitcher() {
  const modal = document.getElementById('modal-story-switcher');
  const titleEl = document.getElementById('switcher-title');
  const searchEl = document.getElementById('switcher-search-input');
  const rndBtn = document.getElementById('btn-switcher-random');
  if (!modal) return;

  if (typeof window.getHighestUnlockedLevel === 'function') {
    switcherFilterLv = String(window.getHighestUnlockedLevel());
  } else {
    switcherFilterLv = String((currentStory && currentStory.level) || selectedLevel || 1);
  }
  if (!['1', '2', '3', '4'].includes(String(switcherFilterLv))) {
    switcherFilterLv = '1';
  }
  await loadLevelStories(Number(switcherFilterLv));

  const isEn = VOICE_PREFS.at(voiceIdx).id === 'en';
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  if (titleEl) titleEl.textContent = isEn ? '📚 Switch Story' : (sId === 'cn' ? '📚 快速切换故事' : '📚 快速切換故事');
  if (searchEl) {
    searchEl.value = '';
    searchEl.placeholder = isEn ? '🔍 Search title or number...' : (sId === 'cn' ? '🔍 输入故事名称或编号...' : '🔍 輸入故事名稱或編號...');
  }
  if (rndBtn) rndBtn.textContent = isEn ? '🎲 Random' : (sId === 'cn' ? '🎲 随机抽一篇' : '🎲 隨機抽一篇');

  renderQuickStoryList();
  modal.classList.remove('hidden');
  setTimeout(() => {
    const activeItem = document.querySelector('#quick-story-list .quick-story-item.active');
    if (activeItem) activeItem.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 50);
}

document.getElementById('btn-switcher-random')?.addEventListener('click', () => {
  if (!allStories || allStories.length === 0) return;
  const unlockedAll = allStories.filter(s => !(typeof window.isStoryLockedForUI === 'function' && window.isStoryLockedForUI(s.id)));
  const basePool = unlockedAll.length > 0 ? unlockedAll : allStories;
  const pool = basePool.length > 1 ? basePool.filter(s => !currentStory || s.id !== currentStory.id) : basePool;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (pick) selectQuickStory(pick.id);
});

window.selectQuickStory = async (storyId) => {
  if (typeof window.checkStoryCanOpen === 'function' && !window.checkStoryCanOpen(storyId)) return;
  document.getElementById('modal-story-switcher')?.classList.add('hidden');
  if (typeof SoundFX !== 'undefined') SoundFX.play('open_story', true);
  await openStory(storyId, false);
};

document.getElementById('btn-prev-story')?.addEventListener('click', () => switchRelativeStory(-1));
document.getElementById('btn-next-story')?.addEventListener('click', () => switchRelativeStory(1));

// 點擊頂部專屬「📚 目錄」按鈕開啟快速選書抽屜
document.getElementById('btn-open-catalog')?.addEventListener('click', () => {
  openQuickStorySwitcher();
});

// 支援手機/iPad 左右滑動手勢切換上下篇故事
let touchStartX = 0, touchStartY = 0;
viewReader?.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }
}, { passive: true });

viewReader?.addEventListener('touchend', (e) => {
  if (e.changedTouches.length !== 1) return;
  if (isReadingAlong || (typeof ParentVoice !== 'undefined' && ParentVoice.isRecording && ParentVoice.isRecording())) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.8) {
    if (typeof SoundFX !== 'undefined') SoundFX.play('pop', true);
    switchRelativeStory(dx < 0 ? 1 : -1);
  }
}, { passive: true });



function ensurePluginSettingsRendered() {
  const modal = document.getElementById('modal-settings');
  if (!modal) return;
  let host = document.getElementById('plugin-settings-container');
  if (!host) {
    host = document.createElement('div');
    host.id = 'plugin-settings-container';
  }
  host.style.position = 'static';
  const allRows = modal.querySelectorAll('.setting-row');
  let lastBaseRow = null;
  for (let i = 0; i < allRows.length; i++) {
    if (!allRows[i].closest('#plugin-settings-container')) {
      lastBaseRow = allRows[i];
    }
  }
  if (lastBaseRow) {
    lastBaseRow.after(host);
  }
  if (typeof PluginManager !== 'undefined') {
    PluginManager.registerMeta({
    id: 'leaderboard', src: './plugins/leaderboard.js?v=4',
    titles: { hk: '🏆 家庭閱讀排行榜', tw: '🏆 家庭閱讀排行榜', cn: '🏆 家庭阅读排行榜', en: '🏆 Reading Leaderboard' },
    descs: { hk: '根據家庭成員通關解鎖的故事總數量與各語言進度進行排名', tw: '根據家庭成員通關解鎖的故事總數量與各語言進度進行排名', cn: '根据家庭成员通关解锁的故事总数量与各语言进度进行排名', en: 'Rank family learners by total stories cleared & unlocked' }
  });
  PluginManager.renderSettingsSection();
  }
}
document.getElementById('btn-open-settings')?.addEventListener('click', ensurePluginSettingsRendered);
ensurePluginSettingsRendered();

// 統一安全事件委派：徹底消除內聯 onclick 字串引號轉義導致的 SyntaxError
document.body.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mgr-act]');
  if (!btn) return;
  const act = btn.dataset.mgrAct;
  const recId = btn.dataset.recId;
  if (typeof window[act] === 'function') {
    window[act](recId);
  }
});

if (typeof PluginManager !== 'undefined') {
  PluginManager.registerMeta({ id: 'data_migration', defaultEnabled: true, src: './plugins/data_migration.js?v=1', titles: { hk: '💾 數據備份與遷移', tw: '💾 數據備份與遷移', cn: '💾 数据备份与迁移', en: '💾 Data Backup & Migration' }, descs: { hk: '一鍵導出/導入成員檔案、闖關解鎖進度與錄音，方便跨設備與環境遷移', tw: '一鍵導出/導入成員檔案、闖關解鎖進度與錄音，方便跨設備與環境遷移', cn: '一键导出/导入成员档案、闯关解锁进度与录音，方便跨设备与环境迁移', en: 'Export & import profiles, unlock progress & recordings across environments' } });
  PluginManager.registerMeta({ id: 'gdrive', src: './plugins/gdrive.js?v=42', titles: { hk: '☁️ Google Drive 同步', tw: '☁️ Google Drive 同步', cn: '☁️ Google Drive 同步', en: '☁️ Google Drive Sync' }, descs: { hk: '啟用後可在錄音庫備份或還原家庭錄音', tw: '啟用後可在錄音庫備份或還原家庭錄音', cn: '启用后可在录音库备份或还原家庭录音', en: 'Backup & restore recordings via Google Drive' } });
  PluginManager.registerMeta({
    id: 'leaderboard', src: './plugins/leaderboard.js?v=4',
    titles: { hk: '🏆 家庭閱讀排行榜', tw: '🏆 家庭閱讀排行榜', cn: '🏆 家庭阅读排行榜', en: '🏆 Reading Leaderboard' },
    descs: {
      hk: '根據家庭成員錄音與完讀次數統計星星積分與獎牌排名',
      tw: '根據家庭成員錄音與完讀次數統計星星積分與獎牌排名',
      cn: '根据家庭成员录音与完读次数统计星星积分与奖牌排名',
      en: 'Track family reading stars, recordings & medals'
    }
  });
  PluginManager.renderSettingsSection();
}

/* ==================== 右側設定抽屜：全站雙入口 + 跟手阻尼滑關 + Esc 關閉 ==================== */
(() => {
  const modal = document.getElementById('modal-settings');
  const card = modal ? modal.querySelector('.modal-card') : null;
  if (!modal || !card) return;

  // 1. 在首頁頂欄右上角同步加入「⚙️」設定按鈕，讓家長選書時也能直接滑出設定抽屜
  const listTopBar = document.querySelector('#view-list .top-bar');
  if (listTopBar && !document.getElementById('btn-open-settings-home')) {
    const homeSetBtn = document.createElement('button');
    homeSetBtn.id = 'btn-open-settings-home';
    homeSetBtn.type = 'button';
    homeSetBtn.title = '設定';
    homeSetBtn.textContent = '⚙️';
    homeSetBtn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#1E293B;font-size:16px;cursor:pointer;flex-shrink:0;margin-left:6px;';
    homeSetBtn.addEventListener('click', () => {
      if (typeof PluginManager !== 'undefined') PluginManager.renderSettingsSection();
      modal.classList.remove('hidden');
    });
    listTopBar.appendChild(homeSetBtn);
  }

  // 2. 點擊遮罩或按下 Esc 鍵關閉抽屜
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      modal.classList.add('hidden');
    }
  });

  // 3. 跟手阻尼右滑關閉（背景遮罩透明度隨手指滑動距離即時漸淡）
  let startX = 0, startY = 0, dragging = false;
  card.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dragging = true;
    card.style.transition = 'none';
    modal.style.transition = 'none';
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (dx > 8 && Math.abs(dx) > Math.abs(dy)) {
      card.style.transform = `translateX(${dx}px)`;
      const ratio = Math.max(0, 1 - dx / card.offsetWidth);
      modal.style.backgroundColor = `rgba(15, 23, 42, ${(0.20 * ratio).toFixed(3)})`;
    }
  }, { passive: true });

  card.addEventListener('touchend', (e) => {
    if (!dragging) return;
    dragging = false;
    card.style.transition = '';
    modal.style.transition = '';
    modal.style.backgroundColor = '';
    const dx = e.changedTouches[0].clientX - startX;
    if (dx > 70) {
      card.style.transform = '';
      modal.classList.add('hidden');
    } else {
      card.style.transform = '';
    }
  });
})();

/* ==================== 懸浮滾動條自動顯隱控制 ==================== */
(() => {
  const timers = new WeakMap();
  document.addEventListener('scroll', (e) => {
    const el = e.target;
    if (!el || !el.classList) return;
    el.classList.add('is-scrolling');
    clearTimeout(timers.get(el));
    timers.set(el, setTimeout(() => el.classList.remove('is-scrolling'), 900));
  }, true);
})();

/* ==================== 故事閱讀頁頂欄閱讀進度條與滾動微縮 ==================== */
(() => {
  const readerView = document.getElementById('view-reader');
  const header = readerView ? readerView.querySelector('.reader-header') : null;
  if (!readerView || !header || document.getElementById('reader-progress-bar')) return;

  const bar = document.createElement('div');
  bar.id = 'reader-progress-bar';
  header.appendChild(bar);

  const updateProgress = () => {
    const scrollTop = readerView.scrollTop || window.scrollY || 0;
    const maxScroll = Math.max(1, readerView.scrollHeight - readerView.clientHeight);
    const pct = Math.min(100, Math.max(0, (scrollTop / maxScroll) * 100));
    bar.style.width = pct.toFixed(1) + '%';
    header.classList.toggle('is-compact', scrollTop > 28);
  };

  readerView.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('scroll', updateProgress, { passive: true });
})();
