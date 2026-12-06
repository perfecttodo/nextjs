PluginManager.define('read_along', (() => {
  'use strict';

  let kidGuidedTimer = null;
  let recognition = null;
  let mediaRecorder = null;
  let audioChunks = [];
  let readCursor = 0;

  window.isReadingAlong = false;

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function syncReadModeUI() {
    const btnMode = document.getElementById('btn-read-mode');
    if (!btnMode) return;
    const curMode = typeof readAlongMode !== 'undefined' ? readAlongMode : (localStorage.getItem('reading_readAlongMode') || 'timed');
    if (typeof tUI === 'function') {
      btnMode.textContent = curMode === 'timed' ? tUI('readTimed') : tUI('readSpeech');
    } else {
      btnMode.textContent = curMode === 'timed' ? t('⏱️ 提詞跟讀', '⏱️ 提词跟读', '⏱️ Prompted') : t('🗣️ 識別跟讀', '🗣️ 识别跟读', '🗣️ Speech Match');
    }
  }

  function ensureReadAlongButton() {
    const playBtn = document.getElementById('btn-play-tts');
    if (!playBtn || !playBtn.parentElement) return null;
    let btn = document.getElementById('btn-read-along');
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'btn-read-along';
      btn.type = 'button';
      btn.className = 'btn-big btn-mic';
      btn.innerHTML = '<span class="icon">🎤</span><span class="label">' + (typeof tUI === 'function' ? tUI('readAlong') : t('自己讀', '自己读', 'Read Along')) + '</span>';
      playBtn.insertAdjacentElement('afterend', btn);
      btn.addEventListener('click', () => {
        window.isReadingAlong ? stopReadAlong() : startReadAlong();
      });
    }
    const lbl = btn.querySelector('.label');
    if (lbl) {
      lbl.textContent = window.isReadingAlong
        ? (typeof tUI === 'function' ? tUI('finishRead') : t('⏹️ 完成朗讀', '⏹️ 完成朗读', '⏹️ Finish'))
        : (typeof tUI === 'function' ? tUI('readAlong') : t('自己讀', '自己读', 'Read Along'));
    }
    return btn;
  }

  function toggleReadModeSettingRow(visible) {
    const btnMode = document.getElementById('btn-read-mode');
    const row = btnMode ? btnMode.closest('.setting-row') : null;
    if (row) row.style.display = visible ? '' : 'none';
  }

  function matchSpokenText(spoken) {
    if (typeof getCurrentTrack !== 'function') return;
    const tokens = getCurrentTrack().tokens;
    let checked = 0;
    const sKey = `text_${SCRIPT_PREFS[scriptIdx].id}`;
    for (let i = readCursor; i < tokens.length && checked < 3; i++) {
      if (tokens[i].isPunct || tokens[i].isBreak) continue;
      checked++;
      const targetWord = (tokens[i][sKey] || tokens[i].text).toLowerCase().trim();
      if (spoken.includes(targetWord) || spoken.includes(tokens[i].text.toLowerCase().trim())) {
        if (typeof highlightToken === 'function') highlightToken(i);
        advanceToNextReadableToken(i + 1);
        break;
      }
    }
  }

  function advanceToNextReadableToken(startIdx) {
    if (typeof getCurrentTrack !== 'function') return;
    const tokens = getCurrentTrack().tokens;
    let next = startIdx;
    while (next < tokens.length && (tokens[next].isPunct || tokens[next].isBreak)) next++;
    readCursor = next;
    if (readCursor < tokens.length) {
      if (typeof highlightToken === 'function') highlightToken(readCursor);
    } else {
      if (typeof triggerStarCelebration === 'function') triggerStarCelebration();
      setTimeout(() => stopReadAlong(), 450);
    }
  }
  async function startReadAlong() {
    const btn = ensureReadAlongButton();
    if (!btn) return;
    if (typeof ParentVoice !== 'undefined' && ParentVoice.unlockAudioContext) ParentVoice.unlockAudioContext();
    if (typeof stopTtsPlayback === 'function') stopTtsPlayback();
    if (typeof clearHighlight === 'function') clearHighlight();
    const recPanel = document.getElementById('record-panel');
    if (recPanel) recPanel.classList.add('hidden');

    readCursor = 0;
    window.isReadingAlong = true;
    if (typeof requestWakeLock === 'function') requestWakeLock();
    btn.classList.add('recording');
    btn.disabled = true;
    btn.querySelector('.label').textContent = t('準備中...', '准备中...', 'Preparing...');
    if (typeof setRecordingLock === 'function') setRecordingLock('kid');

    let stream;
    try {
      stream = await ParentVoice.getCleanMicStream();
    } catch (err) {
      btn.disabled = false;
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 請允許使用麥克風權限', '⚠️ 请允许使用麦克风权限', '⚠️ Please allow microphone access'));
      stopReadAlong();
      return;
    }

    const banner = document.getElementById('parent-rec-banner');
    const statusText = document.getElementById('rec-status-text');
    if (banner) banner.style.display = 'block';
    ParentVoice.startWaveformMeter(stream);
    if (statusText) statusText.textContent = t('🎤 倒數結束後才正式開始錄音喔...', '🎤 倒数结束后才正式开始录音哦...', '🎤 Recording starts after countdown...');

    const hintMsg = VOICE_PREFS.at(voiceIdx).id === 'en'
      ? '🎤 Get ready! Start reading after countdown...'
      : t('🎤 小朋友請準備，倒數結束後開始自己讀...', '🎤 小朋友请准备，倒数结束后开始自己读...', '🎤 Get ready!');
    const okToStart = await ParentVoice.runVisualCountdown(hintMsg, () => !window.isReadingAlong);
    btn.disabled = false;

    if (!okToStart) {
      ParentVoice.stopWaveformMeter();
      if (banner) banner.style.display = 'none';
      stream.getTracks().forEach(track => track.stop());
      return;
    }

    btn.querySelector('.label').textContent = typeof tUI === 'function' ? tUI('finishRead') : t('⏹️ 完成朗讀', '⏹️ 完成朗读', '⏹️ Finish');
    const curMode = typeof readAlongMode !== 'undefined' ? readAlongMode : 'timed';
    if (statusText) {
      statusText.textContent = curMode === 'timed'
        ? t('🔴 正在跟讀錄音... 跟著黃色高亮慢慢讀（讀完自動結束）', '🔴 正在跟读录音... 跟着黄色高亮慢慢读（读完自动结束）', '🔴 Recording... Follow the yellow highlight')
        : t('🎤 語音識別跟讀中... 讀出高亮字詞會自動跳下一個', '🎤 语音识别跟读中... 读出高亮字词会自动跳下一个', '🎤 Speech recognition active...');
    }
    if (curMode !== 'timed') advanceToNextReadableToken(0);

    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    mediaRecorder.ondataavailable = e => { if (e.data && e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const peak = ParentVoice.stopWaveformMeter();
      if (banner) banner.style.display = 'none';
      const actualMime = mediaRecorder.mimeType || 'audio/webm';
      window.lastKidBlob = new Blob(audioChunks, { type: actualMime });
      const url = URL.createObjectURL(window.lastKidBlob);
      const recAudio = document.getElementById('recorded-audio');
      if (recAudio) recAudio.src = url;
      const dl = document.getElementById('btn-download');
      if (dl) {
        dl.href = url;
        dl.download = `${typeof getDisplayTitle === 'function' ? getDisplayTitle(currentStory) : 'story'}_我的朗讀.${actualMime.includes('mp4') ? 'm4a' : 'webm'}`;
      }
      const btnSaveDb = document.getElementById('btn-save-kid-db');
      if (btnSaveDb) {
        btnSaveDb.disabled = false;
        const actKid = FamilyManager.getActiveMember();
        const isEnNow = VOICE_PREFS.at(voiceIdx).id === 'en';
        const targetTag = isEnNow ? `${actKid.avatar} ${FamilyManager.getDisplayName(actKid)}'s Reading` : `${actKid.avatar} ${FamilyManager.getDisplayName(actKid)}的朗讀`;
        btnSaveDb.textContent = `💾 保存為「${targetTag}」`;
      }
      if (recPanel) recPanel.classList.remove('hidden');
      stream.getTracks().forEach(track => track.stop());
      if (peak < 3 && typeof CustomUI !== 'undefined') {
        CustomUI.showToast(t('⚠️ 偵測不到麥克風聲音，請檢查上方麥克風選項', '⚠️ 侦测不到麦克风声音，请检查上方麦克风选项', '⚠️ No microphone input detected'));
      }
    };
    mediaRecorder.start(250);
    if (curMode === 'timed') {
      const tokens = getCurrentTrack().tokens;
      const readableIndices = [];
      tokens.forEach((tk, i) => { if (!tk.isBreak && !tk.isPunct) readableIndices.push(i); });
      const rate = SPEEDS[speedIdx].rate;
      window.lastKidTimings = {};
      const kidStartTime = performance.now();
      let step = 0;

      function stepKidHighlight() {
        if (!window.isReadingAlong) return;
        if (step >= readableIndices.length) {
          if (typeof triggerStarCelebration === 'function') triggerStarCelebration();
          setTimeout(() => stopReadAlong(), 450);
          return;
        }
        const tokIdx = readableIndices.at(step);
        const tokText = tokens.at(tokIdx).text || '';
        const charCount = Math.max(1, tokText.trim().length);
        const baseMs = /^[A-Za-z0-9]/.test(tokText) ? 950 : (650 + charCount * 240);
        const stepMs = Math.round(baseMs / rate);

        const nowSec = (performance.now() - kidStartTime) / 1000;
        window.lastKidTimings[tokIdx] = [
          Math.max(0, Math.round((nowSec - 0.05) * 1000) / 1000),
          Math.round((nowSec + stepMs / 1000 + 0.05) * 1000) / 1000
        ];
        if (typeof highlightToken === 'function') highlightToken(tokIdx);
        step++;
        kidGuidedTimer = setTimeout(stepKidHighlight, stepMs);
      }
      stepKidHighlight();
    } else {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        recognition = new SpeechRecognition();
        recognition.lang = getCurrentTrack().lang || 'zh-HK';
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (e) => {
          let text = '';
          for (let i = e.resultIndex; i < e.results.length; i++) text += e.results[i].transcript;
          matchSpokenText(text.toLowerCase());
        };
        recognition.onend = () => { if (window.isReadingAlong) recognition.start(); };
        recognition.start();
      }
    }
  }

  function stopReadAlong() {
    if (!window.isReadingAlong) return;
    window.isReadingAlong = false;
    clearTimeout(kidGuidedTimer);
    if (typeof releaseWakeLock === 'function') releaseWakeLock();
    if (typeof clearHighlight === 'function') clearHighlight();
    const btn = document.getElementById('btn-read-along');
    if (btn) {
      btn.classList.remove('recording');
      const lbl = btn.querySelector('.label');
      if (lbl) lbl.textContent = typeof tUI === 'function' ? tUI('readAlong') : t('自己讀', '自己读', 'Read Along');
    }
    if (typeof setRecordingLock === 'function') setRecordingLock('none');
    if (recognition) { recognition.onend = null; try { recognition.stop(); } catch (e) {} }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (e) {} }
  }

  window.startReadAlong = startReadAlong;
  window.stopReadAlong = stopReadAlong;

  function bindModeButtonOnce() {
    const btnMode = document.getElementById('btn-read-mode');
    if (!btnMode || btnMode.dataset.raBound === '1') return;
    btnMode.dataset.raBound = '1';
    btnMode.addEventListener('click', () => {
      if (typeof readAlongMode !== 'undefined') {
        readAlongMode = readAlongMode === 'timed' ? 'speech' : 'timed';
        localStorage.setItem('reading_readAlongMode', readAlongMode);
      }
      syncReadModeUI();
      if (typeof applyUiLanguage === 'function') applyUiLanguage();
      if (typeof applyFontSize === 'function') applyFontSize();
      if (typeof syncQuickButtonsState === 'function') syncQuickButtonsState();
    });
  }

  function registerStepToProgression() {
    if (window.StoryStepRegistry && typeof window.StoryStepRegistry.registerStep === 'function') {
      window.StoryStepRegistry.registerStep({
        id: 'read',
        pluginId: 'read_along',
        order: 20,
        btnId: 'btn-read-along',
        labels: { hk: '自己讀', cn: '自己读', en: 'Read Along' },
        icons: { active: '🎤', locked: '🔒' }
      });
    }
  }

  return {
    mount: () => { ensureReadAlongButton(); bindModeButtonOnce(); syncReadModeUI(); toggleReadModeSettingRow(true); registerStepToProgression(); },
    unmount: () => { stopReadAlong(); if (window.StoryStepRegistry?.unregisterStep) window.StoryStepRegistry.unregisterStep('read'); document.getElementById('btn-read-along')?.remove(); toggleReadModeSettingRow(false); },
    onStoryOpen: () => { stopReadAlong(); ensureReadAlongButton(); },
    onSettingsRender: () => { bindModeButtonOnce(); syncReadModeUI(); toggleReadModeSettingRow(true); },
    onLangChange: () => { ensureReadAlongButton(); syncReadModeUI(); }
  };
})());
