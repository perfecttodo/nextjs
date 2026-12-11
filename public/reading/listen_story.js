var btnPlayTts = document.getElementById('btn-play-tts');
/* 獨立模組：聽故事與點讀朗讀引擎 (listen_story.js) */
var ttsAudioEl = window.ttsAudioEl = window.ttsAudioEl || new Audio();
window.rafId = null;

function getListenButtonLabel() {
  if (!ttsAudioEl.paused) return tUI('pause');
  const curRec = storyParentRecs.at(selectedParentRecIdx);
  if (useParentVoice && curRec && curRec.label) {
    const isEn = (window.isNonChineseVoice ? window.isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) : VOICE_PREFS.at(voiceIdx)?.id === 'en');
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

function applyCurrentPlaybackRate() {
  const rate = SPEEDS.at(speedIdx).rate;
  ttsAudioEl.defaultPlaybackRate = rate;
  ttsAudioEl.playbackRate = rate;
}
ttsAudioEl.addEventListener('loadedmetadata', applyCurrentPlaybackRate);
ttsAudioEl.addEventListener('playing', applyCurrentPlaybackRate);

function updateMediaSession() {
  if (!('mediaSession' in navigator) || !currentStory) return;
  const meta = allStories.find(s => s.id === currentStory.id);
  const resolvedCover = (meta && meta.cover) ? (window.resolveReadingAsset ? window.resolveReadingAsset('coversDir', meta.cover) : meta.cover) : '';
  const coverUrl = resolvedCover ? new URL(resolvedCover, window.location.href).href : '';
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
      const txt = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? token.text : (token['text_' + sId] || token.text);
      const u = new SpeechSynthesisUtterance(txt);
      u.lang = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW'));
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
          .map(tk => (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? tk.text : (tk['text_' + sId] || tk.text))
          .join((window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? ' ' : '');
        const u = new SpeechSynthesisUtterance(segText);
        u.lang = track.lang || ((window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en-US' : (vId === 'hk' ? 'zh-HK' : (vId === 'cn' ? 'zh-CN' : 'zh-TW')));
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
  const isEn = (window.isNonChineseVoice ? window.isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) : VOICE_PREFS.at(voiceIdx)?.id === 'en');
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

window.getListenButtonLabel = getListenButtonLabel;
window.applyCurrentPlaybackRate = applyCurrentPlaybackRate;
window.updateMediaSession = updateMediaSession;
window.getTokenStartTime = getTokenStartTime;
window.playSingleToken = playSingleToken;
window.stopTtsPlayback = stopTtsPlayback;
window.triggerStarCelebration = triggerStarCelebration;
window.handleStoryEnded = handleStoryEnded;
window.syncHighlightLoop = syncHighlightLoop;
