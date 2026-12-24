if (typeof window.tUI !== 'function') { window.tUI = function(k) { return (window.tI18n ? window.tI18n(k) : k); }; }
window.APP_BASE = (() => {
  try { return new URL('./', window.location.href).pathname; } catch { return './'; }
})();
// [Zero-404 Meta Proxy] 攔截單篇 story_xxx.json 請求並直接從 allStories 返回 200
if (typeof window !== 'undefined' && window.fetch && !window.__storyMetaProxyInstalled) {
  window.__storyMetaProxyInstalled = true;
  const _origFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    const m = urlStr.match(/\/stories\/(story_\d+)\.json(?:\?.*)?$/);
    if (m && typeof allStories !== 'undefined' && Array.isArray(allStories)) {
      const hit = allStories.find(s => s && s.id === m[1]);
      if (hit) {
        return new Response(JSON.stringify(hit), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    }
    return _origFetch(input, init);
  };
}

// ==================== 全域靜態資源路徑配置（支援一鍵切換本地或 CDN） ====================
window.READING_ASSET_CONFIG = Object.assign({
  storiesDir: './stories',
  audioDir: './assets/audio',
  wordsDir: './assets/words',
  coversDir: './assets/covers',
  defaultLangs: ['hk', 'tw', 'cn', 'en']
}, window.READING_ASSET_CONFIG || {});

function resolveReadingAsset(dirKey, relOrName) {
  if (!relOrName || typeof relOrName !== 'string') return relOrName;
  if (/^(https?:|data:|blob:)/i.test(relOrName)) return relOrName;
  const rawBase = (window.READING_ASSET_CONFIG && window.READING_ASSET_CONFIG[dirKey]) || '';
  const base = rawBase.replace(new RegExp('/+$'), '');
  const cleanName = relOrName
    .replace(new RegExp('^/?(?:[^/]+/)*assets/(covers|audio|words)/', 'i'), '')
    .replace(new RegExp('^\\.?/?assets/(covers|audio|words)/', 'i'), '')
    .replace(new RegExp('^\\./'), '');
  if (!base) return relOrName.startsWith('/') ? relOrName : (window.APP_BASE || './') + cleanName;
  const normBase = base.startsWith('./assets/') ? (window.APP_BASE || './') + base.slice(2) : base;
  return normBase + '/' + cleanName;
}
window.resolveReadingAsset = resolveReadingAsset;


// ==================== 高速並行懶加載 + 背景閒時預載引擎 ====================
const _storyTrackCache = new Map();
const _storyMetaCache = new Map();

function getStoryBaseFolder(storyId) {
  const meta = Array.isArray(allStories) ? allStories.find(s => s.id === storyId) : null;
  if (meta && meta.url && meta.url.includes('/')) {
    return meta.url.replace(/\/[^\/]+$/, '');
  }
  return (window.READING_ASSET_CONFIG && window.READING_ASSET_CONFIG.storiesDir) || './assets/stories';
}

function hydrateCompactTrack(trData) {
  if (!trData || (trData._v !== 2 && trData._v !== 3) || !Array.isArray(trData.tokens)) return trData;
  const isV3 = trData._v === 3;
  trData.tokens = trData.tokens.map(row => {
    if (!Array.isArray(row)) return row;
    if (row.length === 1 && row[0] === 0) return { isBreak: true };
    const txt = row[0];
    const st = isV3 ? (row[1] / 1000) : row[1];
    const ed = isV3 ? (row[2] / 1000) : row[2];
    const est = isV3 ? (row[3] / 1000) : row[3];
    const eed = isV3 ? (row[4] / 1000) : row[4];
    const wa = row[5];
    const isPunct = isV3 ? (wa === '' || wa === null || wa === undefined) : !!row[6];
    const d = (isV3 ? row[6] : row[7]) || {};
    const obj = {
      text: txt,
      text_hk: d.hk !== undefined ? d.hk : txt,
      text_tw: d.tw !== undefined ? d.tw : (d.hk !== undefined ? d.hk : txt),
      text_cn: d.cn !== undefined ? d.cn : txt,
      isPunct: isPunct,
      start: st,
      end: ed,
      exactStart: est,
      exactEnd: eed
    };
    if (wa) {
      const wFile = /^[a-f0-9]{8,32}$/i.test(wa) ? `${wa}.mp3` : wa;
      const _bcpMap = { 'zh-hk': 'hk', 'zh-tw': 'tw', 'zh-cn': 'cn', 'en-us': 'en', 'ja-jp': 'ja' };
      const _audioPrefix = (typeof trData.audioUrl === 'string' && trData.audioUrl.includes('/'))
        ? trData.audioUrl.replace(/^\/+/, '').split('/')[0]
        : '';
      const activeLangDir = trData.wordsSubDir
        || ((typeof langCode !== 'undefined' && langCode) ? langCode : '')
        || _audioPrefix
        || _bcpMap[String(trData.lang || '').toLowerCase()]
        || 'hk';
      const normalizedWFile = (wFile && !String(wFile).includes('/')) ? `${activeLangDir}/${wFile}` : wFile;
      obj.wordAudio = resolveReadingAsset('wordsDir', normalizedWFile);
    }
    return obj;
  });
  if (trData.audioUrl) trData.audioUrl = resolveReadingAsset('audioDir', trData.audioUrl);
  if (trData.exactAudioUrl) trData.exactAudioUrl = resolveReadingAsset('audioDir', trData.exactAudioUrl);
  delete trData._v;
  return trData;
}

function hydrateStoryMeta(st) {
  if (!st || typeof st !== 'object') return st;
  if (st.cover) st.cover = resolveReadingAsset('coversDir', st.cover);
  if (st.titles && typeof st.titles === 'object') {
    for (const [k, v] of Object.entries(st.titles)) {
      if (v && !st['title_' + k]) st['title_' + k] = v;
    }
    if (!st.title_tw && st.title_hk) st.title_tw = st.title_hk;
    if (!st.title && (st.title_hk || st.title_cn || st.title_en)) {
      st.title = st.title_hk || st.title_cn || st.title_en;
    }
  }
  if (st.title && !st.title_hk) st.title_hk = st.title;
  if (!st.tracks) st.tracks = {};
  return st;
}

async function ensureStoryTrackLoaded(storyObj, langId) {
  if (!storyObj) return null;
  if (!storyObj.tracks) storyObj.tracks = {};
  const targetLang = langId || (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk') || 'hk';
  if (storyObj.tracks[targetLang] && Array.isArray(storyObj.tracks[targetLang].tokens)) {
    return storyObj.tracks[targetLang];
  }
  const cacheKey = `${storyObj.id}__${targetLang}`;
  if (_storyTrackCache.has(cacheKey)) {
    const cached = await _storyTrackCache.get(cacheKey);
    if (cached) storyObj.tracks[targetLang] = cached;
    return cached;
  }
  const subFile = storyObj.trackFiles && storyObj.trackFiles[targetLang];
  const baseFolder = (storyObj._baseUrl && storyObj._baseUrl.includes('/'))
    ? storyObj._baseUrl.replace(/\/[^\/]+$/, '')
    : getStoryBaseFolder(storyObj.id);
  const trackUrl = subFile ? `${baseFolder}/${subFile}` : `${baseFolder}/${storyObj.id}_${targetLang}.json`;

  const p = fetch(trackUrl)
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(trData => {
      hydrateCompactTrack(trData);
      storyObj.tracks[targetLang] = trData;
      return trData;
    })
    .catch(err => {
      _storyTrackCache.delete(cacheKey);
      console.warn('獨立語言軌道載入失敗:', trackUrl, err);
      return null;
    });
  _storyTrackCache.set(cacheKey, p);
  return await p;
}

function scheduleIdlePrefetch(storyObj, curLang) {
  if (!storyObj || typeof VOICE_PREFS === 'undefined') return;
  const runPrefetch = () => {
    // 1. 預載當前故事的「下一個切換語音」，讓切換語言實現 0ms 瞬切
    const nextVoice = VOICE_PREFS[(voiceIdx + 1) % VOICE_PREFS.length];
    if (nextVoice && nextVoice.id !== curLang) {
      ensureStoryTrackLoaded(storyObj, nextVoice.id);
    }
    // 2. 預載同等級的「下一篇故事」主檔與當前語言軌道，讓連播零等待
    if (Array.isArray(allStories) && allStories.length > 1) {
      const idx = allStories.findIndex(s => s.id === storyObj.id);
      const nextSt = idx >= 0 ? allStories[(idx + 1) % allStories.length] : null;
      if (nextSt && nextSt.id !== storyObj.id && !(typeof window.isStoryLockedForUI === 'function' && window.isStoryLockedForUI(nextSt.id))) {
        const nextUrl = nextSt.url || `${getStoryBaseFolder(nextSt.id)}/${nextSt.id}.json`;
        if (!_storyMetaCache.has(nextSt.id)) {
          _storyMetaCache.set(nextSt.id, fetch(nextUrl).then(r => r.ok ? r.json() : null).catch(() => null));
        }
        ensureStoryTrackLoaded({ ...nextSt, _baseUrl: nextUrl }, curLang);
      }
    }
  };
  if ('requestIdleCallback' in window) {
    requestIdleCallback(runPrefetch, { timeout: 2500 });
  } else {
    setTimeout(runPrefetch, 1200);
  }
}

window.ensureStoryTrackLoaded = ensureStoryTrackLoaded;
window.scheduleIdlePrefetch = scheduleIdlePrefetch;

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
Object.defineProperties(window, { lastKidBlob: { value: null, writable: true, configurable: true }, lastKidTimings: { value: {}, writable: true, configurable: true } });
const LEVEL_LIST_API = (lvl) => `./stories/level_${lvl}.json`;
const levelStoriesCache = {};
const DETAIL_API = (id) => {
  const cached = Array.isArray(allStories) ? allStories.find(s => s && s.id === id) : null;
  if (cached) return 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(cached));
  const num = parseInt(String(id).replace(/\D/g, ''), 10) || 1;
  const estLv = Math.max(1, Math.ceil(num / 20));
  return `./stories/level_${typeof currentLevel !== 'undefined' ? currentLevel : estLv}.json`;
};

let allStories = [], currentStory = null;
let wakeLock = null;
let recognition = null, mediaRecorder = null, audioChunks = [], readCursor = 0; Object.defineProperty(window, 'isReadingAlong', { value: false, writable: true, configurable: true });

// 語音偏好（完全由後端 languages.json 動態填充，此處僅留單一安全兜底防啟動瞬間越界）
const VOICE_PREFS = [
  { id: 'hk', label: '🗣️ 粵語', bcp47: 'zh-HK' }
];

window.resolveVoiceBcp47 = function(vId) {
  const hit = Array.isArray(VOICE_PREFS) ? VOICE_PREFS.find(v => v.id === vId) : null;
  if (hit && hit.bcp47) return hit.bcp47;
  return String(vId || 'zh-HK');
};

window.isNonChineseVoice = function(vId) {
  const id = String(vId || '').toLowerCase();
  if (typeof VOICE_PREFS !== 'undefined' && Array.isArray(VOICE_PREFS)) {
    const found = VOICE_PREFS.find(v => String(v.id || '').toLowerCase() === id);
    if (found && typeof found.hasScriptVariants === 'boolean') {
      return !found.hasScriptVariants;
    }
  }
  return id === 'en' || id === 'ja' || (!id.startsWith('hk') && !id.startsWith('tw') && !id.startsWith('cn') && !id.startsWith('zh'));
};

function isNonChineseVoice(vId) {
  return window.isNonChineseVoice(vId);
}

async function syncDynamicLanguages() {
  try {
    const baseDir = (window.READING_ASSET_CONFIG && window.READING_ASSET_CONFIG.storiesDir) || './stories';
    const res = await fetch(`${baseDir.replace(/\/$/, '')}/languages.json?t=${Date.now()}`);
    if (!res.ok) return;
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return;

    const prevVoiceId = (VOICE_PREFS[voiceIdx] && VOICE_PREFS[voiceIdx].id) || localStorage.getItem('reading_voiceId') || 'hk';
    VOICE_PREFS.length = 0;
    list.forEach((item) => {
      if (!item || !item.code) return;
      const rawLabel = String(item.label || item.code).trim();
      const label = /^🗣️/.test(rawLabel) ? rawLabel : `🗣️ ${rawLabel}`;
      VOICE_PREFS.push({ id: String(item.code), label, bcp47: String(item.bcp47 || item.code) });
    });

    if (window.READING_ASSET_CONFIG) {
      window.READING_ASSET_CONFIG.defaultLangs = VOICE_PREFS.map((v) => v.id);
    }
    const hasSavedVoice = localStorage.getItem('reading_voiceId') !== null || localStorage.getItem('reading_voiceIdx') !== null;
    if (hasSavedVoice) {
      const targetVoiceId = localStorage.getItem('reading_voiceId') || prevVoiceId;
      const restoredIdx = VOICE_PREFS.findIndex((v) => v.id === targetVoiceId);
      if (restoredIdx !== -1) voiceIdx = restoredIdx;
      else if (voiceIdx >= VOICE_PREFS.length) voiceIdx = 0;
    } else {
      // 首次訪問：根據瀏覽器區域設定（navigator.languages）與動態 bcp47 自動匹配最佳語言
      const navLangs = (Array.isArray(navigator.languages) && navigator.languages.length > 0)
        ? navigator.languages
        : [navigator.language || ''];
      let matchedIdx = -1;
      for (const rawNav of navLangs) {
        const nav = String(rawNav || '').trim().toLowerCase();
        if (!nav) continue;
        // 1) 完整區域碼精準匹配（如 zh-hk, zh-tw, zh-cn, en-us, ja-jp）
        matchedIdx = VOICE_PREFS.findIndex(v => String(v.bcp47 || '').toLowerCase() === nav || String(v.id || '').toLowerCase() === nav);
        if (matchedIdx !== -1) break;
        // 2) 繁簡中文區域特例（zh-mo / yue -> zh-hk; zh-hant -> zh-tw/zh-hk; zh-sg / zh-hans -> zh-cn）
        if (nav === 'zh-mo' || nav.startsWith('yue')) {
          matchedIdx = VOICE_PREFS.findIndex(v => String(v.bcp47 || '').toLowerCase() === 'zh-hk');
        } else if (nav === 'zh-sg' || nav.includes('hans')) {
          matchedIdx = VOICE_PREFS.findIndex(v => String(v.bcp47 || '').toLowerCase() === 'zh-cn');
        } else if (nav.includes('hant')) {
          matchedIdx = VOICE_PREFS.findIndex(v => ['zh-hk', 'zh-tw'].includes(String(v.bcp47 || '').toLowerCase()));
        }
        if (matchedIdx !== -1) break;
        // 3) 語言主碼前綴匹配（如 en-gb -> en-us, fr-ca -> fr-fr）
        const primary = nav.split('-')[0];
        matchedIdx = VOICE_PREFS.findIndex(v => String(v.bcp47 || '').toLowerCase().split('-')[0] === primary);
        if (matchedIdx !== -1) break;
      }
      voiceIdx = matchedIdx !== -1 ? matchedIdx : 0;
      const autoVoice = VOICE_PREFS[voiceIdx];
      if (autoVoice) {
        localStorage.setItem('reading_voiceId', autoVoice.id);
        localStorage.setItem('reading_voiceIdx', String(voiceIdx));
        // 若首次未設定字形偏好且匹配到中文區域，同步自動對齊繁簡字形（hk / tw / cn）
        if (localStorage.getItem('reading_scriptIdx') === null && typeof SCRIPT_PREFS !== 'undefined') {
          const sMatch = SCRIPT_PREFS.findIndex(s => s.id === autoVoice.id);
          if (sMatch !== -1) {
            scriptIdx = sMatch;
            localStorage.setItem('reading_scriptIdx', String(scriptIdx));
          }
        }
      }
    }
    if (typeof syncPrefButtons === 'function') syncPrefButtons();
    if (typeof applyStaticI18N === 'function') applyStaticI18N();
  } catch (e) {
    console.warn('syncDynamicLanguages fallback:', e);
  }
}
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
  { rate: 1.2, label: '🚀 1.2x' },
  { rate: 1.5, label: '⚡ 1.5x' },
  { rate: 2.0, label: '🔥 2.0x' }
];
const REPEAT_MODES = [
  { id: 'none', label: '⏹️ 單篇' },
  { id: 'single', label: '🔂 單篇循環' },
  { id: 'list', label: '🔁 連續循環' },
  { id: 'random', label: '🔀 隨機循環' }
];

