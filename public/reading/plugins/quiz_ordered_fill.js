PluginManager.define('quiz_ordered_fill', (() => {
  'use strict';

  const CFG_KEY = 'reading_quiz_ordered_cfg_v1';
  const MODAL_ID = 'modal-quiz-ordered-fill';
  const TASK_ID = 'ordered_fill';

  try {
    const rawState = JSON.parse(localStorage.getItem('reading_plugins_enabled_v1') || '{}');
    if (rawState.quiz_ordered_fill === undefined) {
      rawState.quiz_ordered_fill = true;
      localStorage.setItem('reading_plugins_enabled_v1', JSON.stringify(rawState));
    }
  } catch {}

  const STOP_WORDS = new Set();

  let active = false;
  let submitted = false;
  let rounds = [];
  let currentRoundIdx = 0;
  let totalTargetWords = 0;
  let segments = [];
  let slots = [];
  let bankItems = [];
  let ctxCallbacks = {};
  let autoTimerId = null;
let qofAudioEl = null;
  let qofSentAudio = null;
  let qofSentStopTimer = null;
  let isPlayingSentence = false;

  function stopSentenceAudio(shouldRender = false) {
    if (qofSentStopTimer) { clearTimeout(qofSentStopTimer); qofSentStopTimer = null; }
    if (qofSentAudio) {
      try { qofSentAudio.pause(); } catch {}
      qofSentAudio = null;
    }
    if (isPlayingSentence) {
      isPlayingSentence = false;
      if (shouldRender && active) renderUI();
    }
  }

  function playCurrentRoundSentence() {
    if (isPlayingSentence) {
      stopSentenceAudio(true);
      return;
    }
    if (qofAudioEl) { try { qofAudioEl.pause(); } catch {} }

    const rData = rounds[currentRoundIdx];
    const tr = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : null;
    if (!rData || !Array.isArray(rData.tokenObjs)) return;

    // 計算本輪句子在主軌道中的起訖毫秒區間
    let startMs = null;
    let endMs = null;
    rData.tokenObjs.forEach(item => {
      const tk = item && item.tkObj;
      if (!tk || typeof tk !== 'object') return;
      const s = Number(tk.startMs ?? tk.start ?? tk.t1 ?? NaN);
      const e = Number(tk.endMs ?? tk.end ?? tk.t2 ?? NaN);
      if (!Number.isNaN(s) && s >= 0) {
        if (startMs === null || s < startMs) startMs = s;
      }
      if (!Number.isNaN(e) && e > 0) {
        if (endMs === null || e > endMs) endMs = e;
      }
    });

    const audioSrc = tr && (tr.audioUrl || tr.naturalAudioUrl);
    if (audioSrc && startMs !== null && endMs !== null && endMs > startMs) {
      try {
        stopSentenceAudio(false);
        const audio = new Audio(audioSrc);
        qofSentAudio = audio;
        isPlayingSentence = true;
        renderUI();

        const beginSec = Math.max(0, (startMs - 60) / 1000);
        const durMs = Math.max(400, (endMs - startMs) + 180);

        audio.addEventListener('loadedmetadata', () => {
          try { audio.currentTime = beginSec; } catch {}
          audio.play().catch(() => stopSentenceAudio(true));
          qofSentStopTimer = setTimeout(() => stopSentenceAudio(true), durMs);
        }, { once: true });

        audio.addEventListener('ended', () => stopSentenceAudio(true), { once: true });
        audio.addEventListener('error', () => stopSentenceAudio(true), { once: true });
        return;
      } catch {
        stopSentenceAudio(true);
      }
    }

    // 備援：若該軌道無時間戳，依序連播本輪詞組單詞音頻
    const wordTks = rData.tokenObjs.map(x => x.tkObj).filter(tk => tk && tk.wordAudio);
    if (wordTks.length > 0) {
      isPlayingSentence = true;
      renderUI();
      let idx = 0;
      const playNext = () => {
        if (!isPlayingSentence || idx >= wordTks.length) {
          stopSentenceAudio(true);
          return;
        }
        const a = new Audio(wordTks[idx++].wordAudio);
        qofSentAudio = a;
        a.onended = playNext;
        a.onerror = playNext;
        a.play().catch(playNext);
      };
      playNext();
    }
  }

  function clearAutoTimer() {
    if (autoTimerId) { clearTimeout(autoTimerId); autoTimerId = null; }
  }

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function getActiveScriptId() {
    if (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' && SCRIPT_PREFS.at(scriptIdx)) {
      return SCRIPT_PREFS.at(scriptIdx).id;
    }
    return getLang();
  }

  function getCfg() {
    try { return Object.assign({ bankSize: 6, autoAdvance: true }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch { return { bankSize: 6, autoAdvance: true }; }
  }
  function saveCfg(patch) {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(Object.assign(getCfg(), patch))); } catch {}
  }

  function getStoryObj() {
    return window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
  }

  function getStoryTitleOnly() {
    const st = getStoryObj();
    if (!st) return '';
    if (typeof getDisplayTitle === 'function') return String(getDisplayTitle(st) || '').trim();
    const l = getLang();
    if (st.titles && typeof st.titles === 'object') {
      return String(st.titles[l] || st.titles.hk || st.titles.tw || st.titles.cn || st.titles.en || '').trim();
    }
    return String(st.title || '').trim();
  }

  // 取得與主畫面完全一致的單詞顯示字形（嚴格跟隨選定字體）
  function getTokenDisplayWord(tk) {
    if (!tk) return '';
    if (typeof tk === 'string') return tk;
    const sId = getActiveScriptId();
    if (getLang() === 'en') return String(tk.text || '');
    if (sId === 'cn') return String(tk.text_cn || tk.text || '');
    if (sId === 'tw') return String(tk.text_tw || tk.text_hk || tk.text || '');
    return String(tk.text_hk || tk.text || '');
  }

  // 100% 沿用主閱讀器與「詞彙填空」的真實單詞音頻播放邏輯（tk.wordAudio / speakSingleTokenTTS）
  function playTokenAudio(tk, fallbackWord) {
    if (localStorage.getItem('reading_quiz_bank_speak_v1') === 'false') return;
    if (tk && tk.wordAudio) {
      try {
        if (qofAudioEl) { qofAudioEl.pause(); qofAudioEl.currentTime = 0; }
        qofAudioEl = new Audio(tk.wordAudio);
        qofAudioEl.play().catch(() => {});
        return;
      } catch {}
    }
    if (typeof window.speakSingleTokenTTS === 'function') {
      try {
        const w = fallbackWord || getTokenDisplayWord(tk);
        window.speakSingleTokenTTS(tk || { text: w, text_hk: w, text_tw: w, text_cn: w }, null);
      } catch {}
    }
  }

  // 直接從 getCurrentTrack().tokens 提取工作台已劃分好的全部詞組物件，絕不重新切詞
  function getParsedStoryTokens() {
    const tr = (typeof getCurrentTrack === 'function') ? getCurrentTrack() : null;
    if (!tr || !Array.isArray(tr.tokens)) return [];
    return tr.tokens;
  }

  function buildAllStoryRounds() {
    const rawTokens = getParsedStoryTokens();
    const titleText = getStoryTitleOnly();
    const isEn = getLang() === 'en';

    rounds = [];
    totalTargetWords = 0;

    const titleClean = titleText.replace(/[\s\n。！？!?：:]/g, '');
    const fullTokens = [];      // [{ text, isBreak, tkObj }]
    const validWordPositions = []; // [{ pos, word, tkObj, isTitle }]
    let seenTitleChars = '';
    let passedTitle = !titleClean;

    rawTokens.forEach((tk) => {
      if (!tk || tk.isBreak || tk === 0 || (Array.isArray(tk) && tk[0] === 0)) {
        fullTokens.push({ text: '\n', isBreak: true, tkObj: null });
        return;
      }
      const w = getTokenDisplayWord(tk);
      if (!w) return;

      const isPunct = Boolean(tk.isPunct) || /^[，。！？、；：.,!?「」『』（）《》\s]+$/.test(w.trim());
      const cleanW = w.trim();

      if (!passedTitle) {
        seenTitleChars += cleanW.replace(/[\s\n。！？!?：:]/g, '');
        const pos = fullTokens.length;
        fullTokens.push({ text: w, isBreak: false, tkObj: tk });
        if (!isPunct && cleanW) {
          const isValid = isEn ? /^[A-Za-z0-9'-]{2,16}$/.test(cleanW) : /^[\u4e00-\u9fa5]{1,6}$/.test(cleanW);
          if (isValid) validWordPositions.push({ pos, word: cleanW, tkObj: tk, isTitle: true });
        }
        if (seenTitleChars.length >= titleClean.length) {
          passedTitle = true;
          fullTokens.push({ text: '\n', isBreak: true, tkObj: null });
        }
        return;
      }

      const pos = fullTokens.length;
      fullTokens.push({ text: w, isBreak: false, tkObj: tk });
      if (!isPunct && cleanW) {
        const isValid = isEn ? /^[A-Za-z0-9'-]{2,16}$/.test(cleanW) : /^[\u4e00-\u9fa5]{1,6}$/.test(cleanW);
        if (isValid) validWordPositions.push({ pos, word: cleanW, tkObj: tk, isTitle: false });
      }
    });

    totalTargetWords = validWordPositions.length;
    const titleWords = validWordPositions.filter(x => x.isTitle);
    const bodyWords = validWordPositions.filter(x => !x.isTitle);
    const PER_ROUND = 3;

    const pushChunks = (wordList, isTitleFlag) => {
      // 按順序分組，每輪最多 PER_ROUND 個詞，且保證同一輪內絕不出現重複字面的目標詞（消除順序歧義）
      const groupedChunks = [];
      let curChunk = [];
      let curWordSet = new Set();
      for (const item of wordList) {
        const norm = item.word.toLowerCase();
        if (curChunk.length >= PER_ROUND || curWordSet.has(norm)) {
          if (curChunk.length > 0) groupedChunks.push(curChunk);
          curChunk = [item];
          curWordSet = new Set([norm]);
        } else {
          curChunk.push(item);
          curWordSet.add(norm);
        }
      }
      if (curChunk.length > 0) groupedChunks.push(curChunk);

      for (const chunk of groupedChunks) {
        const firstPos = chunk[0].pos;
        const lastPos = chunk[chunk.length - 1].pos;

        let startTok = firstPos;
        while (startTok > 0 && !fullTokens[startTok - 1].isBreak && !/[。！？!?\n.]/.test(fullTokens[startTok - 1].text)) {
          startTok--;
        }
        let endTok = lastPos;
        while (endTok < fullTokens.length - 1 && !fullTokens[endTok].isBreak && !/[。！？!?\n.]/.test(fullTokens[endTok].text)) {
          endTok++;
        }

        const sliceObjs = fullTokens.slice(startTok, endTok + 1).filter(x => !x.isBreak);
        // 重新映射 chunk 在 sliceObjs 裡的相對索引
        const rawSlice = fullTokens.slice(startTok, endTok + 1);
        const targetRelPositions = [];
        let cleanIdx = 0;
        const targetPosSet = new Set(chunk.map(c => c.pos));
        rawSlice.forEach((item, rawOffset) => {
          if (item.isBreak) return;
          if (targetPosSet.has(startTok + rawOffset)) {
            targetRelPositions.push(cleanIdx);
          }
          cleanIdx++;
        });

        rounds.push({
          isTitleRound: isTitleFlag,
          tokenObjs: sliceObjs,
          targetPositions: targetRelPositions
        });
      }
    };

    if (titleWords.length > 0) pushChunks(titleWords, true);
    if (bodyWords.length > 0) pushChunks(bodyWords, false);
  }

  // 100% 從本篇故事已劃分好的詞組物件中隨機抽取干擾詞，保留原始 tkObj 以播放真實音頻
  function collectStoryDistractorObjects(excludeWordSet) {
    const rawTokens = getParsedStoryTokens();
    const isEn = getLang() === 'en';
    const seen = new Set(Array.from(excludeWordSet).map(x => String(x || '').trim().toLowerCase()));
    const candidates = [];

    rawTokens.forEach((tk) => {
      if (!tk || tk.isBreak || tk === 0) return;
      const w = getTokenDisplayWord(tk).trim();
      const isPunct = Boolean(tk.isPunct) || /^[，。！？、；：.,!?「」『』（）《》\s]+$/.test(w);
      const normW = w.toLowerCase();
      if (isPunct || !w || seen.has(normW) || STOP_WORDS.has(w)) return;
      const isValid = isEn ? /^[A-Za-z0-9'-]{2,16}$/.test(w) : /^[\u4e00-\u9fa5]{1,6}$/.test(w);
      if (isValid) {
        seen.add(normW);
        candidates.push({ word: w, tkObj: tk });
      }
    });

    return candidates.sort(() => Math.random() - 0.5);
  }

  function loadRound(rIdx) {
    clearAutoTimer();
    stopSentenceAudio(false);
    currentRoundIdx = Math.max(0, Math.min(rIdx, rounds.length - 1));
    submitted = false;
    segments = [];
    slots = [];
    bankItems = [];

    const rData = rounds[currentRoundIdx];
    if (!rData) return;

    const isEn = getLang() === 'en';
    const targetWordSet = new Set();
    const blankPosSet = new Set(rData.targetPositions);
    let slotCounter = 0;

    rData.tokenObjs.forEach((item, idx) => {
      if (idx > 0 && isEn && !/^[.,!?;:'")\]\-—…]+$/.test(item.text)) {
        segments.push(' ');
      }
      if (blankPosSet.has(idx)) {
        const targetWord = item.text.trim();
        targetWordSet.add(targetWord);
        const slotObj = { idx: slotCounter, targetWord, tkObj: item.tkObj, filledItem: null };
        slots.push(slotObj);
        segments.push(slotObj);
        slotCounter++;
      } else {
        segments.push(item.text);
      }
    });

    const bankSize = Math.max(5, Math.min(7, Number(getCfg().bankSize) || 6));
    const distractorNeed = Math.max(2, bankSize - slots.length);
    const distractors = collectStoryDistractorObjects(targetWordSet).slice(0, distractorNeed);

    const combined = [
      ...slots.map(s => ({ word: s.targetWord, tkObj: s.tkObj })),
      ...distractors
    ].sort(() => Math.random() - 0.5);

    bankItems = combined.map((entry, i) => ({
      id: 'ofb_' + currentRoundIdx + '_' + i + '_' + Math.random().toString(36).slice(2, 6),
      word: entry.word,
      tkObj: entry.tkObj,
      used: false
    }));
  }

  function getNextEmptySlot() {
    return slots.find(s => !s.filledItem) || null;
  }

  function performSubmit() {
    if (submitted || getNextEmptySlot()) return;
    submitted = true;
    const ok = slots.every(s => s.filledItem && s.filledItem.word === s.targetWord);
    try {
      if (typeof SoundFX !== 'undefined' && SoundFX.play) {
        SoundFX.play(ok ? 'success' : 'wrong', true);
      }
    } catch {}
    renderUI();

    if (ok && getCfg().autoAdvance !== false) {
      clearAutoTimer();
      autoTimerId = setTimeout(() => {
        if (!active || !submitted) return;
        const isLast = currentRoundIdx >= rounds.length - 1;
        if (!isLast) {
          loadRound(currentRoundIdx + 1);
          renderUI();
        } else {
          stopQuiz();
          if (ctxCallbacks.onComplete) {
            ctxCallbacks.onComplete({
              score: 100,
              rightCount: totalTargetWords,
              total: totalTargetWords,
              taskLabel: t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill')
            });
          }
        }
      }, 1150);
    }
  }

  function ensureModal() {
    let m = document.getElementById(MODAL_ID);
    if (!m) {
      m = document.createElement('div');
      m.id = MODAL_ID;
      m.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(15,23,42,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;';
      document.body.appendChild(m);
    }
    m.classList.remove('hidden');
    m.style.display = 'flex';
    return m;
  }

  function renderUI() {
    const modal = ensureModal();
    if (rounds.length === 0) {
      modal.innerHTML = `<div class="modal-card" style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:380px;width:100%;padding:20px;text-align:center;">
        <p style="font-weight:900;color:#78350F;margin-bottom:14px;">⚠️ ${t('本篇故事暫無可順序填空的已分詞內容', '本篇故事暂无可顺序填空的已分词内容', 'No tokenized words found in this story')}</p>
        <button type="button" id="of-btn-close" class="qz-hdr-btn" style="padding:8px 18px;border-radius:10px;border:none;background:#F59E0B;color:#FFF;font-weight:900;cursor:pointer;">${t('關閉', '关闭', 'Close')}</button>
      </div>`;
      const listenSentBtn = modal.querySelector('#of-btn-listen-sent');
    if (listenSentBtn) listenSentBtn.onclick = () => playCurrentRoundSentence();

    modal.querySelector('#of-btn-close').onclick = () => { stopQuiz(); if (ctxCallbacks.onCancel) ctxCallbacks.onCancel(); };
      return;
    }

    const nextSlot = getNextEmptySlot();
    const allFilled = !nextSlot;
    const allCorrect = submitted && slots.every(s => s.filledItem && s.filledItem.word === s.targetWord);
    const isLastRound = currentRoundIdx >= rounds.length - 1;

    let prevCompletedWords = 0;
    for (let i = 0; i < currentRoundIdx; i++) prevCompletedWords += rounds[i].targetPositions.length;
    const doneWordsNow = prevCompletedWords + (allCorrect ? slots.length : 0);

    const sentenceHtml = segments.map(seg => {
      if (typeof seg === 'string') return `<span>${seg}</span>`;
      const isCurrent = !submitted && nextSlot && nextSlot.idx === seg.idx;
      const isFilled = !!seg.filledItem;
      const isRight = submitted && isFilled && seg.filledItem.word === seg.targetWord;
      const isWrong = submitted && (!isFilled || seg.filledItem.word !== seg.targetWord);

      let style = 'display:inline-flex;align-items:center;justify-content:center;min-width:60px;padding:3px 10px;margin:2px 4px;border-radius:10px;font-weight:900;vertical-align:middle;transition:all .15s;';
      if (isRight) style += 'background:#DCFCE7;border:2px solid #16A34A;color:#15803D;';
      else if (isWrong) style += 'background:#FEE2E2;border:2px solid #DC2626;color:#B91C1C;';
      else if (isCurrent) style += 'background:#FEF3C7;border:2.5px dashed #D97706;color:#B45309;box-shadow:0 0 0 3px rgba(245,158,11,0.22);';
      else if (isFilled) style += 'background:#EFF6FF;border:2px solid #3B82F6;color:#1D4ED8;cursor:pointer;';
      else style += 'background:#F1F5F9;border:2px dashed #CBD5E1;color:#94A3B8;';

      const globalNum = prevCompletedWords + seg.idx + 1;
      const label = isFilled ? `${seg.filledItem.word}${isRight ? ' ✓' : (isWrong ? ' ✗' : '')}` : `(${globalNum})`;
      return `<span data-of-slot="${seg.idx}" style="${style}">${label}</span>`;
    }).join('');

    let statusBanner = '';
    if (!submitted) {
      const globalTargetNum = nextSlot ? (prevCompletedWords + nextSlot.idx + 1) : 0;
      statusBanner = nextSlot
        ? `<div style="background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:10px;padding:6px 10px;margin-bottom:10px;font-size:13px;font-weight:800;color:#B45309;text-align:center;">👉 ${t(`請按順序點選下方字詞，填入【第 ${globalTargetNum} / ${totalTargetWords} 個字詞】`, `请按顺序点选下方字词，填入【第 ${globalTargetNum} / ${totalTargetWords} 个字词】`, `Tap a word below for Word #${globalTargetNum} of ${totalTargetWords}`)}</div>`
        : `<div style="background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:10px;padding:6px 10px;margin-bottom:10px;font-size:13px;font-weight:800;color:#1D4ED8;text-align:center;">✨ ${t('本輪已按順序填好！請點擊下方「提交檢查」', '本轮已按顺序填好！请点击下方「提交检查」', 'Blanks filled! Tap Submit to check')}</div>`;
    } else if (allCorrect) {
      statusBanner = isLastRound
        ? `<div style="background:#DCFCE7;border:2px solid #22C55E;border-radius:12px;padding:10px;margin-bottom:10px;font-size:14px;font-weight:900;color:#15803D;text-align:center;">🎉 ${t(`太棒了！全篇故事全部 ${totalTargetWords} 個字詞都按順序填寫正確！`, `太棒了！全篇故事全部 ${totalTargetWords} 个字词都按顺序填写正确！`, `Awesome! All ${totalTargetWords} story words completed in order!`)}</div>`
        : `<div style="background:#DCFCE7;border:2px solid #22C55E;border-radius:12px;padding:10px;margin-bottom:10px;font-size:14px;font-weight:900;color:#15803D;text-align:center;">✅ ${t(`第 ${currentRoundIdx + 1}/${rounds.length} 輪全部填對！繼續完成剩餘字詞吧！`, `第 ${currentRoundIdx + 1}/${rounds.length} 轮全部填对！继续完成剩余字词吧！`, `Round ${currentRoundIdx + 1}/${rounds.length} passed! Continue to next words!`)}</div>`;
    } else {
      statusBanner = `<div style="background:#FEF2F2;border:2px solid #EF4444;border-radius:12px;padding:10px;margin-bottom:10px;font-size:14px;font-weight:900;color:#B91C1C;text-align:center;">❌ ${t('挑戰失敗！沒有全部填對，請點擊下方按鈕重新測試！', '挑战失败！没有全部填对，请点击下方按钮重新测试！', 'Failed! Not all blanks are correct. Please retry!')}</div>`;
    }

    const listenBtnHtml = `<button type="button" id="of-btn-listen-sent" class="qz-hdr-btn" style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px !important;min-height:auto !important;border-radius:99px;border:1.5px solid ${isPlayingSentence ? '#DC2626' : '#F59E0B'};background:${isPlayingSentence ? '#FEE2E2' : '#FFFFFF'};color:${isPlayingSentence ? '#B91C1C' : '#B45309'};font-size:12px !important;font-weight:900;cursor:pointer;white-space:nowrap;flex-shrink:0;">${isPlayingSentence ? t('⏹️ 停止朗讀', '⏹️ 停止朗读', '⏹️ Stop') : t('🔊 朗讀本輪完整句子', '🔊 朗读本轮完整句子', '🔊 Listen Sentence')}</button>`;

    const headerBanner = rounds[currentRoundIdx]?.isTitleRound
      ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#DBEAFE,#BFDBFE);color:#1E3A8A;font-size:13px !important;font-weight:900;"><span>🏷️ ${t('故事標題順序挑戰', '故事标题顺序挑战', 'Title Challenge')}</span>${listenBtnHtml}</div>`
      : `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);color:#78350F;font-size:13px !important;font-weight:900;"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${getStoryTitleOnly() ? '📖 《' + getStoryTitleOnly() + '》' : '📖 ' + t('故事正文句子', '故事正文句子', 'Story Sentence')}</span>${listenBtnHtml}</div>`;

    modal.innerHTML = `
      <div class="modal-card" style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:450px;width:100%;max-height:88vh;overflow-y:auto;padding:16px;box-shadow:0 20px 45px rgba(0,0,0,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed #FDE68A;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="font-size:14px !important;font-weight:900;color:#78350F;white-space:nowrap;">🎯 ${t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill')}</span>
            <span style="background:#FEF3C7;border:1px solid #F59E0B;color:#B45309;font-size:11px !important;font-weight:900;padding:2px 8px;border-radius:99px;white-space:nowrap;">${t(`第 ${currentRoundIdx + 1}/${rounds.length} 輪 · 已填 ${doneWordsNow}/${totalTargetWords}詞`, `第 ${currentRoundIdx + 1}/${rounds.length} 轮 · 已填 ${doneWordsNow}/${totalTargetWords}词`, `R${currentRoundIdx + 1}/${rounds.length} · ${doneWordsNow}/${totalTargetWords}W`)}</span>
            <button type="button" id="of-btn-auto-toggle" class="qz-hdr-btn" title="${t('點擊切換自動或手動提交', '点击切换自动或手动提交', 'Toggle Auto / Manual mode')}" style="padding:2px 8px !important;min-height:auto !important;border-radius:99px;border:1.5px solid ${getCfg().autoAdvance !== false ? '#16A34A' : '#94A3B8'};background:${getCfg().autoAdvance !== false ? '#DCFCE7' : '#F1F5F9'};color:${getCfg().autoAdvance !== false ? '#15803D' : '#475569'};font-size:11px !important;font-weight:900;cursor:pointer;white-space:nowrap;">${getCfg().autoAdvance !== false ? t('⚡自動', '⚡自动', '⚡Auto') : t('👆手動', '👆手动', '👆Manual')}</button>
          </div>
          <button type="button" id="of-btn-close" class="qz-hdr-btn" style="border:none;background:#F1F5F9;color:#64748B;border-radius:99px;width:28px;height:28px !important;min-height:28px !important;padding:0 !important;font-size:13px !important;font-weight:bold;cursor:pointer;flex-shrink:0;">✕</button>
        </div>

        ${statusBanner}
        ${headerBanner}

        <div style="background:#FFFFFF;border:1.5px solid #E2E8F0;border-radius:14px;padding:14px 12px;margin-bottom:12px;font-size:18px;line-height:2;color:#1E293B;font-weight:700;">
          ${sentenceHtml}
        </div>

        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;margin-bottom:14px;">
          ${bankItems.map(item => `
            <button type="button" data-of-bank="${item.id}" ${(item.used || submitted) ? 'disabled' : ''}
              style="padding:11px 6px;border-radius:12px;border:2px solid ${item.used ? '#E2E8F0' : '#F59E0B'};background:${item.used ? '#F1F5F9' : '#FFFBEB'};color:${item.used ? '#94A3B8' : '#78350F'};font-size:17px;font-weight:900;cursor:${item.used ? 'default' : 'pointer'};opacity:${item.used ? '0.45' : '1'};">
              ${item.word}
            </button>
          `).join('')}
        </div>

        <div style="display:flex;gap:8px;">
          ${!submitted ? `
            <button type="button" id="of-btn-clear" class="qz-hdr-btn" style="padding:10px 12px !important;min-height:auto !important;border-radius:12px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px !important;font-weight:800;cursor:pointer;">↩️ ${t('清空重填', '清空重填', 'Clear')}</button>
            <button type="button" id="of-btn-submit" class="qz-hdr-btn" ${allFilled ? '' : 'disabled'} style="flex:1;padding:10px !important;min-height:auto !important;border-radius:12px;border:none;background:${allFilled ? '#16A34A' : '#CBD5E1'};color:#FFF;font-size:14px !important;font-weight:900;cursor:${allFilled ? 'pointer' : 'not-allowed'};">✅ ${t('提交檢查', '提交检查', 'Submit')}</button>
          ` : (allCorrect ? (isLastRound ? `
            <button type="button" id="of-btn-pass" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#16A34A;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">🏆 ${t('全篇過關領獎繼續', '全篇过关领奖继续', 'Complete Story Quiz')}</button>
          ` : `
            <button type="button" id="of-btn-next-round" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#0284C7;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">➡️ ${t(`進入第 ${currentRoundIdx + 2}/${rounds.length} 輪`, `进入第 ${currentRoundIdx + 2}/${rounds.length} 轮`, `Next Round (${currentRoundIdx + 2}/${rounds.length})`)}</button>
          `) : `
            <button type="button" id="of-btn-retry" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#DC2626;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">🔄 ${t('重新測試（隨機換詞）', '重新测试（随机换词）', 'Retry Round')}</button>
          `)}
        </div>
      </div>
    `;

    setTimeout(() => window.QuizBigFontHelper?.attach(modal), 0);

    const autoToggleBtn = modal.querySelector('#of-btn-auto-toggle');
    if (autoToggleBtn) {
      autoToggleBtn.onclick = () => {
        clearAutoTimer();
        const nextAuto = !(getCfg().autoAdvance !== false);
        saveCfg({ autoAdvance: nextAuto });
        renderUI();
        if (nextAuto && !submitted && !getNextEmptySlot()) {
          autoTimerId = setTimeout(() => performSubmit(), 400);
        }
      };
    }

    modal.querySelector('#of-btn-close').onclick = () => {
      stopQuiz();
      if (ctxCallbacks.onCancel) ctxCallbacks.onCancel();
    };

    modal.querySelectorAll('[data-of-bank]').forEach(btn => {
      btn.onclick = () => {
        if (submitted) return;
        const targetSlot = getNextEmptySlot();
        if (!targetSlot) return;
        const bItem = bankItems.find(x => x.id === btn.dataset.ofBank);
        if (!bItem || bItem.used) return;
        bItem.used = true;
        targetSlot.filledItem = bItem;
        playTokenAudio(bItem.tkObj, bItem.word);
        renderUI();
        if (!getNextEmptySlot() && getCfg().autoAdvance !== false) {
          clearAutoTimer();
          autoTimerId = setTimeout(() => performSubmit(), 450);
        }
      };
    });

    modal.querySelectorAll('[data-of-slot]').forEach(el => {
      el.onclick = () => {
        if (submitted) return;
        clearAutoTimer();
        const sIdx = Number(el.dataset.ofSlot);
        if (!slots[sIdx] || !slots[sIdx].filledItem) return;
        for (let i = sIdx; i < slots.length; i++) {
          if (slots[i].filledItem) {
            slots[i].filledItem.used = false;
            slots[i].filledItem = null;
          }
        }
        renderUI();
      };
    });

    const clearBtn = modal.querySelector('#of-btn-clear');
    if (clearBtn) {
      clearBtn.onclick = () => {
        clearAutoTimer();
        slots.forEach(s => { if (s.filledItem) { s.filledItem.used = false; s.filledItem = null; } });
        renderUI();
      };
    }

    const subBtn = modal.querySelector('#of-btn-submit');
    if (subBtn) {
      subBtn.onclick = () => { clearAutoTimer(); performSubmit(); };
    }

    const nextRoundBtn = modal.querySelector('#of-btn-next-round');
    if (nextRoundBtn) {
      nextRoundBtn.onclick = () => {
        loadRound(currentRoundIdx + 1);
        renderUI();
      };
    }

    const passBtn = modal.querySelector('#of-btn-pass');
    if (passBtn) {
      passBtn.onclick = () => {
        stopQuiz();
        if (ctxCallbacks.onComplete) {
          ctxCallbacks.onComplete({
            score: 100,
            rightCount: totalTargetWords,
            total: totalTargetWords,
            taskLabel: t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill')
          });
        }
      };
    }

    const retryBtn = modal.querySelector('#of-btn-retry');
    if (retryBtn) {
      retryBtn.onclick = () => {
        loadRound(currentRoundIdx);
        renderUI();
      };
    }
  }

  function startQuiz(ctx = {}) {
    active = true;
    ctxCallbacks = ctx || {};
    buildAllStoryRounds();
    loadRound(0);
    renderUI();
  }

  function stopQuiz() {
    clearAutoTimer();
    stopSentenceAudio(false);
    active = false;
    window.QuizBigFontHelper?.detach(document.getElementById(MODAL_ID));
    const m = document.getElementById(MODAL_ID);
    if (m) { m.classList.add('hidden'); m.style.display = 'none'; }
  }

  function registerToHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') return;
    window.QuizTaskRegistry.registerTask({
      id: TASK_ID,
      pluginId: 'quiz_ordered_fill',
      order: 90,
      icon: '🎯',
      labels: { hk: '順序詞彙闖關', cn: '顺序词汇闯关', en: 'Ordered Word Fill' },
      isAvailable: () => getParsedStoryTokens().length > 0,
      isInProgress: () => active,
      start: (ctx) => startQuiz(ctx),
      stop: () => stopQuiz()
    });
    if (document.getElementById('quiz-exam-dock') && typeof window.renderHubDock === 'function') {
      window.renderHubDock();
    }
  }

  const settingsSchema = [{
    key: 'bankSize',
    type: 'segmented',
    default: '6',
    get: () => String(getCfg().bankSize || 6),
    set: (v) => saveCfg({ bankSize: Number(v) || 6 }),
    options: [
      { value: '5', labels: { hk: '5詞', cn: '5词', en: '5W' } },
      { value: '6', labels: { hk: '6詞', cn: '6词', en: '6W' } },
      { value: '7', labels: { hk: '7詞', cn: '7词', en: '7W' } }
    ]
  }, {
    key: 'autoAdvance',
    type: 'segmented',
    default: 'true',
    get: () => String(getCfg().autoAdvance !== false),
    set: (v) => saveCfg({ autoAdvance: v === 'true' }),
    options: [
      { value: 'true', labels: { hk: '⚡自動', cn: '⚡自动', en: 'Auto' } },
      { value: 'false', labels: { hk: '👆手動', cn: '👆手动', en: 'Manual' } }
    ]
  }];

  window.addEventListener('reading:quiz-registry-ready', registerToHub);
  registerToHub();

  return {
    settings: settingsSchema,
    mount: () => { registerToHub(); },
    unmount: () => {
      if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask(TASK_ID);
      stopQuiz();
      document.getElementById(MODAL_ID)?.remove();
    },
    onLangChange: () => {
      if (active) {
        buildAllStoryRounds();
        loadRound(currentRoundIdx);
        renderUI();
      }
    },
    onStoryOpen: () => { if (active) stopQuiz(); }
  };
})());
