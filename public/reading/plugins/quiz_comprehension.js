PluginManager.define('quiz_comprehension', (() => {
  'use strict';

  const TASK_ID = 'comprehension';

  const FONT_SCALE_KEY = 'reading_qcomp_font_scale_v1';
  function getCompFontScale() {
    const v = parseFloat(localStorage.getItem(FONT_SCALE_KEY) || '1.35');
    return (v >= 0.9 && v <= 1.8) ? v : 1.35;
  }
  function setCompFontScale(v) {
    const clamped = Math.max(0.9, Math.min(1.8, Math.round(v * 100) / 100));
    try { localStorage.setItem(FONT_SCALE_KEY, String(clamped)); } catch {}
    applyCompBigFontStyle();
    const badge = document.getElementById('qz-comp-font-pct');
    if (badge) badge.textContent = Math.round(clamped * 100) + '%';
  }
  function applyCompBigFontStyle() {
    const scale = getCompFontScale();
    const qSize = Math.round(20 * scale);     // 預設 1.35 -> 27px 超清晰題幹（「想一想，在故事裡...」）
    const optSize = Math.round(15 * scale);   // 預設 1.35 -> 20px 選項卡片
    const metaSize = Math.round(11 * scale);  // 預設 1.35 -> 15px 輔助提示
    let st = document.getElementById('qz-comp-bigfont-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'qz-comp-bigfont-style';
      document.head.appendChild(st);
    }
    st.textContent = `
      #quiz-subtask-body[data-qz-comp-active="1"] {
        font-size: ${optSize}px !important;
        line-height: 1.65 !important;
      }
      /* 強制放大所有題幹文字（含「想一想，在故事裡...」及內部所有子標籤） */
      #quiz-subtask-body[data-qz-comp-active="1"] .qz-comp-prompt,
      #quiz-subtask-body[data-qz-comp-active="1"] .qz-comp-prompt *,
      #quiz-subtask-body[data-qz-comp-active="1"] > div:not(#qz-comp-font-bar) > div:not([id]):not(:has(button)),
      #quiz-subtask-body[data-qz-comp-active="1"] > div:not(#qz-comp-font-bar) > div:not([id]):not(:has(button)) * {
        font-size: ${qSize}px !important;
        line-height: 1.65 !important;
        font-weight: 900 !important;
      }
      /* 題號與次要提示保持清爽副標大小 */
      #quiz-subtask-body[data-qz-comp-active="1"] [style*="color:#64748B"],
      #quiz-subtask-body[data-qz-comp-active="1"] [style*="color: #64748B"] {
        font-size: ${metaSize}px !important;
        font-weight: 700 !important;
      }
      /* 放大所有選項按鈕與排序卡片 */
      #quiz-subtask-body[data-qz-comp-active="1"] button:not(#qz-comp-font-dec):not(#qz-comp-font-inc),
      #quiz-subtask-body[data-qz-comp-active="1"] button:not(#qz-comp-font-dec):not(#qz-comp-font-inc) * {
        font-size: ${optSize}px !important;
        line-height: 1.55 !important;
      }
      #quiz-subtask-body[data-qz-comp-active="1"] button:not(#qz-comp-font-dec):not(#qz-comp-font-inc) {
        padding: 13px 16px !important;
        min-height: 50px !important;
      }
    `;
  }
  function ensureCompFontToolbar(host) {
    if (!host) return;
    host.setAttribute('data-qz-comp-active', '1');
    applyCompBigFontStyle();
    if (document.getElementById('qz-comp-font-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'qz-comp-font-bar';
    bar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px 10px;margin-bottom:10px;border-radius:10px;background:#F1F5F9;border:1px solid #CBD5E1;';
    bar.innerHTML =
      '<span style="font-size:13px;font-weight:800;color:#334155;">🔤 題目字體大小：<strong id="qz-comp-font-pct" style="color:#2563EB;">' + Math.round(getCompFontScale() * 100) + '%</strong></span>' +
      '<div style="display:inline-flex;align-items:center;gap:6px;">' +
        '<button type="button" id="qz-comp-font-dec" style="border:1.5px solid #94A3B8;background:#FFF;color:#1E293B;border-radius:8px;padding:4px 12px;font-size:14px;font-weight:900;cursor:pointer;">A−</button>' +
        '<button type="button" id="qz-comp-font-inc" style="border:1.5px solid #2563EB;background:#EFF6FF;color:#1D4ED8;border-radius:8px;padding:4px 12px;font-size:15px;font-weight:900;cursor:pointer;">A+</button>' +
      '</div>';
    host.prepend(bar);
  }


  if (!window.__qzCompFontDelegated) {
    window.__qzCompFontDelegated = true;
    document.addEventListener('click', (e) => {
      const target = e.target && e.target.closest ? e.target.closest('#qz-comp-font-dec, #qz-comp-font-inc') : null;
      if (!target) return;
      if (target.id === 'qz-comp-font-dec') setCompFontScale(getCompFontScale() - 0.1);
      else if (target.id === 'qz-comp-font-inc') setCompFontScale(getCompFontScale() + 0.1);
    });
  }


  
  function applyCompBigFontStyle() {
    const scale = getCompFontScale();
    let st = document.getElementById('qz-comp-bigfont-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'qz-comp-bigfont-style';
      document.head.appendChild(st);
    }
    st.textContent = `
      #quiz-subtask-body .qz-comp-root {
        font-size: ${Math.round(16 * scale)}px !important;
        line-height: 1.6 !important;
      }
      #quiz-subtask-body .qz-comp-root div,
      #quiz-subtask-body .qz-comp-root span,
      #quiz-subtask-body .qz-comp-root p {
        line-height: 1.55;
      }
      #quiz-subtask-body .qz-comp-prompt {
        font-size: ${Math.round(17 * scale)}px !important;
        font-weight: 900 !important;
        line-height: 1.6 !important;
        padding: 12px 14px !important;
      }
      #quiz-subtask-body .qz-comp-opt,
      #quiz-subtask-body button[data-opt-idx],
      #quiz-subtask-body button[data-seq-idx],
      #quiz-subtask-body button[data-slot-idx] {
        font-size: ${Math.round(15 * scale)}px !important;
        line-height: 1.5 !important;
        padding: 12px 14px !important;
        min-height: 46px !important;
      }
      #quiz-subtask-body #qz-comp-next {
        font-size: ${Math.round(14 * scale)}px !important;
        padding: 8px 16px !important;
      }
    `;
  }

  let active = false;
  let questions = [];
  let qIdx = 0;
  let rightCount = 0;
  let answeredCur = false;
  let seqPicked = [];

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    if (vId === 'ja') return 'ja';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  const t = (hk, cn, en) => {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function speakPrompt(text) {
    const clean = String(text || '').replace(/|/g, ' ').trim();
    if (!clean || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
      u.lang = vId === 'en' ? 'en-US' : (vId === 'cn' ? 'zh-CN' : (vId === 'tw' ? 'zh-TW' : 'zh-HK'));
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    } catch {}
  }

  // 從當前記憶體中的 currentStory 提取乾淨句子（不修改任何故事 JSON）
  function extractStorySentences(st) {
    const lang = getLang();
    const isEn = lang === 'en';
    const lines = [];

    const box = document.getElementById('story-content');
    if (box) {
      const paraEls = box.querySelectorAll('p, .story-para, .story-line');
      if (paraEls.length > 0) {
        paraEls.forEach(p => {
          const txt = String(p.innerText || p.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt.length >= (isEn ? 6 : 3)) lines.push(txt);
        });
      } else {
        const rawText = String(box.innerText || box.textContent || '');
        rawText.split(/\r?\n/).forEach(l => {
          const txt = l.replace(/\s+/g, ' ').trim();
          if (txt.length >= (isEn ? 6 : 3)) lines.push(txt);
        });
      }
    }

    if (lines.length === 0 && st) {
      const tr = (st.tracks && (st.tracks[lang] || st.tracks.hk || st.tracks.tw || st.tracks.cn || st.tracks.en)) || st;
      const tokens = Array.isArray(tr?.tokens) ? tr.tokens : (Array.isArray(st.tokens) ? st.tokens : []);
      let buf = [];
      const flush = () => {
        const s = buf.join(isEn ? ' ' : '').replace(/\s+([,.!?;:，。！？；：])/g, '$1').trim();
        if (s.length >= (isEn ? 6 : 3)) lines.push(s);
        buf = [];
      };
      for (const tk of tokens) {
        if (!tk) continue;
        if (tk === 0 || tk.isBreak || (Array.isArray(tk) && tk[0] === 0)) {
          flush();
          continue;
        }
        const txt = typeof tk === 'string' ? tk : (Array.isArray(tk) ? String(tk[0] || '') : String(tk.text || ''));
        if (txt) buf.push(txt);
      }
      flush();
    }

    const titleNorm = String((st?.titles && (st.titles[lang] || st.titles.hk || st.titles.tw || st.titles.cn || st.titles.en)) || st?.title || '')
      .replace(/[\s，。！？,.!?]/g, '');

    const refined = [];
    for (let i = 0; i < lines.length; i++) {
      const normLine = lines[i].replace(/[\s，。！？,.!?]/g, '');
      if (i === 0 && titleNorm && normLine === titleNorm) continue;
      const subSents = lines[i].split(/(?<=[。！？.!?])\s*/).map(x => x.trim()).filter(Boolean);
      for (const s of subSents) {
        if (s.replace(/[\s，。！？,.!?]/g, '') !== titleNorm && s.length >= (isEn ? 6 : 3)) {
          refined.push(s);
        }
      }
    }

    return refined.length > 0 ? refined : lines;
  }

  // 反義與順序顛倒詞表：生成「情節說反了」的干擾句，考驗是否真正理解邏輯
  const ANTONYM_PAIRS_ZH = [
    ['先下後上', '先上後下'], ['先下后上', '先上后下'],
    ['輕輕', '用力'], ['轻轻', '用力'],
    ['微笑', '生氣'], ['生气', '开心'],
    ['謝謝', '不理睬'], ['谢谢', '不理睬'],
    ['對不起', '沒關係'], ['对不起', '没关系'],
    ['排隊', '插隊'], ['排队', '插队'],
    ['珍惜', '浪費'], ['珍惜', '浪费'],
    ['細嚼慢嚥', '狼吞虎嚥'], ['细嚼慢咽', '狼吞虎咽'],
    ['洗手', '不洗手'], ['分享', '獨佔'], ['分享', '独占'],
    ['幫忙', '拒絕'], ['帮忙', '拒绝'], ['小心', '隨便'], ['小心', '随便'],
    ['之前', '之後'], ['以后', '之前'], ['以後', '之前']
  ];

  const ANTONYM_PAIRS_EN = [
    ['before', 'after'], ['gently', 'loudly'], ['quietly', 'noisily'],
    ['smile', 'frown'], ['thank you', 'nothing'], ['sorry', 'angry'],
    ['wait in line', 'push ahead'], ['share', 'keep everything'],
    ['wash', 'forget to wash'], ['first', 'last']
  ];

  function mutateSentenceLogic(sentence, isEn) {
    const pairs = isEn ? ANTONYM_PAIRS_EN : ANTONYM_PAIRS_ZH;
    for (const [a, b] of pairs) {
      if (isEn) {
        const rx = new RegExp('\b' + a + '\b', 'i');
        if (rx.test(sentence)) return sentence.replace(rx, b);
      } else {
        if (sentence.includes(a)) return sentence.replace(a, b);
        if (sentence.includes(b)) return sentence.replace(b, a);
      }
    }
    return '';
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function buildQuestionsFromStory(st) {
    const isEn = getLang() === 'en';
    const sents = extractStorySentences(st);
    const qs = [];

    // 題型 1：🕵️ 故事破綻小偵探（找出哪一句把故事道理/因果說反了）
    for (let i = 0; i < sents.length; i++) {
      const mutated = mutateSentenceLogic(sents[i], isEn);
      if (mutated && mutated !== sents[i]) {
        const distractors = sents.filter((_, idx) => idx !== i).slice(0, 2);
        if (distractors.length >= 1) {
          const opts = shuffle([
            { text: mutated, isTarget: true },
            ...distractors.map(d => ({ text: d, isTarget: false }))
          ]);
          qs.push({
            type: 'detective',
            badge: t('🕵️ 劇情小偵探', '🕵️ 剧情小侦探', '🕵️ Story Detective'),
            prompt: t('下面哪一句話把故事裡的做法「說反了」？', '下面哪一句话把故事里的做法「说反了」？', 'Which sentence got the story action BACKWARDS?'),
            options: opts,
            explain: t(`正確做法是：「${sents[i]}」`, `正确做法是：「${sents[i]}」`, `The right way in the story is: "${sents[i]}"`)
          });
          break;
        }
      }
    }

    // 題型 2：🧩 因果與情境推理（拆解條件/因果句後半部，考驗行為結果理解）
    for (let i = 0; i < sents.length; i++) {
      const s = sents[i];
      const splitMatch = isEn
        ? s.match(/^(.{8,}?,)s*(.{6,})$/)
        : s.match(/^(.{4,}?[，,])s*(.{4,})$/);
      if (splitMatch) {
        const stem = splitMatch[1];
        const rightEnd = splitMatch[2];
        const wrongEnds = sents
          .filter((_, idx) => idx !== i)
          .map(other => {
            const m = isEn ? other.match(/^.+?,s*(.{6,})$/) : other.match(/^.+?[，,]s*(.{4,})$/);
            return m ? m[1] : other;
          })
          .filter(x => x && x !== rightEnd)
          .slice(0, 2);

        if (wrongEnds.length >= 1) {
          qs.push({
            type: 'cause',
            badge: t('🧩 因果小推理', '🧩 因果小推理', '🧩 Cause & Effect'),
            prompt: t(`想一想，在故事裡「${stem}」接下來應該怎麼做？`, `想一想，在故事里「${stem}」接下来应该怎么做？`, `In the story, "${stem}" what happens next?`),
            options: shuffle([
              { text: rightEnd, isTarget: true },
              ...wrongEnds.map(w => ({ text: w, isTarget: false }))
            ]),
            explain: t(`完整句子：「${s}」`, `完整句子：「${s}」`, `Full sentence: "${s}"`)
          });
          break;
        }
      }
    }

    // 題型 3：🎬 劇情時間軸導演（將 3 個核心情節按先後順序排列）
    if (sents.length >= 3) {
      const pickedSeq = sents.slice(0, Math.min(4, sents.length));
      qs.push({
        type: 'sequence',
        badge: t('🎬 劇情排順序', '🎬 剧情排顺序', '🎬 Story Order'),
        prompt: t('請按故事發生的「先後順序」，依序點擊下面句子：', '请按故事发生的「先后顺序」，依序点击下面句子：', 'Tap the sentences in the EXACT order they happened:'),
        correctOrder: pickedSeq,
        shuffledItems: shuffle(pickedSeq.map((text, idx) => ({ id: idx, text }))),
        explain: t('你已經完全理清了故事發展的先後順序！', '你已经完全理清了故事发展的先后顺序！', 'You mastered the exact timeline of the story!')
      });
    }

    // 保底題型：若題數不足，從故事正文句生成「情節真假小裁判」與「關鍵做法回顧」，確保每篇故事都有題可答
    if (qs.length < 3 && sents.length > 0) {
      const storyTitle = String((st?.titles && (st.titles[getLang()] || st.titles.hk || st.titles.en)) || st?.title || '');
      const targetSent = sents[sents.length - 1];
      const fakeOpts = isEn
        ? [
            'Do the exact opposite of what the story teaches.',
            'Ignore everyone and run away without saying anything.'
          ]
        : [
            t('完全不管別人，想怎麼做就怎麼做。', '完全不管别人，想怎么做就怎么做。', ''),
            t('不用理會禮貌和規則，直接離開就好。', '不用理会礼貌和规则，直接离开就好。', '')
          ];
      qs.push({
        type: 'comprehension_check',
        badge: t('💡 故事主旨理解', '💡 故事主旨理解', '💡 Main Idea'),
        prompt: t(
          `讀完《${storyTitle}》後，下面哪一項最符合故事想告訴我們的道理？`,
          `读完《${storyTitle}》后，下面哪一项最符合故事想告诉我们的道理？`,
          `After reading "${storyTitle}", which one matches what the story teaches?`
        ),
        options: shuffle([
          { text: targetSent, isTarget: true },
          ...fakeOpts.map(f => ({ text: f, isTarget: false }))
        ]),
        explain: t(`故事裡說：「${targetSent}」`, `故事里说：「${targetSent}」`, `The story says: "${targetSent}"`)
      });
    }

    if (qs.length < 3 && sents.length >= 2) {
      const firstSent = sents[0];
      const otherSents = sents.slice(1, 3);
      qs.push({
        type: 'beginning_check',
        badge: t('📖 故事開頭回顧', '📖 故事开头回顾', '📖 Story Beginning'),
        prompt: t('回憶一下，這個故事「最一開始」發生了什麼事？', '回忆一下，这个故事「最一开始」发生了什么事？', 'What happened FIRST at the beginning of the story?'),
        options: shuffle([
          { text: firstSent, isTarget: true },
          ...otherSents.map(o => ({ text: o, isTarget: false }))
        ]),
        explain: t(`故事開頭：「${firstSent}」`, `故事开头：「${firstSent}」`, `Beginning: "${firstSent}"`)
      });
    }

    return qs;
  }

  function renderView() {
    const host = document.getElementById('quiz-subtask-body');
    if (!host) return;
    setTimeout(() => { if (window.QuizBigFontHelper) window.QuizBigFontHelper.attach(document.getElementById('modal-quiz-exam') || document.getElementById('quiz-subtask-body')); else ensureCompFontToolbar(document.getElementById('quiz-subtask-body')); }, 0);

    if (!Array.isArray(questions) || questions.length === 0) {
      host.innerHTML = '<div style="text-align:center;padding:16px;color:#64748B;font-size:16px;">📖 ' + t('請先打開一篇故事後再開始故事理解測驗喔！', '请先打开一篇故事后再开始故事理解测验喔！', 'Please open a story first to start Story Sense quiz!') + '</div>';
      return;
    }
    if (qIdx >= questions.length) {
      const total = questions.length;
      const score = total > 0 ? Math.round((rightCount / total) * 100) : 100;
      host.innerHTML = '<div class="qz-comp-root" style="text-align:center;padding:10px 6px;">' +
      '<div style="display:flex;justify-content:flex-end;align-items:center;gap:6px;margin-bottom:6px;">' +
        '<span style="font-size:14px;color:#64748B;font-weight:700;">字體：</span>' +
        '<button type="button" id="qz-comp-font-dec" style="border:1px solid #CBD5E1;background:#FFF;color:#334155;border-radius:7px;padding:2px 8px;font-size:12px;font-weight:900;cursor:pointer;">A−</button>' +
        '<button type="button" id="qz-comp-font-inc" style="border:1px solid #CBD5E1;background:#FFF;color:#334155;border-radius:7px;padding:2px 8px;font-size:16px;font-weight:900;cursor:pointer;">A+</button>' +
      '</div>' +
          '<div style="font-size:36px;margin-bottom:6px;">🧠🏆</div>' +
          '<div style="font-size:16px;font-weight:900;color:#15803D;margin-bottom:4px;">' + t('太棒了！你真正讀懂了這個故事！', '太棒了！你真正读懂了这个故事！', 'Awesome! You truly understood the story!') + '</div>' +
          '<div style="font-size:16px;color:#475569;margin-bottom:12px;">' + t(`理解推理得分：${score} 分（答對 ${rightCount}/${total} 題）`, `理解推理得分：${score} 分（答对 ${rightCount}/${total} 题）`, `Comprehension Score: ${score}% (${rightCount}/${total})`) + '</div>' +
          '<button type="button" id="qz-comp-retry" style="padding:7px 16px;border-radius:10px;border:none;background:#F59E0B;color:#FFF;font-weight:800;cursor:pointer;">🔄 ' + t('再挑戰一次', '再挑战一次', 'Try Again') + '</button>' +
        '</div>';
      host.querySelector('#qz-comp-retry').onclick = () => startQuiz();
      const passed = score >= 60 || rightCount >= total;
      if (passed && window.QuizTaskRegistry && typeof window.QuizTaskRegistry.markDone === 'function') {
        window.QuizTaskRegistry.markDone(TASK_ID);
      }
      window.dispatchEvent(new CustomEvent('reading:quiz-completed', { detail: { score, rightCount, total, mode: TASK_ID, passed } }));
      return;
    }

    const q = questions[qIdx];
    answeredCur = false;
    seqPicked = [];

    if (q.type === 'sequence') {
      host.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
          '<span style="padding:3px 9px;border-radius:99px;background:#DBEAFE;color:#1D4ED8;font-size:11px;font-weight:800;">' + q.badge + '</span>' +
          '<span style="font-size:12px;font-weight:800;color:#64748B;">' + (qIdx + 1) + ' / ' + questions.length + '</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
          '<div style="font-size:14px;font-weight:800;color:#1E293B;"><span class="qz-comp-prompt">' + q.prompt + '</span></div>' +
          '<button type="button" id="qz-comp-speak" style="flex-shrink:0;padding:4px 9px;border-radius:8px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">🔊</button>' +
        '</div>' +
        '<div id="qz-seq-slots" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px;"></div>' +
        '<div id="qz-seq-pool" style="display:flex;flex-direction:column;gap:6px;"></div>' +
        '<div id="qz-comp-feedback" style="margin-top:8px;"></div>';

      host.querySelector('#qz-comp-speak').onclick = () => speakPrompt(q.prompt);

      const renderSeqState = () => {
        const slotsEl = host.querySelector('#qz-seq-slots');
        const poolEl = host.querySelector('#qz-seq-pool');
        slotsEl.innerHTML = q.correctOrder.map((_, idx) => {
          const picked = seqPicked[idx];
          return '<div style="padding:7px 10px;border-radius:9px;border:1.5px dashed ' + (picked ? '#3B82F6' : '#CBD5E1') + ';background:' + (picked ? '#EFF6FF' : '#F8FAFC') + ';font-size:16px;font-weight:700;color:#1E3A8A;display:flex;align-items:center;gap:6px;">' +
            '<span style="width:20px;height:20px;border-radius:99px;background:#3B82F6;color:#FFF;font-size:11px;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + (idx + 1) + '</span>' +
            '<span>' + (picked ? picked.text : t('點擊下方句子填入第 ' + (idx + 1) + ' 步...', '点击下方句子填入第 ' + (idx + 1) + ' 步...', 'Tap a sentence for step ' + (idx + 1) + '...')) + '</span>' +
          '</div>';
        }).join('');

        poolEl.innerHTML = q.shuffledItems.map(item => {
          const used = seqPicked.some(p => p.id === item.id);
          if (used) return '';
          return '<div style="display:flex;gap:6px;align-items:center;">' +
            '<button type="button" data-seq-id="' + item.id + '" style="flex:1;text-align:left;padding:8px 11px;border-radius:10px;border:1.5px solid #FDE68A;background:#FFF;color:#1E293B;font-size:16px;font-weight:700;cursor:pointer;">' + item.text + '</button>' +
            '<button type="button" data-seq-say="' + item.id + '" style="padding:7px 9px;border-radius:9px;border:1px solid #E2E8F0;background:#F8FAFC;cursor:pointer;font-size:12px;">🔊</button>' +
          '</div>';
        }).join('');

        poolEl.querySelectorAll('[data-seq-say]').forEach(b => {
          b.onclick = () => {
            const it = q.shuffledItems.find(x => String(x.id) === b.dataset.seqSay);
            if (it) speakPrompt(it.text);
          };
        });

        poolEl.querySelectorAll('[data-seq-id]').forEach(b => {
          b.onclick = () => {
            if (answeredCur) return;
            const it = q.shuffledItems.find(x => String(x.id) === b.dataset.seqId);
            if (!it) return;
            seqPicked.push(it);
            renderSeqState();
            if (seqPicked.length === q.correctOrder.length) {
              const allOk = seqPicked.every((p, idx) => p.text === q.correctOrder[idx]);
              answeredCur = true;
              const fb = host.querySelector('#qz-comp-feedback');
              if (allOk) {
                rightCount++;
                fb.innerHTML = '<div style="padding:8px 10px;border-radius:10px;background:#DCFCE7;color:#15803D;font-size:16px;font-weight:800;display:flex;justify-content:space-between;align-items:center;"><span>✅ ' + q.explain + '</span><button type="button" id="qz-comp-next" style="padding:5px 12px;border-radius:8px;border:none;background:#16A34A;color:#FFF;font-weight:800;cursor:pointer;">' + t('下一題 →', '下一题 →', 'Next →') + '</button></div>';
              } else {
                fb.innerHTML = '<div style="padding:8px 10px;border-radius:10px;background:#FEF2F2;color:#B91C1C;font-size:16px;font-weight:800;display:flex;justify-content:space-between;align-items:center;"><span>💡 ' + t('順序還差一點點，再試排一次吧！', '顺序还差一点点，再试排一次吧！', 'Not quite the right order, try again!') + '</span><button type="button" id="qz-seq-reset" style="padding:5px 12px;border-radius:8px;border:none;background:#DC2626;color:#FFF;font-weight:800;cursor:pointer;">' + t('重排', '重排', 'Reset') + '</button></div>';
                fb.querySelector('#qz-seq-reset').onclick = () => { answeredCur = false; seqPicked = []; fb.innerHTML = ''; renderSeqState(); };
              }
              const nextBtn = fb.querySelector('#qz-comp-next');
              if (nextBtn) nextBtn.onclick = () => { qIdx++; renderView(); };
            }
          };
        });
      };

      renderSeqState();
      return;
    }

    // 選擇題視圖（劇情小偵探 / 因果小推理）
    host.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
        '<span style="padding:3px 9px;border-radius:99px;background:#FEF3C7;color:#B45309;font-size:11px;font-weight:800;">' + q.badge + '</span>' +
        '<span style="font-size:12px;font-weight:800;color:#64748B;">' + (qIdx + 1) + ' / ' + questions.length + '</span>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
        '<div style="font-size:14px;font-weight:800;color:#1E293B;"><span class="qz-comp-prompt">' + q.prompt + '</span></div>' +
        '<button type="button" id="qz-comp-speak" style="flex-shrink:0;padding:4px 9px;border-radius:8px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">🔊</button>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:7px;">' +
        q.options.map((opt, idx) =>
          '<div style="display:flex;gap:6px;align-items:center;">' +
            '<button type="button" data-opt-idx="' + idx + '" style="flex:1;text-align:left;padding:9px 12px;border-radius:10px;border:1.5px solid #E2E8F0;background:#FFF;color:#1E293B;font-size:16px;font-weight:700;cursor:pointer;">' + opt.text + '</button>' +
            '<button type="button" data-opt-say="' + idx + '" style="padding:8px 9px;border-radius:9px;border:1px solid #E2E8F0;background:#F8FAFC;cursor:pointer;font-size:12px;">🔊</button>' +
          '</div>'
        ).join('') +
      '</div>' +
      '<div id="qz-comp-feedback" style="margin-top:8px;"></div>';

    host.querySelector('#qz-comp-speak').onclick = () => speakPrompt(q.prompt);
    host.querySelectorAll('[data-opt-say]').forEach(b => {
      b.onclick = () => {
        const opt = q.options[Number(b.dataset.optSay)];
        if (opt) speakPrompt(opt.text);
      };
    });

    host.querySelectorAll('[data-opt-idx]').forEach(btn => {
      btn.onclick = () => {
        if (answeredCur) return;
        const opt = q.options[Number(btn.dataset.optIdx)];
        if (!opt) return;
        const fb = host.querySelector('#qz-comp-feedback');
        if (opt.isTarget) {
          answeredCur = true;
          rightCount++;
          btn.style.borderColor = '#16A34A';
          btn.style.background = '#DCFCE7';
          btn.style.color = '#15803D';
          fb.innerHTML = '<div style="padding:8px 10px;border-radius:10px;background:#DCFCE7;color:#15803D;font-size:16px;font-weight:800;display:flex;justify-content:space-between;align-items:center;gap:8px;"><span>🎉 ' + q.explain + '</span><button type="button" id="qz-comp-next" style="flex-shrink:0;padding:5px 12px;border-radius:8px;border:none;background:#16A34A;color:#FFF;font-weight:800;cursor:pointer;">' + t('下一題 →', '下一题 →', 'Next →') + '</button></div>';
          fb.querySelector('#qz-comp-next').onclick = () => { qIdx++; renderView(); };
        } else {
          btn.style.borderColor = '#DC2626';
          btn.style.background = '#FEE2E2';
          btn.style.color = '#B91C1C';
          fb.innerHTML = '<div style="padding:6px 10px;border-radius:9px;background:#FEF2F2;color:#B91C1C;font-size:12px;font-weight:700;">🤔 ' + t('再仔細想想故事內容，換一個選項試試看！', '再仔细想想故事内容，换一个选项试试看！', 'Think about the story again and try another option!') + '</div>';
        }
      };
    });
  }
function startQuiz() {
    const st = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    if (!st) return;
    active = true;
    qIdx = 0;
    rightCount = 0;
    let maxQ = 3;
    try { maxQ = Math.max(1, Number(JSON.parse(localStorage.getItem('reading_qcomp_cfg_v1') || '{}').qCount || 3)); } catch {}
    questions = buildQuestionsFromStory(st).slice(0, maxQ);
    renderView();
  }

  function stopQuiz() {
    const h = document.getElementById('quiz-subtask-body');
    if (h) h.removeAttribute('data-qz-comp-active');
    document.getElementById('qz-comp-font-bar')?.remove();
    active = false;
    questions = [];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  }

  function registerToHub() {
    if (!window.QuizTaskRegistry || typeof window.QuizTaskRegistry.registerTask !== 'function') return;
    window.QuizTaskRegistry.registerTask({
      id: TASK_ID,
      pluginId: 'quiz_comprehension',
      order: 25,
      icon: '🧠',
      labels: { hk: '故事理解', cn: '故事理解', en: 'Story Sense' },
      isInProgress: () => active && qIdx > 0 && qIdx < questions.length,
      start: () => startQuiz(),
      stop: () => stopQuiz()
    });
  }

    // 若用戶未曾手動停用，確保默認開啟並立即註冊到綜合測驗中心
  try {
    const rawState = JSON.parse(localStorage.getItem('reading_plugins_enabled_v1') || '{}');
    if (rawState.quiz_comprehension === undefined) {
      rawState.quiz_comprehension = true;
      localStorage.setItem('reading_plugins_enabled_v1', JSON.stringify(rawState));
    }
  } catch {}

  window.addEventListener('reading:quiz-registry-ready', registerToHub);
  registerToHub();

    const settingsSchema = [{
    key: 'qCount',
    type: 'segmented',
    get: () => { try { return String(JSON.parse(localStorage.getItem('reading_qcomp_cfg_v1') || '{}').qCount || 3); } catch { return '3'; } },
    set: (v) => { try { localStorage.setItem('reading_qcomp_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch {} },
    options: [
      { value: '2', labels: { hk: '2題', cn: '2题', en: '2Q' } },
      { value: '3', labels: { hk: '3題', cn: '3题', en: '3Q' } },
      { value: '4', labels: { hk: '4題', cn: '4题', en: '4Q' } }
    ]
  }];
  return {
    settings: settingsSchema,
    mount: () => { registerToHub(); },
    unmount: () => {
      if (window.QuizTaskRegistry?.unregisterTask) window.QuizTaskRegistry.unregisterTask(TASK_ID);
      stopQuiz();
    },
    onLangChange: () => { if (active) startQuiz(); },
    onStoryOpen: () => { if (active) stopQuiz(); }
  };
})());