let voiceIdx = Math.min(Number(localStorage.getItem('reading_voiceIdx')) || 0, VOICE_PREFS.length - 1);
let scriptIdx = Number(localStorage.getItem('reading_scriptIdx')) || 0;
let speedIdx = Number(localStorage.getItem('reading_speedIdx')) || 0;
let playMode = localStorage.getItem('reading_playMode') || 'exact';
let repeatIdx = Number(localStorage.getItem('reading_repeatIdx')) || 0;

const viewList = document.getElementById('view-list');
const viewReader = document.getElementById('view-reader');
const storyGrid = document.getElementById('story-grid');
const storyContent = document.getElementById('story-content');
var btnPlayTts = document.getElementById('btn-play-tts');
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
      const fallbackTutorLabel = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) ? `${curTutor.avatar} ${FamilyManager.getDisplayName(curTutor)}'s Voice` : `${curTutor.avatar} ${FamilyManager.getDisplayName(curTutor)}的聲音`;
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
    localStorage.setItem('reading_voiceIdx', voiceIdx); if (VOICE_PREFS[voiceIdx]) localStorage.setItem('reading_voiceId', VOICE_PREFS[voiceIdx].id);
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


// [Extracted to listen_story.js]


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
      s.src = './watermark_plugin.js?v=1798103831';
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
document.getElementById('btn-sound-fx')?.addEventListener('click', async () => {
  if (typeof SoundFX !== 'undefined') SoundFX.toggle();
  syncSoundFxUI();
});

