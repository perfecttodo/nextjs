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

  function clearAutoTimer() {
    if (autoTimerId) { clearTimeout(autoTimerId); autoTimerId = null; }
  }

  function stopSentenceAudio(updateBtnOnly = false) {
    if (qofSentStopTimer) { clearTimeout(qofSentStopTimer); qofSentStopTimer = null; }
    if (qofSentAudio) {
      try { qofSentAudio.pause(); } catch {}
      qofSentAudio = null;
    }
    if (isPlayingSentence) {
      isPlayingSentence = false;
      if (updateBtnOnly) updateListenButtonState();
    }
  }

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en, ja) => { const l = getLang(); if (l === 'ja') return ja || en || hk; return l === 'en' ? en : (l === 'cn' ? cn : hk); };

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

  function getTokenDisplayWord(tk) {
    if (!tk) return '';
    if (typeof tk === 'string') return tk;
    const sId = getActiveScriptId();
    if (getLang() === 'en') return String(tk.text || '');
    if (sId === 'cn') return String(tk.text_cn || tk.text || '');
    if (sId === 'tw') return String(tk.text_tw || tk.text_hk || tk.text || '');
    return String(tk.text_hk || tk.text || '');
  }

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

  function updateListenButtonState() {
    const btn = document.getElementById('of-btn-listen-sent');
    if (!btn) return;
    btn.style.borderColor = isPlayingSentence ? '#DC2626' : '#F59E0B';
    btn.style.background = isPlayingSentence ? '#FEE2E2' : '#FFFFFF';
    btn.style.color = isPlayingSentence ? '#B91C1C' : '#B45309';
    btn.textContent = isPlayingSentence
      ? t('⏹️ 停止朗讀', '⏹️ 停止朗读', '⏹️ Stop', '⏹️ 停止')
      : t('🔊 朗讀本輪完整句子', '🔊 朗读本轮完整句子', '🔊 Listen Sentence', '🔊 この文を聞く');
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

    let startMs = null;
    let endMs = null;
    rData.tokenObjs.forEach(item => {
      const tk = item && item.tkObj;
      if (!tk || typeof tk !== 'object') return;
      const s = Number(tk.startMs ?? tk.start ?? tk.t1 ?? NaN);
      const e = Number(tk.endMs ?? tk.end ?? tk.t2 ?? NaN);
      if (!Number.isNaN(s) && s >= 0 && (startMs === null || s < startMs)) startMs = s;
      if (!Number.isNaN(e) && e > 0 && (endMs === null || e > endMs)) endMs = e;
    });

    const audioSrc = tr && (tr.audioUrl || tr.naturalAudioUrl);
    if (audioSrc && startMs !== null && endMs !== null && endMs > startMs) {
      try {
        stopSentenceAudio(false);
        const audio = new Audio(audioSrc);
        qofSentAudio = audio;
        isPlayingSentence = true;
        updateListenButtonState();

        const beginSec = Math.max(0, (startMs - 50) / 1000);
        const durMs = Math.max(400, (endMs - startMs) + 160);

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

    const wordTks = rData.tokenObjs.map(x => x.tkObj).filter(tk => tk && tk.wordAudio);
    if (wordTks.length > 0) {
      isPlayingSentence = true;
      updateListenButtonState();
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

  function getParsedStoryTokens() {
    if (typeof currentStory === 'undefined' || !currentStory || !currentStory.tracks) return [];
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
    const fullTokens = [];
    const validWordPositions = [];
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

    // 提速核心：每輪最多 5 個不重複目標詞（依候選池大小動態對齊，減少近一半的翻頁等待）
    const cfgBank = Math.max(5, Math.min(7, Number(getCfg().bankSize) || 6));
    const PER_ROUND = Math.min(5, Math.max(4, cfgBank - 1));

    const pushChunks = (wordList, isTitleFlag) => {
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
      if (isPunct || !w || seen.has(normW)) return;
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
    const distractorNeed = Math.max(1, bankSize - slots.length);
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

  // 零閃爍局部 DOM 同步：不重建整個彈窗與工具列，支援孩子高速無擾連點
  function syncInteractiveStateOnly() {
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    const nextSlot = getNextEmptySlot();
    const allFilled = !nextSlot;
    const allCorrect = submitted && slots.every(s => s.filledItem && s.filledItem.word === s.targetWord);
    const isLastRound = currentRoundIdx >= rounds.length - 1;

    let prevCompletedWords = 0;
    for (let i = 0; i < currentRoundIdx; i++) prevCompletedWords += rounds[i].targetPositions.length;
    const doneWordsNow = prevCompletedWords + (allCorrect ? slots.length : 0);

    // 1. 局部更新進度徽章
    const progBadge = modal.querySelector('#of-progress-badge');
    if (progBadge) {
      progBadge.textContent = t(
        `第 ${currentRoundIdx + 1}/${rounds.length} 輪 · 已填 ${doneWordsNow}/${totalTargetWords}詞`,
        `第 ${currentRoundIdx + 1}/${rounds.length} 轮 · 已填 ${doneWordsNow}/${totalTargetWords}词`,
        `R${currentRoundIdx + 1}/${rounds.length} · ${doneWordsNow}/${totalTargetWords}W`
      );
    }

    // 2. 局部更新每個空格樣式與文字
    slots.forEach((seg) => {
      const el = modal.querySelector(`[data-of-slot="${seg.idx}"]`);
      if (!el) return;
      const isCurrent = !submitted && nextSlot && nextSlot.idx === seg.idx;
      const isFilled = !!seg.filledItem;
      const isRight = submitted && isFilled && seg.filledItem.word === seg.targetWord;
      const isWrong = submitted && (!isFilled || seg.filledItem.word !== seg.targetWord);

      const globalNum = prevCompletedWords + seg.idx + 1;
      el.textContent = isFilled ? `${seg.filledItem.word}${isRight ? ' ✓' : (isWrong ? ' ✗' : '')}` : `(${globalNum})`;

      if (isRight) {
        el.style.background = '#DCFCE7'; el.style.border = '2px solid #16A34A'; el.style.color = '#15803D'; el.style.boxShadow = 'none'; el.style.cursor = 'default';
      } else if (isWrong) {
        el.style.background = '#FEE2E2'; el.style.border = '2px solid #DC2626'; el.style.color = '#B91C1C'; el.style.boxShadow = 'none'; el.style.cursor = 'default';
      } else if (isCurrent) {
        el.style.background = '#FEF3C7'; el.style.border = '2.5px dashed #D97706'; el.style.color = '#B45309'; el.style.boxShadow = '0 0 0 3px rgba(245,158,11,0.22)'; el.style.cursor = 'default';
      } else if (isFilled) {
        el.style.background = '#EFF6FF'; el.style.border = '2px solid #3B82F6'; el.style.color = '#1D4ED8'; el.style.boxShadow = 'none'; el.style.cursor = 'pointer';
      } else {
        el.style.background = '#F1F5F9'; el.style.border = '2px dashed #CBD5E1'; el.style.color = '#94A3B8'; el.style.boxShadow = 'none'; el.style.cursor = 'default';
      }
    });

    // 3. 局部更新候選按鈕可用狀態
    bankItems.forEach((item) => {
      const btn = modal.querySelector(`[data-of-bank="${item.id}"]`);
      if (!btn) return;
      const disabled = item.used || submitted;
      btn.disabled = disabled;
      btn.style.borderColor = item.used ? '#E2E8F0' : '#F59E0B';
      btn.style.background = item.used ? '#F1F5F9' : '#FFFBEB';
      btn.style.color = item.used ? '#94A3B8' : '#78350F';
      btn.style.cursor = disabled ? 'default' : 'pointer';
      btn.style.opacity = item.used ? '0.42' : '1';
    });

    // 4. 局部更新固定高度狀態提示列（不造成畫面跳動）
    const statusBox = modal.querySelector('#of-status-banner');
    if (statusBox) {
      if (!submitted) {
        const globalTargetNum = nextSlot ? (prevCompletedWords + nextSlot.idx + 1) : 0;
        statusBox.style.background = nextSlot ? '#FFFBEB' : '#EFF6FF';
        statusBox.style.border = nextSlot ? '1.5px solid #FDE68A' : '1.5px solid #BFDBFE';
        statusBox.style.color = nextSlot ? '#B45309' : '#1D4ED8';
        statusBox.textContent = nextSlot
          ? `👉 ${t(`請按順序點選字詞填入【第 ${globalTargetNum} / ${totalTargetWords} 詞】`, `请按顺序点选字词填入【第 ${globalTargetNum} / ${totalTargetWords} 词】`, `Pick word #${globalTargetNum} of ${totalTargetWords}`)}`
          : `✨ ${t('已填滿！正在檢查...', '已填满！正在检查...', 'Filled! Checking...')}`;
      } else if (allCorrect) {
        statusBox.style.background = '#DCFCE7';
        statusBox.style.border = '2px solid #22C55E';
        statusBox.style.color = '#15803D';
        statusBox.textContent = isLastRound
          ? `🎉 ${t(`太棒了！全篇 ${totalTargetWords} 個字詞全部按順序填對！`, `太棒了！全篇 ${totalTargetWords} 个字词全部按顺序填对！`, `Awesome! All ${totalTargetWords} words completed!`)}`
          : `✅ ${t(`第 ${currentRoundIdx + 1}/${rounds.length} 輪全對！自動進入下一輪...`, `第 ${currentRoundIdx + 1}/${rounds.length} 轮全对！自动进入下一轮...`, `Round ${currentRoundIdx + 1}/${rounds.length} passed!`)}`;
      } else {
        statusBox.style.background = '#FEF2F2';
        statusBox.style.border = '2px solid #EF4444';
        statusBox.style.color = '#B91C1C';
        statusBox.textContent = `❌ ${t('沒有全部填對！請點擊下方「重新測試」重考本輪', '没有全部填对！请点击下方「重新测试」重考本轮', 'Not all correct! Tap Retry to try again')}`;
      }
    }

    // 5. 局部更新底部操作區按鈕
    const footerBox = modal.querySelector('#of-footer-actions');
    if (footerBox) {
      if (!submitted) {
        footerBox.innerHTML = `
          <button type="button" id="of-btn-clear" class="qz-hdr-btn" style="padding:10px 12px !important;min-height:auto !important;border-radius:12px;border:1.5px solid #CBD5E1;background:#F8FAFC;color:#475569;font-size:13px !important;font-weight:800;cursor:pointer;">↩️ ${t('清空重填', '清空重填', 'Clear', 'やり直す')}</button>
          <button type="button" id="of-btn-submit" class="qz-hdr-btn" ${allFilled ? '' : 'disabled'} style="flex:1;padding:10px !important;min-height:auto !important;border-radius:12px;border:none;background:${allFilled ? '#16A34A' : '#CBD5E1'};color:#FFF;font-size:14px !important;font-weight:900;cursor:${allFilled ? 'pointer' : 'not-allowed'};">✅ ${t('提交檢查', '提交检查', 'Submit', '答え合わせ')}</button>
        `;
        footerBox.querySelector('#of-btn-clear').onclick = () => {
          clearAutoTimer();
          slots.forEach(s => { if (s.filledItem) { s.filledItem.used = false; s.filledItem = null; } });
          syncInteractiveStateOnly();
        };
        footerBox.querySelector('#of-btn-submit').onclick = () => { clearAutoTimer(); performSubmit(); };
      } else if (allCorrect) {
        footerBox.innerHTML = isLastRound
          ? `<button type="button" id="of-btn-pass" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#16A34A;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">🏆 ${t('全篇過關領獎繼續', '全篇过关领奖继续', 'Complete Story Quiz', '全問クリア！次へ')}</button>`
          : `<button type="button" id="of-btn-next-round" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#0284C7;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">➡️ ${t(`立即進入第 ${currentRoundIdx + 2}/${rounds.length} 輪`, `立即进入第 ${currentRoundIdx + 2}/${rounds.length} 轮`, `Next Round (${currentRoundIdx + 2}/${rounds.length})`)}</button>`;
        const passBtn = footerBox.querySelector('#of-btn-pass');
        if (passBtn) passBtn.onclick = () => finishWholeQuiz();
        const nextBtn = footerBox.querySelector('#of-btn-next-round');
        if (nextBtn) nextBtn.onclick = () => { loadRound(currentRoundIdx + 1); renderRoundShell(); };
      } else {
        footerBox.innerHTML = `<button type="button" id="of-btn-retry" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#DC2626;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">🔄 ${t('重新測試（隨機換詞）', '重新测试（随机换词）', 'Retry Round', 'もう一度挑戦')}</button>`;
        footerBox.querySelector('#of-btn-retry').onclick = () => { loadRound(currentRoundIdx); renderRoundShell(); };
      }
    }
  }

  function finishWholeQuiz() {
    stopQuiz();
    if (ctxCallbacks.onComplete) {
      ctxCallbacks.onComplete({
        score: 100,
        rightCount: totalTargetWords,
        total: totalTargetWords,
        taskLabel: t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill', '順番ことばチャレンジ')
      });
    }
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
    syncInteractiveStateOnly();

    if (ok && getCfg().autoAdvance !== false) {
      clearAutoTimer();
      // 極速絲滑切題：550ms 即可無擾跳轉下一輪或直接完成過關
      autoTimerId = setTimeout(() => {
        if (!active || !submitted) return;
        const isLast = currentRoundIdx >= rounds.length - 1;
        if (!isLast) {
          loadRound(currentRoundIdx + 1);
          renderRoundShell();
        } else {
          finishWholeQuiz();
        }
      }, 550);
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

  // 僅在開新輪次時建構一次外框骨架，避免重複重建頂部大字工具列造成閃爍
  function renderRoundShell() {
    const modal = ensureModal();
    if (rounds.length === 0) {
      modal.innerHTML = `<div class="modal-card" style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:380px;width:100%;padding:20px;text-align:center;">
        <p style="font-weight:900;color:#78350F;margin-bottom:14px;">⚠️ ${t('本篇故事暫無可順序填空的已分詞內容', '本篇故事暂无可顺序填空的已分词内容', 'No tokenized words found in this story')}</p>
        <button type="button" id="of-btn-close" class="qz-hdr-btn" style="padding:8px 18px;border-radius:10px;border:none;background:#F59E0B;color:#FFF;font-weight:900;cursor:pointer;">${t('關閉', '关闭', 'Close')}</button>
      </div>`;
      modal.querySelector('#of-btn-close').onclick = () => { stopQuiz(); if (ctxCallbacks.onCancel) ctxCallbacks.onCancel(); };
      return;
    }

    const sentenceHtml = segments.map(seg => {
      if (typeof seg === 'string') return `<span>${seg}</span>`;
      return `<span data-of-slot="${seg.idx}" style="display:inline-flex;align-items:center;justify-content:center;min-width:58px;padding:3px 10px;margin:2px 3px;border-radius:10px;font-weight:900;vertical-align:middle;transition:background .12s,border-color .12s;"></span>`;
    }).join('');

    const listenBtnHtml = `<button type="button" id="of-btn-listen-sent" class="qz-hdr-btn" style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px !important;min-height:auto !important;border-radius:99px;border:1.5px solid #F59E0B;background:#FFFFFF;color:#B45309;font-size:12px !important;font-weight:900;cursor:pointer;white-space:nowrap;flex-shrink:0;">🔊 ${t('朗讀本輪完整句子', '朗读本轮完整句子', 'Listen Sentence')}</button>`;

    const headerBanner = rounds[currentRoundIdx]?.isTitleRound
      ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#DBEAFE,#BFDBFE);color:#1E3A8A;font-size:13px !important;font-weight:900;"><span>🏷️ ${t('故事標題順序挑戰', '故事标题顺序挑战', 'Title Challenge')}</span>${listenBtnHtml}</div>`
      : `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 10px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);color:#78350F;font-size:13px !important;font-weight:900;"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${getStoryTitleOnly() ? '📖 《' + getStoryTitleOnly() + '》' : '📖 ' + t('故事正文句子', '故事正文句子', 'Story Sentence')}</span>${listenBtnHtml}</div>`;

    modal.innerHTML = `
      <div class="modal-card" style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:450px;width:100%;max-height:88vh;overflow-y:auto;padding:16px;box-shadow:0 20px 45px rgba(0,0,0,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px dashed #FDE68A;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="font-size:14px !important;font-weight:900;color:#78350F;white-space:nowrap;">🎯 ${t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill')}</span>
            <span id="of-progress-badge" style="background:#FEF3C7;border:1px solid #F59E0B;color:#B45309;font-size:11px !important;font-weight:900;padding:2px 8px;border-radius:99px;white-space:nowrap;"></span>
            <button type="button" id="of-btn-auto-toggle" class="qz-hdr-btn" title="${t('點擊切換自動或手動提交', '点击切换自动或手动提交', 'Toggle Auto / Manual mode')}" style="padding:2px 8px !important;min-height:auto !important;border-radius:99px;border:1.5px solid ${getCfg().autoAdvance !== false ? '#16A34A' : '#94A3B8'};background:${getCfg().autoAdvance !== false ? '#DCFCE7' : '#F1F5F9'};color:${getCfg().autoAdvance !== false ? '#15803D' : '#475569'};font-size:11px !important;font-weight:900;cursor:pointer;white-space:nowrap;">${getCfg().autoAdvance !== false ? t('⚡自動', '⚡自动', '⚡Auto', '⚡自動') : t('👆手動', '👆手动', '👆Manual', '👆手動')}</button>
          </div>
          <button type="button" id="of-btn-close" class="qz-hdr-btn" style="border:none;background:#F1F5F9;color:#64748B;border-radius:99px;width:28px;height:28px !important;min-height:28px !important;padding:0 !important;font-size:13px !important;font-weight:bold;cursor:pointer;flex-shrink:0;">✕</button>
        </div>

        <div id="of-status-banner" style="border-radius:10px;padding:6px 10px;margin-bottom:8px;font-size:13px;font-weight:800;text-align:center;min-height:20px;"></div>
        ${headerBanner}

        <div style="background:#FFFFFF;border:1.5px solid #E2E8F0;border-radius:14px;padding:12px;margin-bottom:10px;font-size:18px;line-height:1.95;color:#1E293B;font-weight:700;">
          ${sentenceHtml}
        </div>

        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:8px;margin-bottom:12px;">
          ${bankItems.map(item => `
            <button type="button" data-of-bank="${item.id}" style="padding:10px 6px;border-radius:12px;border:2px solid #F59E0B;background:#FFFBEB;color:#78350F;font-size:17px;font-weight:900;cursor:pointer;transition:opacity .1s,background .1s;">
              ${item.word}
            </button>
          `).join('')}
        </div>

        <div id="of-footer-actions" style="display:flex;gap:8px;"></div>
      </div>
    `;

    syncInteractiveStateOnly();
    setTimeout(() => window.QuizBigFontHelper?.attach(modal), 0);

    modal.querySelector('#of-btn-listen-sent').onclick = () => playCurrentRoundSentence();

    modal.querySelector('#of-btn-auto-toggle').onclick = () => {
      clearAutoTimer();
      const nextAuto = !(getCfg().autoAdvance !== false);
      saveCfg({ autoAdvance: nextAuto });
      const btn = modal.querySelector('#of-btn-auto-toggle');
      if (btn) {
        btn.style.borderColor = nextAuto ? '#16A34A' : '#94A3B8';
        btn.style.background = nextAuto ? '#DCFCE7' : '#F1F5F9';
        btn.style.color = nextAuto ? '#15803D' : '#475569';
        btn.textContent = nextAuto ? t('⚡自動', '⚡自动', '⚡Auto') : t('👆手動', '👆手动', '👆Manual');
      }
      if (nextAuto && !submitted && !getNextEmptySlot()) {
        autoTimerId = setTimeout(() => performSubmit(), 180);
      }
    };

    modal.querySelector('#of-btn-close').onclick = () => {
      stopQuiz();
      if (ctxCallbacks.onCancel) ctxCallbacks.onCancel();
    };

    // 點選候選詞：零延遲局部填入下一個空位，支援高速連點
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
        syncInteractiveStateOnly();
        if (!getNextEmptySlot() && getCfg().autoAdvance !== false) {
          clearAutoTimer();
          autoTimerId = setTimeout(() => performSubmit(), 180);
        }
      };
    });

    // 點擊任意已填空格：單獨退回該格並將焦點切回該格，無需連帶清空後面已填好的詞
    modal.querySelectorAll('[data-of-slot]').forEach(el => {
      el.onclick = () => {
        if (submitted) return;
        clearAutoTimer();
        const sIdx = Number(el.dataset.ofSlot);
        const sl = slots[sIdx];
        if (!sl || !sl.filledItem) return;
        sl.filledItem.used = false;
        sl.filledItem = null;
        syncInteractiveStateOnly();
      };
    });
  }

  function startQuiz(ctx = {}) {
    active = true;
    ctxCallbacks = ctx || {};
    buildAllStoryRounds();
    loadRound(0);
    renderRoundShell();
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
        renderRoundShell();
      }
    },
    onStoryOpen: () => { if (active) stopQuiz(); }
  };
})());
