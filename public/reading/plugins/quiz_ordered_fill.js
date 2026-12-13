PluginManager.define('quiz_ordered_fill', (() => {
  'use strict';

  const CFG_KEY = 'reading_quiz_ordered_cfg_v1';
  const MODAL_ID = 'modal-quiz-ordered-fill';
  const TASK_ID = 'ordered_fill';

  // 確保新舊瀏覽器快取狀態下預設開啟本插件
  try {
    const rawState = JSON.parse(localStorage.getItem('reading_plugins_enabled_v1') || '{}');
    if (rawState.quiz_ordered_fill === undefined) {
      rawState.quiz_ordered_fill = true;
      localStorage.setItem('reading_plugins_enabled_v1', JSON.stringify(rawState));
    }
  } catch {}

  const EXTRA_POOL_HK = ['快樂', '勇敢', '太陽', '朋友', '努力', '微笑', '彩虹', '書包', '星星', '夢想', '好奇', '認真', '分享', '溫暖', '冒險', '謝謝', '幫忙', '驚喜', '聰明', '安靜'];
  const EXTRA_POOL_CN = ['快乐', '勇敢', '太阳', '朋友', '努力', '微笑', '彩虹', '书包', '星星', '梦想', '好奇', '认真', '分享', '温暖', '冒险', '谢谢', '帮忙', '惊喜', '聪明', '安静'];
  const EXTRA_POOL_EN = ['happy', 'brave', 'sunny', 'friend', 'smile', 'star', 'dream', 'smart', 'quiet', 'kind', 'magic', 'water', 'forest', 'wonder', 'share'];

  const STOP_WORDS = new Set(['的', '了', '和', '也', '時', '时', '就', '在', '是', '有', '這', '这', '那', '著', '着', '過', '过', '呢', '吧', '嗎', '吗', '啊', '呀', '與', '与', '及', '裡', '里', '能', '會', '会', '都', '很', '太', '去', '來', '来', '說', '说', '看', '到', '把', '被', '給', '给', '對', '对', '從', '从', '向', '為', '为']);

  let active = false;
  let submitted = false;
  let rounds = [];          // 所有分輪關卡，覆蓋整篇故事的全部有效字詞
  let currentRoundIdx = 0;  // 當前進行到第幾輪 (0-based)
  let totalTargetWords = 0; // 全篇需要順序填寫的總字詞數
  let segments = [];
  let slots = [];
  let bankItems = [];
  let ctxCallbacks = {};
  let autoTimerId = null;
  function clearAutoTimer() { if (autoTimerId) { clearTimeout(autoTimerId); autoTimerId = null; } }

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }
  const t = (hk, cn, en) => { const l = getLang(); return l === 'en' ? en : (l === 'cn' ? cn : hk); };

  function getCfg() {
    try { return Object.assign({ bankSize: 6, autoAdvance: true }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch { return { bankSize: 6 }; }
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

  function getStoryFullText() {
    const st = getStoryObj();
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    const isEn = window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en';
    const langKey = isEn ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    const titleStr = getStoryTitleOnly();

    const stripTitle = (txt) => {
      let s = String(txt || '').trim();
      if (titleStr && s.startsWith(titleStr)) {
        s = s.slice(titleStr.length).replace(/^[\s\n。！？!?：:]+/, '').trim();
      }
      return s;
    };

    if (st && typeof st === 'object') {
      const arr = st.paragraphs || st.sentences || st.lines || st.pages || st.segs || st.content;
      if (Array.isArray(arr)) {
        const joined = arr.map(p => {
          if (typeof p === 'string') return p;
          if (!p || typeof p !== 'object') return '';
          if (isEn) return p.en || p.text || '';
          return (sId === 'cn' ? (p.cn || p.zh_cn || p.hk || p.tw || p.text) : (p.hk || p.tw || p.zh_hk || p.cn || p.text)) || '';
        }).filter(Boolean).join(isEn ? ' ' : '');
        if (joined.trim()) return stripTitle(joined);
      }
      if (st.texts && typeof st.texts === 'object') {
        const tVal = st.texts[langKey] || st.texts.hk || st.texts.tw || st.texts.cn || st.texts.en;
        if (tVal) return stripTitle(tVal);
      }
      if (st.text && typeof st.text === 'object') {
        const tVal = st.text[langKey] || st.text.hk || st.text.tw || st.text.cn || st.text.en;
        if (tVal) return stripTitle(tVal);
      }
      if (typeof st.text === 'string' && st.text.trim()) return stripTitle(st.text);
      if (typeof st.content === 'string' && st.content.trim()) return stripTitle(st.content);
    }

    // 從正文 DOM 提取時，排除標題節點並剔除開頭標題文字
    const domEl = document.getElementById('story-text') || document.getElementById('story-content') || document.querySelector('.story-body, .story-paragraphs');
    if (domEl) {
      const clone = domEl.cloneNode(true);
      clone.querySelectorAll('h1, h2, h3, .story-title, #story-title').forEach(el => el.remove());
      const cleaned = stripTitle(clone.textContent || '');
      if (cleaned.length >= 6) return cleaned;
    }
    return '';
  }

  function tokenizeSentence(sentence, isEn) {
    if (isEn) {
      return sentence.split(/(\b[A-Za-z]{3,}\b)/).filter(Boolean);
    }
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter(getLang() === 'cn' ? 'zh-CN' : 'zh-HK', { granularity: 'word' });
      return Array.from(seg.segment(sentence)).map(s => s.segment);
    }
    return sentence.split(/([\u4e00-\u9fa5]{2,3})/).filter(Boolean);
  }

  function collectDistractorPool(excludeSet, isEn) {
    const pool = new Set();
    const fullText = getStoryFullText();
    tokenizeSentence(fullText, isEn).forEach(tok => {
      const w = tok.trim();
      if (!w || excludeSet.has(w) || STOP_WORDS.has(w)) return;
      if (isEn ? /^[A-Za-z]{3,12}$/.test(w) : /^[\u4e00-\u9fa5]{1,4}$/.test(w)) {
        pool.add(w);
      }
    });

    if (Array.isArray(window.allStories)) {
      const sampleStories = window.allStories.slice().sort(() => Math.random() - 0.5).slice(0, 6);
      sampleStories.forEach(st => {
        const arr = st && (st.paragraphs || st.sentences || st.lines);
        const txt = Array.isArray(arr)
          ? arr.map(p => typeof p === 'string' ? p : (p && (isEn ? p.en : (getLang() === 'cn' ? (p.cn || p.hk) : (p.hk || p.cn)))) || '').join(' ')
          : ((st && st.texts && (isEn ? st.texts.en : (getLang() === 'cn' ? st.texts.cn : st.texts.hk))) || '');
        tokenizeSentence(String(txt), isEn).forEach(tok => {
          const w = tok.trim();
          if (!w || excludeSet.has(w) || STOP_WORDS.has(w)) return;
          if (isEn ? /^[A-Za-z]{3,12}$/.test(w) : /^[\u4e00-\u9fa5]{2,3}$/.test(w)) {
            pool.add(w);
          }
        });
      });
    }

    const extra = isEn ? EXTRA_POOL_EN : (getLang() === 'cn' ? EXTRA_POOL_CN : EXTRA_POOL_HK);
    extra.forEach(w => { if (!excludeSet.has(w)) pool.add(w); });

    return Array.from(pool).sort(() => Math.random() - 0.5);
  }

  function speakText(txt) {
    if (!txt) return;
    if (localStorage.getItem('reading_quiz_bank_speak_v1') === 'false') return;
    try {
      if (typeof window.speakQuizWord === 'function') { window.speakQuizWord(txt); return; }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(txt);
        const l = getLang();
        u.lang = l === 'en' ? 'en-US' : (l === 'cn' ? 'zh-CN' : 'zh-HK');
        u.rate = 0.9;
        window.speechSynthesis.speak(u);
      }
    } catch {}
  }

  // 掃描整篇故事，按順序切分出所有有效字詞並分成連續多輪關卡（確保覆蓋整篇故事的所有字詞）
  function buildAllStoryRounds() {
    const titleText = getStoryTitleOnly();
    const fullText = getStoryFullText();
    const isEn = getLang() === 'en';

    rounds = [];
    totalTargetWords = 0;

    // 輔助函式：從一段文字中按順序切分出有效字詞並生成連續輪次
    const appendRoundsFromText = (textStr, isTitle) => {
      const sents = String(textStr || '')
        .split(isEn ? /(?<=[.!?])\s+/ : /(?<=[。！？!?\n])/)
        .map(s => s.trim())
        .filter(Boolean);

      const fullTokens = [];
      const validWordPositions = [];

      sents.forEach((sent, sIdx) => {
        if (sIdx > 0 && isEn) fullTokens.push(' ');
        const toks = tokenizeSentence(sent, isEn);
        toks.forEach(tk => {
          const pos = fullTokens.length;
          fullTokens.push(tk);
          const w = tk.trim();
          if (!w || STOP_WORDS.has(w)) return;
          const isValid = isEn ? /^[A-Za-z]{3,14}$/.test(w) : /^[\u4e00-\u9fa5]{1,4}$/.test(w);
          if (isValid) {
            validWordPositions.push({ pos, word: w });
          }
        });
      });

      totalTargetWords += validWordPositions.length;
      const PER_ROUND = 3;

      for (let i = 0; i < validWordPositions.length; i += PER_ROUND) {
        const chunk = validWordPositions.slice(i, i + PER_ROUND);
        const firstPos = chunk[0].pos;
        const lastPos = chunk[chunk.length - 1].pos;

        let startTok = firstPos;
        while (startTok > 0 && !/[。！？!?\n.]/.test(fullTokens[startTok - 1])) {
          startTok--;
        }
        let endTok = lastPos;
        while (endTok < fullTokens.length - 1 && !/[。！？!?\n.]/.test(fullTokens[endTok])) {
          endTok++;
        }

        rounds.push({
          isTitleRound: !!isTitle,
          tokens: fullTokens.slice(startTok, endTok + 1),
          targetPositions: chunk.map(item => item.pos - startTok)
        });
      }
    };

    // 第一部分：先獨立加入「故事標題」作為專屬題目輪次（不與正文混在一起）
    if (titleText) {
      appendRoundsFromText(titleText, true);
    }

    // 第二部分：接續加入「故事正文」的全部段落字詞
    if (fullText) {
      appendRoundsFromText(fullText, false);
    }

    if (rounds.length === 0) {
      const fallbackWords = (isEn ? EXTRA_POOL_EN : (getLang() === 'cn' ? EXTRA_POOL_CN : EXTRA_POOL_HK))
        .slice().sort(() => Math.random() - 0.5).slice(0, 3);
      totalTargetWords = 3;
      rounds.push({
        isTitleRound: false,
        tokens: [fallbackWords[0], ' ， ', fallbackWords[1], ' ， ', fallbackWords[2], ' 。'],
        targetPositions: [0, 2, 4]
      });
    }
  }

  // 載入指定輪次的題目並隨機產生該輪的 5～6 個故事內外候選詞庫
  function loadRound(rIdx) {
    currentRoundIdx = Math.max(0, Math.min(rIdx, rounds.length - 1));
    submitted = false;
    segments = [];
    slots = [];
    bankItems = [];

    const rData = rounds[currentRoundIdx];
    const isEn = getLang() === 'en';
    const targetSet = new Set();
    const blankPosSet = new Set(rData.targetPositions);
    let slotCounter = 0;

    rData.tokens.forEach((tok, idx) => {
      if (blankPosSet.has(idx)) {
        const targetWord = tok.trim();
        targetSet.add(targetWord);
        const slotObj = { idx: slotCounter, targetWord, filledItem: null };
        slots.push(slotObj);
        segments.push(slotObj);
        slotCounter++;
      } else {
        segments.push(tok);
      }
    });

    const bankSize = Math.max(5, Math.min(7, Number(getCfg().bankSize) || 6));
    const distractorNeed = Math.max(2, bankSize - slots.length);
    const distractors = collectDistractorPool(targetSet, isEn).slice(0, distractorNeed);

    const allWords = [...slots.map(s => s.targetWord), ...distractors].sort(() => Math.random() - 0.5);
    bankItems = allWords.map((w, i) => ({
      id: 'ofb_' + currentRoundIdx + '_' + i + '_' + Math.random().toString(36).slice(2, 6),
      word: w,
      used: false
    }));
  }

  function getNextEmptySlot() {
    return slots.find(s => !s.filledItem) || null;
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

  function renderUI() {
    const modal = ensureModal();
    const nextSlot = getNextEmptySlot();
    const allFilled = !nextSlot;
    const allCorrect = submitted && slots.every(s => s.filledItem && s.filledItem.word === s.targetWord);
    const isLastRound = currentRoundIdx >= rounds.length - 1;

    // 計算全篇已完成進度（含本輪已對題數）
    let prevCompletedWords = 0;
    for (let i = 0; i < currentRoundIdx; i++) prevCompletedWords += rounds[i].targetPositions.length;
    const doneWordsNow = prevCompletedWords + (allCorrect ? slots.length : 0);

    const sentenceHtml = segments.map(seg => {
      if (typeof seg === 'string') {
        return `<span>${seg}</span>`;
      }
      const isCurrent = !submitted && nextSlot && nextSlot.idx === seg.idx;
      const isFilled = !!seg.filledItem;
      const isRight = submitted && isFilled && seg.filledItem.word === seg.targetWord;
      const isWrong = submitted && (!isFilled || seg.filledItem.word !== seg.targetWord);

      let style = 'display:inline-flex;align-items:center;justify-content:center;min-width:60px;padding:3px 10px;margin:2px 4px;border-radius:10px;font-weight:900;vertical-align:middle;transition:all .15s;';
      if (isRight) {
        style += 'background:#DCFCE7;border:2px solid #16A34A;color:#15803D;';
      } else if (isWrong) {
        style += 'background:#FEE2E2;border:2px solid #DC2626;color:#B91C1C;';
      } else if (isCurrent) {
        style += 'background:#FEF3C7;border:2.5px dashed #D97706;color:#B45309;box-shadow:0 0 0 3px rgba(245,158,11,0.22);';
      } else if (isFilled) {
        style += 'background:#EFF6FF;border:2px solid #3B82F6;color:#1D4ED8;cursor:pointer;';
      } else {
        style += 'background:#F1F5F9;border:2px dashed #CBD5E1;color:#94A3B8;';
      }

      const globalNum = prevCompletedWords + seg.idx + 1;
      const label = isFilled
        ? `${seg.filledItem.word}${isRight ? ' ✓' : (isWrong ? ' ✗' : '')}`
        : `(${globalNum})`;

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

    modal.innerHTML = `
      <div class="modal-card" style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:450px;width:100%;max-height:88vh;overflow-y:auto;padding:16px;box-shadow:0 20px 45px rgba(0,0,0,0.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed #FDE68A;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="font-size:14px !important;font-weight:900;color:#78350F;white-space:nowrap;">🎯 ${t('順序詞彙闖關', '顺序词汇闯关', 'Ordered Word Fill')}</span>
            <span style="background:#FEF3C7;border:1px solid #F59E0B;color:#B45309;font-size:11px !important;font-weight:900;padding:2px 8px;border-radius:99px;white-space:nowrap;">${t(`第 ${currentRoundIdx + 1}/${rounds.length} 輪 · ${doneWordsNow}/${totalTargetWords}詞`, `第 ${currentRoundIdx + 1}/${rounds.length} 轮 · ${doneWordsNow}/${totalTargetWords}词`, `R${currentRoundIdx + 1}/${rounds.length} · ${doneWordsNow}/${totalTargetWords}W`)}</span>
            <button type="button" id="of-btn-auto-toggle" class="qz-hdr-btn" title="${t('點擊切換自動或手動提交', '点击切换自动或手动提交', 'Toggle Auto / Manual mode')}" style="padding:2px 8px !important;min-height:auto !important;border-radius:99px;border:1.5px solid ${getCfg().autoAdvance !== false ? '#16A34A' : '#94A3B8'};background:${getCfg().autoAdvance !== false ? '#DCFCE7' : '#F1F5F9'};color:${getCfg().autoAdvance !== false ? '#15803D' : '#475569'};font-size:11px !important;font-weight:900;cursor:pointer;white-space:nowrap;">${getCfg().autoAdvance !== false ? t('⚡自動', '⚡自动', '⚡Auto') : t('👆手動', '👆手动', '👆Manual')}</button>
          </div>
          <button type="button" id="of-btn-close" class="qz-hdr-btn" style="border:none;background:#F1F5F9;color:#64748B;border-radius:99px;width:28px;height:28px !important;min-height:28px !important;padding:0 !important;font-size:13px !important;font-weight:bold;cursor:pointer;flex-shrink:0;">✕</button>
        </div>

        ${statusBanner}

        ${rounds[currentRoundIdx]?.isTitleRound
          ? `<div style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 12px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#DBEAFE,#BFDBFE);color:#1E3A8A;font-size:13px !important;font-weight:900;">🏷️ ${t('故事標題順序挑戰（先考標題字詞）', '故事标题顺序挑战（先考标题字词）', 'Story Title Challenge')}</div>`
          : (getStoryTitleOnly() ? `<div style="display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 12px;margin-bottom:8px;border-radius:10px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);color:#78350F;font-size:14px !important;font-weight:900;">📖 《${getStoryTitleOnly()}》</div>` : '')}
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
            <button type="button" id="of-btn-retry" class="qz-hdr-btn" style="flex:1;padding:11px !important;min-height:auto !important;border-radius:12px;border:none;background:#DC2626;color:#FFF;font-size:15px !important;font-weight:900;cursor:pointer;">🔄 ${t('重新測試（隨機換干擾詞）', '重新测试（随机换干扰词）', 'Retry Round')}</button>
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
        speakText(bItem.word);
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

    // 未全對失敗 -> 重新隨機抽取並打亂本輪候選字詞重測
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
      order: 15,
      icon: '🎯',
      labels: { hk: '順序詞彙闖關', cn: '顺序词汇闯关', en: 'Ordered Word Fill' },
      isAvailable: () => !!getStoryObj(),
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
    onLangChange: () => { if (active) renderUI(); },
    onStoryOpen: () => { if (active) stopQuiz(); }
  };
})());