if (typeof PluginManager !== 'undefined') {
    PluginManager.registerMeta({ id: 'read_along', defaultEnabled: true, src: './plugins/read_along.js?v=1798103831', titles: { hk: '🎤 自己讀跟讀與錄音', tw: '🎤 自己讀跟讀與錄音', cn: '🎤 自己读跟读与录音', en: '🎤 Read-Along & Voice Recording' }, descs: { hk: '提供「提詞跟讀」與「語音識別跟讀」雙模式，錄音自動保存並參與闖關解鎖', tw: '提供「提詞跟讀」與「語音識別跟讀」雙模式，錄音自動保存並參與闖關解鎖', cn: '提供「提词跟读」与「语音识别跟读」双模式，录音自动保存并参与闯关解锁', en: 'Dual-mode Read Along (Prompted & Speech Match) with recording & progression' } });
  PluginManager.registerMeta({ id: 'story_progression', defaultEnabled: true, src: './plugins/story_progression.js?v=1798103831', titles: { hk: '🔒 故事順序闖關解鎖', tw: '🔒 故事順序闖關解鎖', cn: '🔒 故事顺序闯关解锁', en: '🔒 Sequential Story Unlock' }, descs: { hk: '完成前一個故事後才解鎖下一個（支持按孩子獨立記錄進度）', tw: '完成前一個故事後才解鎖下一個（支持按孩子獨立記錄進度）', cn: '完成前一个故事后才解锁下一个（支持按孩子独立记录进度）', en: 'Unlock stories sequentially after completing the previous one' } });
  
  PluginManager.registerMeta({ id: 'reward_hub', defaultEnabled: true, src: './plugins/reward_hub.js?v=1798103831', titles: { hk: '💰 獎賞與禮物兌換中心（總控）', tw: '💰 獎賞與禮物兌換中心（總控）', cn: '💰 奖赏与礼物兑换中心（总控）', en: '💰 Reward & Gift Hub (Master)' }, descs: { hk: '總控插件：記錄用戶獲得的獎賞金幣，並統籌所有獎賞與兌換禮物子插件', tw: '總控插件：記錄用戶獲得的獎賞金幣，並統籌所有獎賞與兌換禮物子插件', cn: '总控插件：记录用户获得的奖赏金币，并统筹所有奖赏与兑换礼物子插件', en: 'Master Plugin: tracks reward coins and manages all reward & gift sub-plugins' } });
  PluginManager.registerMeta({ id: 'parent_lock', defaultEnabled: true, src: './plugins/parent_lock.js?v=1798103831', titles: { hk: '🛡️ 家長防作弊安全鎖', tw: '🛡️ 家長防作弊安全鎖', cn: '🛡️ 家长防作弊安全锁', en: '🛡️ Parent Anti-Cheat Lock' }, descs: { hk: '展開高級設定、手動調整金幣或編輯成員前需家長密碼或算術驗證，防止兒童自行修改規則', tw: '展開高級設定、手動調整金幣或編輯成員前需家長密碼或算術驗證，防止兒童自行修改規則', cn: '展开高级设置、手动调整金币或编辑成员前需家长密码或算术验证，防止儿童自行修改规则', en: 'Requires Parent PIN or math check before opening settings, adjusting coins, or editing members' } });

  
  PluginManager.registerMeta({ id: 'daily_checkin', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/daily_checkin.js?v=1798103831', titles: { hk: '📅 每日簽到領金幣', tw: '📅 每日簽到領金幣', cn: '📅 每日签到领金币', en: '📅 Daily Check-in Coin' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：每天可點擊領取指定數量金幣（預設 1 金幣）', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：每天可點擊領取指定數量金幣（預設 1 金幣）', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：每天可点击领取指定数量金币（默认 1 金币）', en: 'Sub-plugin (Requires Reward & Gift Hub): click daily to claim coins (default 1 coin)' } });
  PluginManager.registerMeta({ id: 'daily_reward', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/daily_reward.js?v=1798103831', titles: { hk: '🎁 每日通關賺金幣任務', tw: '🎁 每日通關賺金幣任務', cn: '🎁 每日通关赚金币任务', en: '🎁 Daily Pass Coin Quest' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：每日通過 N 關新故事即可獲得獎賞金幣（預設 5 關獎 3 金幣）', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：每日通過 N 關新故事即可獲得獎賞金幣（預設 5 關獎 3 金幣）', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：每日通过 N 关新故事即可获得奖赏金币（默认 5 关奖 3 金币）', en: 'Sub-plugin (Requires Reward & Gift Hub): pass N new stories daily to earn coins (default 5 stories = 3 coins)' } });
  PluginManager.registerMeta({ id: 'gift_network_unlock', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/gift_network_unlock.js?v=1798103831', titles: { hk: '🌐 網絡開啟（兌換禮物）', tw: '🌐 網絡開啟（兌換禮物）', cn: '🌐 开启网络（兑换礼物）', en: '🌐 Enable Network (Gift)' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：消耗金幣兌換「開啟網路」按鈕視窗，倒數 10 秒自動關閉（預設 5 金幣）', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：消耗金幣兌換「開啟網路」按鈕視窗，倒數 10 秒自動關閉（預設 5 金幣）', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：消耗金币兑换「开启网络」按钮视窗，倒数 10 秒自动关闭（默认 5 金币）', en: 'Sub-plugin (Requires Reward & Gift Hub): spend coins to open the Enable Network window with 10s countdown (default 5 coins)' } });
PluginManager.registerMeta({ id: 'gift_game_hall', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/gift_game_hall.js?v=1798103831', titles: { hk: '🎮 遊戲大廳（兌換禮物）', tw: '🎮 遊戲大廳（兌換禮物）', cn: '🎮 游戏大厅（兑换礼物）', en: '🎮 Game Hall (Gift)', ja: '🎮 ゲームホール（ギフト）' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：消耗金幣兌換開啟 games/index.html 遊戲大廳，倒數計時結束自動關閉（預設 2 金幣 / 5 分鐘）', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：消耗金幣兌換開啟 games/index.html 遊戲大廳，倒數計時結束自動關閉（預設 2 金幣 / 5 分鐘）', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：消耗金币兑换开启 games/index.html 游戏大厅，倒数计时结束自动关闭（默认 2 金币 / 5 分钟）', en: 'Sub-plugin (Requires Reward & Gift Hub): spend coins to open games/index.html Game Hall with countdown auto-close (default 2 coins / 5 mins)', ja: 'サブプラグイン（ごほうびセンター連携）：コインを使って games/index.html ゲームホールを開き、制限時間後に自動で閉じます（初期値 2コイン / 5分）' } });
PluginManager.registerMeta({ id: 'parent_behavior_reward', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/parent_behavior_reward.js?v=1798103831', titles: { hk: '🏅 家長好習慣頒獎台（手動獎金幣）', tw: '🏅 家長好習慣頒獎台（手動獎金幣）', cn: '🏅 家长好习惯颁奖台（手动奖金币）', en: '🏅 Parent Behavior Reward (Manual Coins)', ja: '🏅 良い行いごほうび（手動コイン授与）' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：家長輸入密碼後，可為指定小朋友因表現良好、學習進步、鍛煉身體、不挑食或自主學習等自訂項目發放獎勵金幣', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：家長輸入密碼後，可為指定小朋友因表現良好、學習進步、鍛煉身體、不挑食或自主學習等自訂項目發放獎勵金幣', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：家长输入密码后，可为指定小朋友因表现良好、学习进步、锻炼身体、不挑食或自主学习等自定义项目发放奖励金币', en: 'Sub-plugin (Requires Reward & Gift Hub): parents verify PIN to award coins to specific kids for good habits, study progress, exercise, healthy eating, and custom items', ja: 'サブプラグイン（ごほうびセンター連携）：保護者パスワード確認後、学習の進歩・運動・完食・自主学習などカスタム項目でお子さまにコインを授与できます' } });
PluginManager.registerMeta({ id: 'gift_physical_rewards', parentPlugin: 'reward_hub', defaultEnabled: true, src: './plugins/gift_physical_rewards.js?v=1798103831', titles: { hk: '🛍️ 實物禮物兌換商店（麥當勞/貼紙/菠蘿包）', tw: '🛍️ 實物禮物兌換商店（麥當勞/貼紙/菠蘿包）', cn: '🛍️ 实物礼物兑换商店（麦当劳/贴纸/菠萝包）', en: '🛍️ Physical Gift Shop (Burger/Stickers/Bun)', ja: '🛍️ リアルごほうびショップ（バーガー・シール等）' }, descs: { hk: '子插件（依賴「💰 獎賞與禮物兌換中心」）：小朋友可用金幣兌換麥當勞漢堡餐（50幣）、動感貼紙（40幣）、菠蘿包（20幣）等實物獎勵，輔導員驗證密碼後可自由增改禮物定價及核銷兌換憑證', tw: '子插件（依賴「💰 獎賞與禮物兌換中心」）：小朋友可用金幣兌換麥當勞漢堡餐（50幣）、動感貼紙（40幣）、菠蘿包（20幣）等實物獎勵，輔導員驗證密碼後可自由增改禮物定價及核銷兌換憑證', cn: '子插件（依赖「💰 奖赏与礼物兑换中心」）：小朋友可用金币兑换麦当劳汉堡餐（50币）、动感贴纸（40币）、菠萝包（20币）等实物奖励，辅导员验证密码后可自由增改礼物定价及核销兑换凭证', en: 'Sub-plugin (Requires Reward Hub): kids redeem coins for physical gifts (McDonald\'s meal 50c, stickers 40c, bun 20c); tutors manage items & fulfill vouchers via PIN', ja: 'サブプラグイン（ごほうびセンター連携）：コインでリアルなごほうび（バーガー・シール・パン等）と交換でき、保護者がPIN認証で品目や引換券を管理できます' } });
  /* REWARD_HUB_PARENT_DEPENDENCY_GUARD */
  (() => {
    if (typeof PluginManager === 'undefined') return;
    const origIsEnabled = PluginManager.isEnabled ? PluginManager.isEnabled.bind(PluginManager) : null;
    const origEnable = PluginManager.enable ? PluginManager.enable.bind(PluginManager) : null;
    const origDisable = PluginManager.disable ? PluginManager.disable.bind(PluginManager) : null;

    if (origIsEnabled) {
      PluginManager.isEnabled = function(id) {
        const selfOn = origIsEnabled(id);
        if (!selfOn) return false;
        const meta = PluginManager.registry ? PluginManager.registry.get(id) : null;
        if (meta && meta.parentPlugin) {
          return origIsEnabled(meta.parentPlugin);
        }
        return true;
      };
    }

    if (origEnable) {
      PluginManager.enable = async function(id) {
        const meta = PluginManager.registry ? PluginManager.registry.get(id) : null;
        if (meta && meta.parentPlugin && origIsEnabled && !origIsEnabled(meta.parentPlugin)) {
          await origEnable(meta.parentPlugin);
        }
        return origEnable(id);
      };
    }

    if (origDisable) {
      PluginManager.disable = function(id) {
        if (PluginManager.registry) {
          for (const [childId, childMeta] of PluginManager.registry.entries()) {
            if (childMeta && childMeta.parentPlugin === id && origIsEnabled && origIsEnabled(childId)) {
              origDisable(childId);
            }
          }
        }
        const res = origDisable(id); if (id === 'reward_hub') { setTimeout(() => { const body = document.getElementById('adv-settings-body'); if (body) { ['daily_reward','gift_network_unlock','gift_game_hall','parent_behavior_reward','gift_physical_rewards'].forEach(cid => { const r = body.querySelector("button[onclick*='" + cid + "']")?.closest('.setting-row'); if (r) r.style.opacity = '0.68'; }); } }, 20); } return res;
      };
    }
  })();
  /* END_REWARD_HUB_PARENT_DEPENDENCY_GUARD */
  PluginManager.registerMeta({ id: 'attempt_quota', src: './plugins/attempt_quota.js?v=1798103831', titles: { hk: '🎯 學習次數上限與達標鎖定', tw: '🎯 學習次數上限與達標鎖定', cn: '🎯 学习次数上限与达标锁定', en: '🎯 Practice Attempt Limit' }, descs: { hk: '限制自己讀與測驗次數，達標後自動顯示已完成', tw: '限制自己讀與測驗次數，達標後自動顯示已完成', cn: '限制自己读与测验次数，达标后自动显示已完成', en: 'Limit Read Along & Quiz attempts and mark Done' } });
  PluginManager.registerMeta({ id: 'obs_cam_recorder', src: './plugins/obs_cam_recorder.js?v=1798103831', titles: { hk: '📹 攝像頭浮窗與 OBS 自動錄製', tw: '📹 攝像頭浮窗與 OBS 自動錄製', cn: '📹 摄像头浮窗与 OBS 自动录制', en: '📹 Camera PiP & OBS Auto-Record' }, descs: { hk: '右下角可拖放攝像頭預覽，自己讀或測驗時自動啟動 OBS 錄製並以用戶名+故事名保存', tw: '右下角可拖放攝像頭預覽，自己讀或測驗時自動啟動 OBS 錄製並以用戶名+故事名保存', cn: '右下角可拖放摄像头预览，自己读或测验时自动启动 OBS 录制并以用户名+故事名保存', en: 'Draggable PiP camera + auto OBS recording named User_Story' } });
        PluginManager.registerMeta({ id: 'quiz_comprehension', parentPlugin: 'quiz_exam', defaultEnabled: false, src: './plugins/quiz_comprehension.js?v=1798103831', titles: { hk: '🧠 故事理解與推理測驗', tw: '🧠 故事理解與推理測驗', cn: '🧠 故事理解与推理测验', en: '🧠 Story Comprehension Quiz' }, descs: { hk: '測驗子插件：透過劇情排順序、因果推理與破綻小偵探檢驗是否真正讀懂故事', tw: '測驗子插件：透過劇情排順序、因果推理與破綻小偵探檢驗是否真正讀懂故事', cn: '测验子插件：通过剧情排顺序、因果推理与破绽小侦探检验是否真正读懂故事', en: 'Quiz Sub-Plugin: test true comprehension via sequencing, cause-effect & detective checks' } });
  PluginManager.registerMeta({ id: 'quiz_fill_blank', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_fill_blank.js?v=1798103831', titles: { hk: '🔤 詞彙填空測驗', tw: '🔤 詞彙填空測驗', cn: '🔤 词汇填空测验', en: '🔤 Vocabulary Fill-in Quiz' }, descs: { hk: '測驗子插件：根據故事內容進行詞彙填空與提示練習', tw: '測驗子插件：根據故事內容進行詞彙填空與提示練習', cn: '测验子插件：根据故事内容进行词汇填空与提示练习', en: 'Quiz Sub-Plugin: story vocabulary fill-in-the-blank' } });
  PluginManager.registerMeta({ id: 'handwriting_practice', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/handwriting_practice.js?v=1798103831', titles: { hk: '✍️ 漢字筆順手寫練習', tw: '✍️ 漢字筆順手寫練習', cn: '✍️ 汉字笔顺手写练习', en: '✍️ Chinese Stroke Handwriting' }, descs: { hk: '作為測驗的第 2 個必過關卡，按正確筆順手寫本篇核心生字後才算過關', tw: '作為測驗的第 2 個必過關卡，按正確筆順手寫本篇核心生字後才算過關', cn: '作为测验的第 2 个必过关卡，按正确笔顺手写本篇核心生字后才算过关', en: 'Step 2 of Story Quiz: write story characters in correct stroke order' } });
    PluginManager.registerMeta({ id: 'quiz_audio_match', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_audio_match.js?v=1798103831', titles: { hk: '🎧 聽音辨字詞測驗', tw: '🎧 聽音辨字詞測驗', cn: '🎧 听音辨字词测验', en: '🎧 Audio Word Match' }, descs: { hk: '測驗子插件：聆聽標準讀音並從四個故事字詞中選出正確答案', tw: '測驗子插件：聆聽標準讀音並從四個故事字詞中選出正確答案', cn: '测验子插件：聆听标准读音并从四个故事字词中选出正确答案', en: 'Quiz Sub-Plugin: listen and match the spoken word' } });
  PluginManager.registerMeta({ id: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_exam.js?v=1798103831', titles: { hk: '📝 故事綜合測驗（總控）', tw: '📝 故事綜合測驗（總控）', cn: '📝 故事综合测验（总控）', en: '📝 Story Quiz Hub (Master)' }, descs: { hk: '開啟閱讀後的綜合測驗關卡，統一管理下方各項測驗子插件與成績記錄', tw: '開啟閱讀後的綜合測驗關卡，統一管理下方各項測驗子插件與成績記錄', cn: '开启阅读后的综合测验关卡，统一管理下方各项测验子插件与成绩记录', en: 'Master switch for post-reading quizzes, sub-modules & score center' } });
  PluginManager.registerMeta({ id: 'quiz_past_words', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_past_words.js?v=1798103831', titles: { hk: '🧠 過去故事字詞聽音複習', tw: '🧠 過去故事字詞聽音複習', cn: '🧠 过去故事字词听音复习', en: '🧠 Past Words Audio Review' }, descs: { hk: '測驗子插件：從過去已學故事中隨機抽詞聽音辨識，記錄錯題並提高錯詞出現率，附帶識字成長鼓勵檔案', tw: '測驗子插件：從過去已學故事中隨機抽詞聽音辨識，記錄錯題並提高錯詞出現率，附帶識字成長鼓勵檔案', cn: '测验子插件：从过去已学故事中随机抽词听音辨识，记录错题并提高错词出现率，附带识字成长鼓励档案', en: 'Quiz Sub-Plugin: spaced-repetition audio review from learned stories with mastery stats' } });
  PluginManager.registerMeta({ id: 'quiz_ordered_fill', parentPlugin: 'quiz_exam', defaultEnabled: true, src: './plugins/quiz_ordered_fill.js?v=1798103831', shortTitles: { hk: '🎯 順序詞彙闖關', tw: '🎯 順序詞彙闖關', cn: '🎯 顺序词汇闯关', en: '🎯 Ordered Fill' }, titles: { hk: '🎯 順序詞彙闖關', tw: '🎯 順序詞彙闖關', cn: '🎯 顺序词汇闯关', en: '🎯 Ordered Word Fill' }, descs: { hk: '嚴格按順序依序填入字詞，隨機抽取本篇故事內字詞與對應語音，需全部填對才算過關', tw: '嚴格按順序依序填入字詞，隨機抽取本篇故事內字詞與對應語音，需全部填對才算過關', cn: '严格按顺序依次填入字词，随机抽取本篇故事内字词与对应语音，需全部填对才算过关', en: 'Fill blanks strictly in order from mixed words; all must be correct to pass' } });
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
  if (catBtn) { const vId = VOICE_PREFS.at(voiceIdx).id; const sId = SCRIPT_PREFS.at(scriptIdx).id; catBtn.textContent = isNonChineseVoice(vId) ? '📚 List' : (sId === 'cn' ? '📚 目录' : '📚 目錄'); }
  setTxt('#btn-open-settings', tUI('settings'));
  const isTapOn = typeof tapToJump !== 'undefined' ? tapToJump : (localStorage.getItem('reading_tapToJump') === 'true');
  setTxt('#btn-tap-jump', isTapOn ? tUI('tapJumpOn') : tUI('tapJumpOff'));
  setTxt('#btn-play-tts .label', getListenButtonLabel());
  setTxt('#btn-read-along .label', isReadingAlong ? tUI('finishRead') : tUI('readAlong'));

  setTxt('#modal-settings h3', tUI('settingsTitle'));
  setTxt('#btn-close-settings', tUI('done'));
  const lblByBtn = {
    lblFontSize: 'btn-font-size',
    lblSpeed: 'btn-speed',
    lblMode: 'btn-mode',
    lblRepeat: 'btn-repeat',
    lblReadMode: 'btn-read-mode',
    lblSoundFx: 'btn-sound-fx',
    lblParentPlay: 'btn-parent-play',
    lblParentRec: 'btn-parent-rec'
  };
  Object.entries(lblByBtn).forEach(([k, btnId]) => {
    const lbl = document.getElementById(btnId)?.closest('.setting-row')?.querySelector('label');
    if (lbl) lbl.textContent = tUI(k);
  });
  const voiceLbl = document.getElementById('btn-reader-voice')?.closest('.setting-row')?.querySelector('label');
  if (voiceLbl) {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    voiceLbl.textContent = window.tI18n ? window.tI18n('voiceAndScript') : (isNonChineseVoice(vId) ? '🗣️ Voice & Script' : (sId === 'cn' ? '🗣️ 朗读语音与字形' : '🗣️ 朗讀語音與字形'));
  }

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
  if (!Array.isArray(VOICE_PREFS) || VOICE_PREFS.length === 0) return;
  if (voiceIdx < 0 || voiceIdx >= VOICE_PREFS.length) voiceIdx = 0;
    const _curVPref = VOICE_PREFS.at(voiceIdx);
  if (_curVPref && _curVPref.bcp47) {
    document.documentElement.lang = _curVPref.bcp47;
  } else if (_curVPref) {
    document.documentElement.lang = _curVPref.id === 'ja' ? 'ja-JP' : (_curVPref.id === 'en' ? 'en-US' : (_curVPref.id === 'cn' ? 'zh-CN' : 'zh-HK'));
  }
  const isEnVoice = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id);
  const scriptBtnEl = document.getElementById('btn-pref-script');
  if (scriptBtnEl) {
    scriptBtnEl.style.display = isEnVoice ? 'none' : '';
    const scriptRow = scriptBtnEl.closest('.setting-row');
    if (scriptRow) scriptRow.style.display = isEnVoice ? 'none' : '';
  }
  const readerScriptBtnEl = document.getElementById('btn-reader-script');
  if (readerScriptBtnEl) {
    readerScriptBtnEl.style.display = isEnVoice ? 'none' : '';
  }
  document.getElementById('btn-pref-voice').textContent = VOICE_PREFS[voiceIdx].label;
  document.getElementById('btn-pref-script').textContent = SCRIPT_PREFS[scriptIdx].fullLabel;
  document.getElementById('btn-reader-voice').textContent = VOICE_PREFS[voiceIdx].label;
  document.getElementById('btn-reader-script').textContent = SCRIPT_PREFS[scriptIdx].label;
  btnSpeed.textContent = SPEEDS[speedIdx].label;
  btnMode.textContent = playMode === 'exact' ? '🔤 逐字慢讀' : '🌊 自然連讀';
  btnRepeat.textContent = REPEAT_MODES[repeatIdx].label;
  updateHeaderStatusPill();
  applyUiLanguage();
  if (typeof applyFontSize === 'function') applyFontSize();
  if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
}
syncPrefButtons();

async function cycleVoice() {
  voiceIdx = (voiceIdx + 1) % VOICE_PREFS.length;
  const _curPref = VOICE_PREFS.at(voiceIdx);
  const _curVId = (_curPref && _curPref.id) || 'hk';
  localStorage.setItem('reading_voiceIdx', voiceIdx);
  localStorage.setItem('reading_voiceId', _curVId);
  if (typeof currentStory !== 'undefined' && currentStory) {
    await ensureStoryTrackLoaded(currentStory, _curVId);
    scheduleIdlePrefetch(currentStory, _curVId);
  }
  if (typeof FamilyManager !== 'undefined' && FamilyManager.updateActiveMemberPrefs) {
    FamilyManager.updateActiveMemberPrefs({ voiceIdx, voiceId: _curVId });
  }
  if (typeof renderFamilyBar === 'function') renderFamilyBar();
  syncPrefButtons();
  if (allStories.length) renderStoryList(allStories);
  if (currentStory && viewReader.classList.contains('active')) {
    applyTrackToReader(false);
    if (typeof updateTitleAndTokensText === 'function') updateTitleAndTokensText();
  }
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


// [Extracted to listen_story.js]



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

      <div style="display:flex;gap:6px;border-top:1px solid #F1F5F9;padding-top:10px;">
        <button type="button" id="pop-btn-pin" style="flex:1;padding:6px 4px;border-radius:10px;border:1px dashed #C4B5FD;background:#F5F3FF;color:#6D28D9;font-size:12px;font-weight:bold;cursor:pointer;">${(activeLearner && /^\d{4,6}$/.test(String(activeLearner.pin || '').trim())) ? '🔐 改密碼' : '🔐 設密碼'}</button>
        <button type="button" id="pop-btn-add" style="flex:1;padding:6px 4px;border-radius:10px;border:1px dashed #38BDF8;background:#F0F9FF;color:#0284C7;font-size:12px;font-weight:bold;cursor:pointer;">➕ 新增成員</button>
        <button type="button" id="pop-btn-edit" style="flex:1;padding:6px 4px;border-radius:10px;border:1px dashed #CBD5E1;background:#F8FAFC;color:#475569;font-size:12px;font-weight:bold;cursor:pointer;">✏️ 改名/刪除</button>
        <button type="button" id="pop-btn-logout" style="flex:1;padding:6px 4px;border-radius:10px;border:1px dashed #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:12px;font-weight:bold;cursor:pointer;">🚪 退出</button>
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
    if (e.target.closest('#pop-btn-pin')) { pop.remove(); if (typeof FamilyManager !== 'undefined' && FamilyManager.openSelfPinManager) FamilyManager.openSelfPinManager(); }
    if (e.target.closest('#pop-btn-add')) { pop.remove(); window.handleAddMember(); }
    if (e.target.closest('#pop-btn-edit')) { pop.remove(); window.handleEditMember(); }
    if (e.target.closest('#pop-btn-logout')) { pop.remove(); if (typeof FamilyManager !== 'undefined' && FamilyManager.logoutCurrentMember) FamilyManager.logoutCurrentMember(); }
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
  const isEn = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id);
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
  selectedLevel = normalizeLevel(m.level, 1);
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
  const isEn = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id);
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

function getAvailableLevels() {
  const tabs = Array.from(document.querySelectorAll("#level-tabs .level-tab[data-lvl]"));
  const lvls = tabs.map(b => Number(b.dataset.lvl)).filter(n => Number.isInteger(n) && n > 0);
  if (lvls.length > 0) return lvls;
  return (Array.isArray(window.__cachedLevels) && window.__cachedLevels.length > 0) ? window.__cachedLevels : [1];
}
window.getAvailableLevels = getAvailableLevels;

function normalizeLevel(lvl, fallback = 1) {
  const n = Number(lvl);
  const avail = getAvailableLevels();
  return avail.includes(n) ? n : (avail.includes(fallback) ? fallback : avail[0]);
}
window.normalizeLevel = normalizeLevel;

const LEVEL_LABELS = {};

async function loadLevelStories(lvl) {
  const validLvl = normalizeLevel(lvl, 1);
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
  await Promise.all(getAvailableLevels().map(l => loadLevelStories(l).catch(() => [])));
}

async function syncDynamicLevels() {
  try {
    const baseDir = (window.READING_ASSET_CONFIG && window.READING_ASSET_CONFIG.storiesDir) || './stories';
    const res = await fetch(`${baseDir.replace(/\/$/, '')}/levels.json?t=${Date.now()}`);
    if (!res.ok) return;
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return;

    window.__cachedLevels = list.map(i => Number(i.level)).filter(n => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
    const tabsContainer = document.getElementById('level-tabs');
    if (tabsContainer) {
      tabsContainer.innerHTML = '';
      list.forEach((item) => {
        const lv = Number(item.level);
        if (!Number.isInteger(lv) || lv <= 0) return;
        LEVEL_LABELS[lv] = {
          en: item.en || `📖 Lv.${lv}`,
          cn: item.cn || `📖 进阶 Lv.${lv}`,
          hk: item.hk || `📖 進階 Lv.${lv}`,
        };
        const btn = document.createElement('button');
        btn.className = 'level-tab';
        btn.dataset.lvl = String(lv);
        btn.textContent = LEVEL_LABELS[lv].hk;
        if (typeof window.isLevelLockedForUI === 'function' && window.isLevelLockedForUI(lv)) {
          btn.textContent = '🔒 ' + btn.textContent.replace(/^🔒\s*/, '');
          btn.style.opacity = '0.62';
        }
        btn.addEventListener('click', async () => {
          selectedLevel = normalizeLevel(lv, 1);
          localStorage.setItem('reading_selectedLevel', selectedLevel);
          if (typeof FamilyManager !== 'undefined') FamilyManager.updateActiveMemberPrefs({ level: selectedLevel });
          updateLevelTabsUI();
          try {
            const stories = await loadLevelStories(selectedLevel);
            renderStoryList(stories);
          } catch (e) {
            renderStoryList(allStories);
          }
        });
        tabsContainer.appendChild(btn);
      });
    }
    selectedLevel = normalizeLevel(selectedLevel, 1);
    updateLevelTabsUI();
  } catch (e) {
    console.warn('syncDynamicLevels fallback:', e);
  }
}

async function init() {
  await Promise.all([syncDynamicLanguages(), syncDynamicLevels()]);
  try {
    const activeM = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember() : {};
    selectedLevel = normalizeLevel(activeM.level, selectedLevel);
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
    if (typeof updateLevelTabsUI === 'function') updateLevelTabsUI();
  } catch (e) {
    console.error('init load stories error:', e);
    storyGrid.innerHTML = `<p style="text-align:center;width:100%;color:#DC2626;padding:24px;">⚠️ 加載出錯：${e.message || '請檢查網絡'}</p>`;
  }
}

function getDisplayTitle(storyObj) {
  const vId = VOICE_PREFS[voiceIdx].id;
  const sId = SCRIPT_PREFS[scriptIdx].id;
  if (!storyObj.titles) return storyObj.title || '';
  return isNonChineseVoice(vId) ? (storyObj.titles[vId] || storyObj.titles.en || storyObj.titles.hk) : (storyObj.titles[sId] || storyObj.titles.hk);
}


let selectedLevel = Number(localStorage.getItem('reading_selectedLevel')) || 1;

function getLevelTagText(lvl) {
  const vId = VOICE_PREFS.at(voiceIdx)?.id;
  const sId = SCRIPT_PREFS.at(scriptIdx)?.id;
  const item = LEVEL_LABELS[Number(lvl)];
  if (!item) return `Lv.${lvl}`;
  if (isNonChineseVoice(vId)) return (item[vId] || item.en || item.hk || '').replace(/^🌱\s*/, "");
  return sId === "cn" ? item.cn : item.hk;
}

function updateLevelTabsUI() {
  const vId = VOICE_PREFS.at(voiceIdx)?.id;
  const sId = SCRIPT_PREFS.at(scriptIdx)?.id;
  const langKey = isNonChineseVoice(vId) ? "en" : (sId === "cn" ? "cn" : "hk");
  document.querySelectorAll("#level-tabs .level-tab").forEach((btn) => {
    const lv = Number(btn.dataset.lvl);
    const isLocked = typeof window.isLevelLockedForUI === 'function' && window.isLevelLockedForUI(lv);
    const rawTxt = btn.textContent.replace(/^🔒\s*/, '');
    btn.textContent = isLocked ? ('🔒 ' + rawTxt) : rawTxt;
    btn.style.opacity = isLocked ? '0.62' : '';
    const item = LEVEL_LABELS[lv];
    if (item && item[langKey]) btn.textContent = item[langKey];
    btn.classList.toggle("active", lv === selectedLevel);
  });
}

function renderStoryList(stories) {
  updateLevelTabsUI();
  const filtered = selectedLevel === 0 ? stories : stories.filter(s => (s.level || 1) === selectedLevel);
  const svg = 'data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 fill=%22%23FFE066%22/><text x=%2250%22 y=%2262%22 font-size=%2245%22 text-anchor=%22middle%22>📖</text></svg>';
  storyGrid.innerHTML = filtered.map(s => {
    const lvl = s.level || 1;
    return `
    <div class="story-card" role="button" tabindex="0" onclick="window.openStory && window.openStory('${s.id}')" data-story-id="${s.id}" data-rec-id="${s.id}">
      <img src="${s.cover ? resolveReadingAsset('coversDir', s.cover) : svg}" alt="${getDisplayTitle(s)}">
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
    let meta = allStories.find(s => s && s.id === id);
    if (!meta) {
      await ensureAllLevelsLoaded();
      meta = allStories.find(s => s && s.id === id);
    }
    if (!meta) throw new Error('找不到該故事元數據');
    currentStory = hydrateStoryMeta(meta);
    await ensureStoryTrackLoaded(currentStory);
    if (typeof prefetchOtherTracks === 'function') prefetchOtherTracks(currentStory);
    window.currentStory = currentStory;
    if (typeof updateMediaSessionMeta === 'function') updateMediaSessionMeta(currentStory);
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
  if (typeof currentStory === 'undefined' || !currentStory || !currentStory.tracks) return null;
  const vId = VOICE_PREFS[voiceIdx].id;
  return currentStory.tracks[vId] || currentStory.tracks.hk;
}


// [Extracted to listen_story.js]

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





// [Extracted to plugins/read_along.js]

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

// [Extracted to listen_story.js]

// [Extracted to listen_story.js]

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

function stopReadAlong() {
  if (typeof window.stopReadAlong === 'function' && window.stopReadAlong !== stopReadAlong) {
    window.stopReadAlong();
  } else {
    window.isReadingAlong = false;
  }
}
function startReadAlong() {
  if (typeof window.startReadAlong === 'function' && window.startReadAlong !== startReadAlong) {
    window.startReadAlong();
  }
}


document.getElementById('btn-save-kid-db').addEventListener('click', async () => {
  if (!lastKidBlob || !currentStory) return;
  const vId = VOICE_PREFS.at(voiceIdx).id;
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  const isEn = isNonChineseVoice(vId);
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
  const _raEl = document.getElementById('btn-read-along'); if (!recordPanel.contains(e.target) && (!_raEl || !_raEl.contains(e.target))) {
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

  const isEn = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id);
  const sId = SCRIPT_PREFS.at(scriptIdx).id;
  const titleKey = isEn ? 'en' : sId;
  const kw = (searchEl ? searchEl.value : '').trim().toLowerCase();

  if (tabsEl) {
    const lvIcons = { 1: '🌱', 2: '🌿', 3: '🌳', 4: '💰', 5: '🌟', 6: '🚀', 7: '👑' };
    const lvSet = new Set([1, 2, 3, 4, 5]);
    if (typeof window.getAvailableLevels === 'function') {
      (window.getAvailableLevels() || []).forEach(n => { if (Number(n) > 0) lvSet.add(Number(n)); });
    }
    if (Array.isArray(window.__knownLevels)) {
      window.__knownLevels.forEach(n => { if (Number(n) > 0) lvSet.add(Number(n)); });
    }
    allStories.forEach(s => { if (Number(s.level) > 0) lvSet.add(Number(s.level)); });
    const tabDefs = Array.from(lvSet).sort((a, b) => a - b).map(n => ({
      id: String(n),
      label: `${lvIcons[n] || '📘'} Lv.${n}`
    }));
    tabsEl.innerHTML = tabDefs.map(t => {
      const act = String(switcherFilterLv) === t.id;
      const lvLocked = typeof window.isLevelLockedForUI === 'function' && window.isLevelLockedForUI(t.id);
      return `<button type="button" class="btn-mini" style="flex-shrink:0;padding:6px 12px;border-radius:14px;opacity:${lvLocked ? '0.55' : '1'};background:${act ? '#F59E0B' : '#F1F5F9'};color:${act ? '#FFF' : '#475569'};" data-mgr-act="setSwitcherLv" data-rec-id="${t.id}">${lvLocked ? '🔒 ' : ''}${t.label}</button>`;
    }).join('');
  }

  const targetLv = ['1', '2', '3', '4', '5'].includes(String(switcherFilterLv)) ? String(switcherFilterLv) : '1';
  switcherFilterLv = targetLv;
  const lvlColors = { 1: '#10B981', 2: '#F59E0B', 3: '#8B5CF6', 4: '#EAB308', 5: '#3B82F6', 6: '#EC4899' };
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
  if (!(Number(switcherFilterLv) > 0)) {
    switcherFilterLv = '1';
  }
  if (!window.__knownLevels) {
    fetch('./stories/levels.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).then(meta => {
      const arr = Array.isArray(meta) ? meta : (meta && Array.isArray(meta.levels) ? meta.levels : []);
      window.__knownLevels = arr.map(x => Number(typeof x === 'object' ? (x.level || x.id) : x)).filter(n => n > 0);
      renderQuickStoryList();
    }).catch(() => {});
  }
  await loadLevelStories(Number(switcherFilterLv));

  const isEn = isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id);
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
    id: 'leaderboard', src: './plugins/leaderboard.js?v=1798103831',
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
  PluginManager.registerMeta({ id: 'data_migration', defaultEnabled: true, src: './plugins/data_migration.js?v=1798103831', titles: { hk: '💾 數據備份與遷移', tw: '💾 數據備份與遷移', cn: '💾 数据备份与迁移', en: '💾 Data Backup & Migration' }, descs: { hk: '一鍵導出/導入成員檔案、闖關解鎖進度與錄音，方便跨設備與環境遷移', tw: '一鍵導出/導入成員檔案、闖關解鎖進度與錄音，方便跨設備與環境遷移', cn: '一键导出/导入成员档案、闯关解锁进度与录音，方便跨设备与环境迁移', en: 'Export & import profiles, unlock progress & recordings across environments' } });
  PluginManager.registerMeta({ id: 'gdrive', src: './plugins/gdrive.js?v=1798103831', titles: { hk: '☁️ Google Drive 同步', tw: '☁️ Google Drive 同步', cn: '☁️ Google Drive 同步', en: '☁️ Google Drive Sync' }, descs: { hk: '啟用後可在錄音庫備份或還原家庭錄音', tw: '啟用後可在錄音庫備份或還原家庭錄音', cn: '启用后可在录音库备份或还原家庭录音', en: 'Backup & restore recordings via Google Drive' } });
  PluginManager.registerMeta({
    id: 'leaderboard', src: './plugins/leaderboard.js?v=1798103831',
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


// ==================== 首頁「語音 + 字體」合併複合選擇器 ====================
(function initCombinedPrefControl() {
  if (typeof document === 'undefined' || window.__combinedPrefInit) return;
  window.__combinedPrefInit = true;

  function syncCombinedLabel() {
    const comboBtn = document.getElementById('btn-pref-combined');
    const vBtn = document.getElementById('btn-pref-voice');
    const sBtn = document.getElementById('btn-pref-script');
    if (!comboBtn || !vBtn || !sBtn) return;
    const vText = (vBtn.textContent || '🗣️ 粵語').trim();
    const sRaw = (sBtn.textContent || '🔤 港澳繁').replace(/^🔤\s*/, '').trim();
    const isNonZh = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id));
    comboBtn.textContent = isNonZh ? `${vText} ▾` : `${vText} · ${sRaw} ▾`;
  }

  function closePopover() {
    document.getElementById('pref-combined-popover')?.remove();
    document.getElementById('pref-combined-backdrop')?.remove();
  }

  function previewVoiceSample(vId) {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const samples = {
          hk: '你好，一齊嚟睇故事啦！',
          tw: '你好，一起來看故事吧！',
          cn: '你好，一起来看故事吧！',
          en: 'Hello! Let us read a story together!',
          ja: 'こんにちは！いっしょにお話を読みましょう！'
        };
        const u = new SpeechSynthesisUtterance(samples[vId] || samples.hk);
        u.lang = vId === 'ja' ? 'ja-JP' : (vId === 'en' ? 'en-US' : (vId === 'cn' ? 'zh-CN' : (vId === 'tw' ? 'zh-TW' : 'zh-HK')));
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      }
    } catch {}
  }

  function openPopover(anchorBtn) {
    if (document.getElementById('pref-combined-popover')) {
      closePopover();
      return;
    }
    const pop = document.createElement('div');
    pop.id = 'pref-combined-popover';
    pop.style.cssText = 'position:fixed;z-index:10500;background:#FFFDF7;border:2px solid #DDD6FE;border-radius:18px;box-shadow:0 14px 36px rgba(91,33,182,0.20);padding:13px;width:292px;max-width:92vw;';

    const rect = anchorBtn.getBoundingClientRect();
    const topPos = Math.min(window.innerHeight - 250, rect.bottom + 8);
    const rightPos = Math.max(12, window.innerWidth - rect.right);
    pop.style.top = topPos + 'px';
    pop.style.right = rightPos + 'px';

    const curVIdx = typeof voiceIdx !== 'undefined' ? voiceIdx : 0;
    const curSIdx = typeof scriptIdx !== 'undefined' ? scriptIdx : 0;
    const voices = VOICE_PREFS;
    const scripts = typeof SCRIPT_PREFS !== 'undefined' ? SCRIPT_PREFS : [
      { id: 'hk', label: '🔤 港澳繁' }, { id: 'tw', label: '🔤 台灣繁' }, { id: 'cn', label: '🔤 簡體' }
    ];
    const curVoiceObj = voices.at(curVIdx) || voices[0];
    const curVId = curVoiceObj?.id || 'hk';
    const isNonZh = isNonChineseVoice(curVId);

    const voiceTitle = curVId === 'ja' ? '🗣️ 音声を選択' : (curVId === 'en' ? '🗣️ Select Voice' : '🗣️ 選擇朗讀語音');
    const scriptTitle = curVId === 'cn' ? '🔤 选择显示字体' : '🔤 選擇顯示字體';
    const previewLabel = curVId === 'ja' ? '🔊 音声テスト' : (curVId === 'en' ? '🔊 Test Voice' : '🔊 試聽當前語音');

    const isFive = voices.length === 5;
    const vBtnsHtml = voices.map((v, idx) => {
      const active = idx === curVIdx;
      const spanStyle = isFive ? (idx < 3 ? 'grid-column:span 2;' : 'grid-column:span 3;') : '';
      return `<button type="button" data-comb-v="${idx}" style="${spanStyle}padding:8px 6px;border-radius:11px;border:1.5px solid ${active ? '#7C3AED' : '#E2E8F0'};background:${active ? '#7C3AED' : '#FFFFFF'};color:${active ? '#FFFFFF' : '#334155'};font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap;box-shadow:${active ? '0 3px 8px rgba(124,58,237,0.25)' : 'none'};">${v.label}</button>`;
    }).join('');

    const sBtnsHtml = scripts.map((s, idx) => {
      const active = idx === curSIdx;
      const lbl = s.label.replace(/^🔤\s*/, '');
      return `<button type="button" data-comb-s="${idx}" style="flex:1;padding:7px 6px;border-radius:11px;border:1.5px solid ${active ? '#0EA5E9' : '#E2E8F0'};background:${active ? '#0284C7' : '#FFFFFF'};color:${active ? '#FFFFFF' : '#334155'};font-size:13px;font-weight:800;cursor:pointer;box-shadow:${active ? '0 3px 8px rgba(2,132,199,0.22)' : 'none'};">${lbl}</button>`;
    }).join('');

    const gridCols = isFive ? 'repeat(6, 1fr)' : '1fr 1fr';
    const nativeNote = curVId === 'ja'
      ? '✨ 日本語モード（漢字とかなで自動表示）'
      : (curVId === 'en' ? '✨ English native text mode' : `✨ ${curVoiceObj?.label || ''} native mode`);

    pop.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;">
        <span style="font-size:12px;font-weight:900;color:#6D28D9;">${voiceTitle}</span>
        <button type="button" id="comb-btn-preview" style="padding:3px 9px;border-radius:99px;border:1px solid #C4B5FD;background:#F5F3FF;color:#6D28D9;font-size:11px;font-weight:800;cursor:pointer;">${previewLabel}</button>
      </div>
      <div style="display:grid;grid-template-columns:${gridCols};gap:6px;margin-bottom:10px;">${vBtnsHtml}</div>
      ${isNonZh ? `
        <div style="font-size:11px;font-weight:700;color:#64748B;background:#F1F5F9;border-radius:9px;padding:6px 8px;text-align:center;">${nativeNote}</div>
      ` : `
        <div style="font-size:12px;font-weight:900;color:#0369A1;margin-bottom:6px;border-top:1px dashed #E2E8F0;padding-top:8px;">${scriptTitle}</div>
        <div style="display:flex;gap:6px;">${sBtnsHtml}</div>
      `}
    `;

    const backdrop = document.createElement('div');
    backdrop.id = 'pref-combined-backdrop';
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:10490;background:rgba(15,23,42,0.22);backdrop-filter:blur(1px);-webkit-backdrop-filter:blur(1px);';
    backdrop.onclick = (ev) => { ev.stopPropagation(); closePopover(); };
    document.body.appendChild(backdrop);
    document.body.appendChild(pop);

    const prevBtn = pop.querySelector('#comb-btn-preview');
    if (prevBtn) prevBtn.onclick = (ev) => { ev.stopPropagation(); previewVoiceSample(curVId); };

    pop.querySelectorAll('[data-comb-v]').forEach(btn => {
      btn.onclick = async () => {
        const targetIdx = Number(btn.dataset.combV);
        const targetObj = voices[targetIdx];
        if (targetObj && targetIdx !== voiceIdx) {
          if (typeof setVoiceById === 'function') {
            await setVoiceById(targetObj.id);
          } else {
            voiceIdx = (targetIdx - 1 + voices.length) % voices.length;
            document.getElementById('btn-pref-voice')?.click();
          }
        }
        syncCombinedLabel();
        closePopover();
        if (!isNonChineseVoice(targetObj?.id)) {
          setTimeout(() => { const cb = document.getElementById('btn-pref-combined'); if (cb) openPopover(cb); }, 30);
        }
      };
    });

    pop.querySelectorAll('[data-comb-s]').forEach(btn => {
      btn.onclick = () => {
        const targetIdx = Number(btn.dataset.combS);
        const targetS = scripts[targetIdx];
        if (targetS && targetIdx !== scriptIdx) {
          if (typeof setScriptById === 'function') {
            setScriptById(targetS.id);
          } else {
            scriptIdx = (targetIdx - 1 + scripts.length) % scripts.length;
            document.getElementById('btn-pref-script')?.click();
          }
        }
        syncCombinedLabel();
        closePopover();
      };
    });
  }

  document.addEventListener('click', (e) => {
    const comboBtn = e.target.closest('#btn-pref-combined');
    if (comboBtn) {
      e.stopPropagation();
      openPopover(comboBtn);
      return;
    }
    if (!e.target.closest('#pref-combined-popover')) {
      closePopover();
    }
  });

  const bindObservers = () => {
    syncCombinedLabel();
    ['btn-pref-voice', 'btn-pref-script'].forEach(id => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(syncCombinedLabel).observe(el, { childList: true, characterData: true, subtree: true });
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindObservers);
  else bindObservers();
})();


// ==================== 閱讀器「語音 + 語速 + 對齊模式」分段膠囊與頂部三合一快選面板 ====================
(function initReaderSpeedAndVoiceUpgrade() {
  if (typeof document === 'undefined' || window.__readerSpeedVoiceUpgraded) return;
  window.__readerSpeedVoiceUpgraded = true;

  function upgradeSettingsToggles() {
    const speedBtn = document.getElementById('btn-speed');
    if (speedBtn && speedBtn.dataset.segUpgraded !== '1') {
      speedBtn.dataset.segUpgraded = '1';
      speedBtn.style.setProperty('display', 'none', 'important');

      // 按語速從慢到快排列：0.5x -> 0.7x -> 0.8x -> 1.0x -> 1.2x，映射回 SPEEDS 原始索引
      const ordered = (typeof SPEEDS !== 'undefined' && Array.isArray(SPEEDS))
        ? SPEEDS.map((sp, origIdx) => ({ ...sp, origIdx })).sort((a, b) => a.rate - b.rate)
        : [
            { rate: 0.5, label: '🦥 0.5x', origIdx: 3 },
            { rate: 0.7, label: '🐌 0.7x', origIdx: 2 },
            { rate: 0.8, label: '🐢 0.8x', origIdx: 1 },
            { rate: 1.0, label: '🐇 1.0x', origIdx: 0 },
            { rate: 1.2, label: '🚀 1.2x', origIdx: 4 }
          ];

      const wrap = document.createElement('div');
      wrap.id = 'btn-speed-slider-box';
      wrap.style.cssText = 'display:flex;align-items:center;gap:8px;flex:1;max-width:230px;justify-content:flex-end;';

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = String(ordered.length - 1);
      slider.step = '1';
      slider.style.cssText = 'flex:1;min-width:110px;accent-color:#D97706;cursor:pointer;height:6px;';

      const badge = document.createElement('span');
      badge.style.cssText = 'min-width:68px;text-align:center;padding:4px 8px;border-radius:10px;background:#FEF3C7;border:1.5px solid #F59E0B;color:#92400E;font-size:12px;font-weight:900;white-space:nowrap;';

      slider.oninput = () => {
        if (speedBtn.disabled) return;
        const pos = Number(slider.value);
        const item = ordered[pos];
        if (item && typeof speedIdx !== 'undefined') {
          speedIdx = item.origIdx;
          localStorage.setItem('reading_speedIdx', speedIdx);
          if (typeof syncPrefButtons === 'function') syncPrefButtons();
          if (typeof applyCurrentPlaybackRate === 'function') applyCurrentPlaybackRate();
        }
        syncSlider();
      };

      wrap.appendChild(slider);
      wrap.appendChild(badge);
      speedBtn.insertAdjacentElement('afterend', wrap);

      function syncSlider() {
        const curOrig = typeof speedIdx !== 'undefined' ? speedIdx : 0;
        let pos = ordered.findIndex(x => x.origIdx === curOrig);
        if (pos === -1) pos = ordered.findIndex(x => x.rate === 1.0);
        if (pos === -1) pos = 0;
        slider.value = String(pos);
        slider.disabled = !!speedBtn.disabled;
        badge.textContent = ordered[pos].label;
      }

      syncSlider();
      new MutationObserver(syncSlider).observe(speedBtn, { childList: true, characterData: true, subtree: true, attributes: true });
    }

    const modeBtn = document.getElementById('btn-mode');
    if (modeBtn && modeBtn.dataset.segUpgraded !== '1') {
      modeBtn.dataset.segUpgraded = '1';
      modeBtn.style.setProperty('display', 'none', 'important');
      const modes = [{ id: 'exact', label: typeof tUI === 'function' ? tUI('modeExact') : '🔤 逐字慢讀', color: '#0284C7' }, { id: 'fluent', label: typeof tUI === 'function' ? tUI('modeFluent') : '🌊 自然連讀', color: '#7C3AED' }];
      const seg = document.createElement('div');
      seg.id = 'btn-mode-segmented';
      seg.style.cssText = 'display:inline-flex;background:#F1F5F9;padding:3px;border-radius:12px;border:1.5px solid #E2E8F0;gap:3px;';
      modes.forEach((m) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = m.label;
        b.style.cssText = 'padding:5px 10px;border-radius:9px;border:none;font-size:12px;font-weight:800;cursor:pointer;';
        b.onclick = () => {
          if (modeBtn.disabled || typeof playMode === 'undefined' || playMode === m.id) return;
          playMode = m.id;
          localStorage.setItem('reading_playMode', playMode);
          if (typeof syncPrefButtons === 'function') syncPrefButtons();
          if (typeof currentStory !== 'undefined' && currentStory && typeof applyTrackToReader === 'function') applyTrackToReader(false);
          syncMode();
        };
        seg.appendChild(b);
      });
      modeBtn.insertAdjacentElement('afterend', seg);
      function syncMode() {
        const cur = typeof playMode !== 'undefined' ? playMode : 'exact';
        const labelsNow = [typeof tUI === 'function' ? tUI('modeExact') : '🔤 逐字慢讀', typeof tUI === 'function' ? tUI('modeFluent') : '🌊 自然連讀'];
        seg.querySelectorAll('button').forEach((btn, idx) => {
          if (labelsNow[idx]) btn.textContent = labelsNow[idx];
          btn.style.background = cur === modes[idx].id ? '#FFFFFF' : 'transparent';
          btn.style.color = cur === modes[idx].id ? modes[idx].color : '#64748B';
          btn.style.boxShadow = cur === modes[idx].id ? '0 2px 6px rgba(15,23,42,0.1)' : 'none';
        });
      }
      syncMode();
      new MutationObserver(syncMode).observe(modeBtn, { childList: true, characterData: true, subtree: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', upgradeSettingsToggles);
  else upgradeSettingsToggles();
})();


// ==================== 設定面板「朗讀語音 + 顯示字形」雙排分段膠囊合併 ====================
(function renderSettingsVoiceScriptBox() {
  if (typeof document === 'undefined' || window.__settingsVoiceScriptBoxRendered) return;
  window.__settingsVoiceScriptBoxRendered = true;

  function build() {
    const vBtn = document.getElementById('btn-reader-voice');
    const sBtn = document.getElementById('btn-reader-script');
    const box = document.getElementById('settings-voice-script-box');
    if (!vBtn || !sBtn || !box || box.dataset.ready === '1') return;
    box.dataset.ready = '1';

    const voices = VOICE_PREFS;
    const scripts = typeof SCRIPT_PREFS !== 'undefined' ? SCRIPT_PREFS : [
      { id: 'hk', label: '🔤 港澳繁' }, { id: 'tw', label: '🔤 台灣繁' }, { id: 'cn', label: '🔤 簡體' }
    ];

    const vSeg = document.createElement('div');
    vSeg.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);background:#F5F3FF;padding:3px;border-radius:11px;border:1.5px solid #DDD6FE;gap:3px;';
    voices.forEach((v, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = v.label.replace(/^🗣️\s*/, '');
      b.style.cssText = 'padding:6px 4px;border-radius:8px;border:none;font-size:12px;font-weight:800;cursor:pointer;transition:all 0.15s;white-space:nowrap;';
      b.onclick = () => {
        if (typeof voiceIdx !== 'undefined') {
          const steps = (idx - voiceIdx + voices.length) % voices.length;
          for (let i = 0; i < steps; i++) vBtn.click();
        } else {
          vBtn.click();
        }
        sync();
      };
      vSeg.appendChild(b);
    });

    const sSeg = document.createElement('div');
    sSeg.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);background:#F0F9FF;padding:3px;border-radius:11px;border:1.5px solid #BAE6FD;gap:3px;';
    scripts.forEach((s, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = s.label.replace(/^🔤\s*/, '');
      b.style.cssText = 'padding:6px 4px;border-radius:8px;border:none;font-size:12px;font-weight:800;cursor:pointer;transition:all 0.15s;white-space:nowrap;';
      b.onclick = () => {
        if (typeof scriptIdx !== 'undefined') {
          const steps = (idx - scriptIdx + scripts.length) % scripts.length;
          for (let i = 0; i < steps; i++) sBtn.click();
        } else {
          sBtn.click();
        }
        sync();
      };
      sSeg.appendChild(b);
    });

    box.appendChild(vSeg);
    box.appendChild(sSeg);

    function sync() {
      const curV = typeof voiceIdx !== 'undefined' ? voiceIdx : 0;
      const curS = typeof scriptIdx !== 'undefined' ? scriptIdx : 0;
      const isEn = voices[curV]?.id === 'en';

      vSeg.querySelectorAll('button').forEach((btn, idx) => {
        const active = idx === curV;
        btn.style.background = active ? '#7C3AED' : 'transparent';
        btn.style.color = active ? '#FFFFFF' : '#5B21B6';
        btn.style.boxShadow = active ? '0 2px 5px rgba(124,58,237,0.25)' : 'none';
      });

      sSeg.style.display = isEn ? 'none' : 'grid';
      sSeg.querySelectorAll('button').forEach((btn, idx) => {
        const active = idx === curS;
        btn.style.background = active ? '#0284C7' : 'transparent';
        btn.style.color = active ? '#FFFFFF' : '#0369A1';
        btn.style.boxShadow = active ? '0 2px 5px rgba(2,132,199,0.25)' : 'none';
      });
    }

    sync();
    new MutationObserver(sync).observe(vBtn, { childList: true, characterData: true, subtree: true });
    new MutationObserver(sync).observe(sBtn, { childList: true, characterData: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
