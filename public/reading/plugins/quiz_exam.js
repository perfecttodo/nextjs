PluginManager.define('quiz_exam', (() => {
  'use strict';

  const SCORE_KEY = 'reading_quiz_records_v1';
  const HINT_PREF_KEY = 'reading_quiz_hint_mode';

  let active = false;
  let isQuizPluginMounted = false;
  let prevTapToJump = null;
  let hintMode = localStorage.getItem(HINT_PREF_KEY) !== 'false';
  let slots = [];
  let bankItems = [];
  let activeSlotPos = 0;
  let submitted = false;
  let isMutatingOwnDom = false;
  let regenTimer = null;

  function getLang() {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  }

  function t(hk, cn, en) {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  }

  function getRecords() {
    try { return JSON.parse(localStorage.getItem(SCORE_KEY) || '[]'); } catch (e) { return []; }
  }

  function saveRecord(rec) {
    const list = getRecords();
    list.unshift(rec);
    try { localStorage.setItem(SCORE_KEY, JSON.stringify(list.slice(0, 100))); } catch (e) {}
  }

  function isPunctOrSpace(str) {
    return /^[\s\p{P}\p{S}]+$/u.test(str);
  }

  function countDisplayUnits(str, isEn) {
    const clean = str.trim();
    if (isEn) return Math.max(3, Math.min(8, clean.length));
    return Math.max(1, Array.from(clean).length);
  }

  function buildUnderlines(units, isEn) {
    return isEn ? '_'.repeat(units) : '＿'.repeat(units);
  }

  const QUIZ_TIMER_SEC_KEY = 'reading_quiz_timer_sec_v1';
  let countdownTimerId = null;
  let remainSeconds = 0;

  function getStoryAudioSeconds() {
    try {
      const audioEl = document.getElementById('tts-audio');
      if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 3) {
        return Math.ceil(audioEl.duration);
      }
      if (typeof getCurrentTrack === 'function') {
        const track = getCurrentTrack();
        if (track && Number.isFinite(track.duration) && track.duration > 3) {
          return Math.ceil(track.duration);
        }
        if (track && Array.isArray(track.tokens) && track.tokens.length > 0) {
          for (let i = track.tokens.length - 1; i >= 0; i--) {
            const tk = track.tokens[i];
            if (tk && typeof tk.end === 'number' && tk.end > 2) return Math.ceil(tk.end);
          }
          const readable = track.tokens.filter(x => !x.isPunct && !x.isBreak).length;
          return Math.max(25, Math.ceil(readable * 0.55));
        }
      }
    } catch (e) {}
    return 60;
  }

  function getQuizTimerMode() {
    const v = localStorage.getItem(QUIZ_TIMER_SEC_KEY) || '0';
    return ['0', 'auto1', 'auto15', '60', '120'].includes(v) ? v : '0';
  }

  function resolveQuizTimerLimitSec() {
    const mode = getQuizTimerMode();
    if (mode === '0') return 0;
    if (mode === 'auto1') return Math.max(15, getStoryAudioSeconds());
    if (mode === 'auto15') return Math.max(20, Math.ceil(getStoryAudioSeconds() * 1.5));
    return Number(mode) || 0;
  }

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return mm + ':' + ss;
  }

  function stopCountdownTimer() {
    if (countdownTimerId) {
      clearInterval(countdownTimerId);
      countdownTimerId = null;
    }
  }

  function startCountdownTimer() {
    stopCountdownTimer();
    const limit = resolveQuizTimerLimitSec();
    if (!limit) { remainSeconds = 0; return; }
    remainSeconds = limit;
    countdownTimerId = setInterval(() => {
      if (!active || submitted) { stopCountdownTimer(); return; }
      remainSeconds--;
      const badge = document.getElementById('qz-timer-badge');
      if (badge) {
        badge.textContent = '⏱️ ' + formatSec(remainSeconds);
        if (remainSeconds <= 10) {
          badge.style.background = '#FEE2E2';
          badge.style.color = '#DC2626';
          badge.style.borderColor = '#EF4444';
        }
      }
      if (remainSeconds <= 0) {
        stopCountdownTimer();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('⏰ 時間到！已自動交卷計分', '⏰ 时间到！已自动交卷计分', '⏰ Time is up! Auto-submitted'));
        }
        finishAndScore();
      }
    }, 1000);
  }

  const QUIZ_DIFF_KEY = 'reading_quiz_difficulty_v1';
  function getQuizDifficulty() {
    const v = localStorage.getItem(QUIZ_DIFF_KEY);
    return (v === 'easy' || v === 'hard') ? v : 'normal';
  }
  function getDifficultyMeta(diff) {
    if (diff === 'easy') return { ratio: 0.12, min: 3, max: 5, label: t('🌱 簡單', '🌱 简单', '🌱 Easy') };
    if (diff === 'hard') return { ratio: 0.32, min: 6, max: 14, label: t('🌳 挑戰', '🌳 挑战', '🌳 Hard') };
  

  window.addEventListener('reading:steps-changed', () => { const s = document.getElementById('quiz-plugin-subopt'); if (s) s.remove(); injectPluginSubSetting(); ensureQuizButton(); });

  return { ratio: 0.20, min: 4, max: 8, label: t('🌿 適中', '🌿 适中', '🌿 Normal') };
  }

  const REQUIRE_READ_KEY = 'reading_quiz_require_read_v1';
  const SPEAK_SLOT_KEY = 'reading_quiz_speak_slot_v1';
  function isSpeakSlotEnabled() { return localStorage.getItem(SPEAK_SLOT_KEY) === 'true'; }
  const COMPLETED_READ_KEY = 'reading_kid_completed_stories_v1';

  function isProgressionPluginActive() {
    return typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('story_progression');
  }

  function isRequireReadEnabled() {
    if (isProgressionPluginActive()) return false;
    return localStorage.getItem(REQUIRE_READ_KEY) === 'true';
  }

  function getCompletedMap() {
    try { return JSON.parse(localStorage.getItem(COMPLETED_READ_KEY) || '{}'); } catch (e) { return {}; }
  }

  function getCurLearnerId() {
    return (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';
  }

  function getCurStory() {
    if (window.currentStory) return window.currentStory;
    try { if (typeof currentStory !== 'undefined' && currentStory) return currentStory; } catch (e) {}
    return null;
  }

  function hasCompletedCurrentStory() {
    const st = getCurStory(); if (!st || !st.id) return false;
    const map = getCompletedMap();
    const list = map[getCurLearnerId()] || [];
    return list.includes(st.id);
  }

  function markCurrentStoryReadDone() {
    const st = getCurStory(); if (!st || !st.id) return;
    const map = getCompletedMap();
    const uid = getCurLearnerId();
    const list = Array.isArray(map[uid]) ? map[uid] : [];
    if (!list.includes(st.id)) {
      list.push(currentStory.id);
      map[uid] = list;
      try { localStorage.setItem(COMPLETED_READ_KEY, JSON.stringify(map)); } catch (e) {}
    }
    ensureQuizButton();
    if (isRequireReadEnabled() && typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(t('🎉 太棒了！朗讀完成，已解鎖「📝 測驗」！', '🎉 太棒了！朗读完成，已解锁「📝 测验」！', '🎉 Great job! Quiz unlocked!'));
    }
  }

  // 在「⚙️ 高級設定」的測驗插件卡片下方注入專屬子設定開關
  function injectPluginSubSetting() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('quiz-plugin-subopt')) return;
    const btn = body.querySelector("button[onclick*='quiz_exam']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const sub = document.createElement('div');
    sub.id = 'quiz-plugin-subopt';
    sub.style.cssText = 'margin:-2px 0 8px 0;padding:7px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;align-items:center;justify-content:space-between;gap:8px;';
    sub.style.flexDirection = 'column';
    sub.style.alignItems = 'flex-start';
    sub.innerHTML =
      (isProgressionPluginActive()
        ? '<div style="font-size:11px;color:#92400E;background:#FEF3C7;padding:4px 8px;border-radius:6px;">🔗 ' + t('解鎖順序已由「🔒 故事順序闖關解鎖」統一管理', '解锁顺序已由「🔒 故事顺序闯关解锁」统一管理', 'Unlock order managed by Story Progression') + '</div>'
        : '<label for="chk-quiz-req-read" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:0;">' +
            '<input type="checkbox" id="chk-quiz-req-read" ' + (localStorage.getItem(REQUIRE_READ_KEY) === 'true' ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" />' +
            '<span>🔒 ' + t('需先完成「自己讀」才解鎖測驗', '需先完成「自己读」才解锁测验', 'Require "Read Along" before Quiz') + '</span>' +
          '</label>') +
      '<label for="chk-quiz-speak-slot" style="font-size:12px;font-weight:bold;color:#78350F;cursor:pointer;display:flex;align-items:center;gap:6px;margin:4px 0 0 0;">' +
        '<input type="checkbox" id="chk-quiz-speak-slot" ' + (isSpeakSlotEnabled() ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" />' +
        '<span>🔊 ' + t('點擊被遮住的空格發音', '点击被遮住的空格发音', 'Speak hidden word on tap') + '</span>' +
      '</label>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:6px;padding-top:6px;border-top:1px dashed #FDE68A;gap:6px;">' +
        '<span style="font-size:12px;font-weight:bold;color:#78350F;flex-shrink:0;">⏱️ ' + t('測驗限時', '测验限时', 'Time Limit') + '</span>' +
        '<div style="display:flex;gap:3px;flex-wrap:wrap;justify-content:flex-end;">' +
          [['0', t('不限', '不限', 'Off')], ['auto1', t('🎧 故事時長', '🎧 故事时长', '🎧 Story 1x')], ['auto15', t('🎧 1.5x時長', '🎧 1.5x时长', '🎧 Story 1.5x')], ['60', '60s'], ['120', '120s']].map(pair => {
            const on = getQuizTimerMode() === pair[0];
            return '<button type="button" data-qz-sec="' + pair[0] + '" style="padding:2px 7px;border-radius:99px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ' + (on ? '#D97706' : '#FDE68A') + ';background:' + (on ? '#F59E0B' : '#FFFFFF') + ';color:' + (on ? '#FFFFFF' : '#78350F') + ';">' + pair[1] + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:6px;padding-top:6px;border-top:1px dashed #FDE68A;">' +
        '<span style="font-size:12px;font-weight:bold;color:#78350F;">🎯 ' + t('測驗難度', '测验难度', 'Difficulty') + '</span>' +
        '<div id="qz-diff-group" style="display:flex;gap:4px;">' +
          ['easy', 'normal', 'hard'].map(d => {
            const on = getQuizDifficulty() === d;
            const txt = d === 'easy' ? t('🌱 簡單', '🌱 简单', '🌱 Easy') : (d === 'hard' ? t('🌳 挑戰', '🌳 挑战', '🌳 Hard') : t('🌿 適中', '🌿 适中', '🌿 Normal'));
            return '<button type="button" data-qz-diff="' + d + '" style="padding:2px 8px;border-radius:99px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ' + (on ? '#D97706' : '#FDE68A') + ';background:' + (on ? '#F59E0B' : '#FFFFFF') + ';color:' + (on ? '#FFFFFF' : '#78350F') + ';">' + txt + '</button>';
          }).join('') +
        '</div>' +
      '</div>';
    row.insertAdjacentElement('afterend', sub);

    sub.querySelectorAll('[data-qz-sec]').forEach(b => {
      b.addEventListener('click', () => {
        localStorage.setItem(QUIZ_TIMER_SEC_KEY, b.dataset.qzSec);
        sub.remove();
        injectPluginSubSetting();
        if (active && !submitted) startCountdownTimer();
        if (active) if (hintMode && slots.length > 0 && slots.every(s => s.userVal === s.answer)) { submitQuiz(); return; }
    renderDockPanel();
      });
    });
    sub.querySelectorAll('[data-qz-diff]').forEach(b => {
      b.addEventListener('click', () => {
        localStorage.setItem(QUIZ_DIFF_KEY, b.dataset.qzDiff);
        sub.remove();
        injectPluginSubSetting();
        if (active) {
          slots = []; bankItems = []; submitted = false;
          startQuiz();
        }
      });
    });
    sub.querySelector('#chk-quiz-speak-slot').addEventListener('change', (e) => {
      localStorage.setItem(SPEAK_SLOT_KEY, e.target.checked ? 'true' : 'false');
    });
    const reqChk = sub.querySelector('#chk-quiz-req-read');
    if (reqChk) reqChk.addEventListener('change', (e) => {
      localStorage.setItem(REQUIRE_READ_KEY, e.target.checked ? 'true' : 'false');
      if (active && e.target.checked && !hasCompletedCurrentStory()) exitQuiz();
      ensureQuizButton();
    });
  }

  function ensureQuizButton() {
    injectPluginSubSetting();
    const readBtn = document.getElementById('btn-read-along');
    if (!readBtn || !readBtn.parentElement) return;
    let qBtn = document.getElementById('btn-story-quiz');
    if (!qBtn) {
      qBtn = document.createElement('button');
      qBtn.id = 'btn-story-quiz';
      qBtn.type = 'button';
      qBtn.className = readBtn.className;
      qBtn.style.marginLeft = '6px';
      readBtn.insertAdjacentElement('afterend', qBtn);
      qBtn.addEventListener('click', () => {
        if (active) { exitQuiz(); return; }
        const cSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
        if (typeof window.isQuizStepLockedForUI === 'function' && cSt && cSt.id && window.isQuizStepLockedForUI(cSt.id)) {
          try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 請先點擊「🎤 自己讀」完成朗讀，即可解鎖測驗！', '🔒 请先点击「🎤 自己读」完成朗讀，即可解锁测验！', '🔒 Please finish "Read Along" first to unlock Quiz!'));
          return;
        }
        if (isRequireReadEnabled() && !hasCompletedCurrentStory()) {
          if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
            CustomUI.showToast(t('🔒 請先點擊「🎤 自己讀」完成朗讀，即可解鎖測驗！', '🔒 请先点击「🎤 自己读」完成朗读，即可解锁测验！', '🔒 Please finish "Read Along" first to unlock Quiz!'));
          }
          return;
        }
        startQuiz();
      });
    }

    const curSt = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    const seqLocked = !active && typeof window.isQuizStepLockedForUI === 'function' && curSt && curSt.id && window.isQuizStepLockedForUI(curSt.id);
    const locked = seqLocked || (!active && isRequireReadEnabled() && !hasCompletedCurrentStory());
    if (locked) {
      qBtn.style.background = '#F1F5F9';
      qBtn.style.color = '#64748B';
      qBtn.style.border = '2px dashed #CBD5E1';
      qBtn.dataset.stepLocked = '1'; qBtn.style.background = '#F1F5F9'; qBtn.style.color = '#64748B'; qBtn.style.border = '2px dashed #CBD5E1'; qBtn.style.boxShadow = 'none'; qBtn.innerHTML = '<span class="icon">🔒</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
    } else {
      qBtn.style.background = '#FEF3C7';
      qBtn.style.color = '#92400E';
      qBtn.style.border = '2px solid #F59E0B';
      qBtn.innerHTML = '<span class="icon">' + (active ? '🚪' : '📝') + '</span><span class="label">' + (active ? t('退出測驗', '退出测验', 'Exit Quiz') : t('測驗', '测验', 'Quiz')) + '</span>';
    }
  }

  function startQuiz() {
    if (typeof isReadingAlong !== 'undefined' && isReadingAlong && typeof stopReadAlong === 'function') stopReadAlong();
    if (prevTapToJump === null) {
      prevTapToJump = (typeof tapToJump !== 'undefined') ? !!tapToJump : (localStorage.getItem('reading_tapToJump') === 'true');
    }
    if (prevTapToJump) setTapToJumpState(false);
    if (typeof stopTtsPlayback === 'function') stopTtsPlayback();

    const container = document.getElementById('story-content');
    if (!container) return;
    const tokenEls = Array.from(container.querySelectorAll('.token, .word-token, span[data-idx]'));
    if (tokenEls.length < 4) {
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('⚠️ 這篇故事太短，暫無法出題', '⚠️ 这篇故事太短，暂无法出题', '⚠️ Story too short for quiz'));
      return;
    }

    const isEn = getLang() === 'en';
    const candidates = tokenEls
      .map((el, idx) => ({ el, idx, tokenIdx: el.dataset.idx !== undefined ? Number(el.dataset.idx) : idx, text: (el.textContent || '').trim() }))
      .filter(item => item.text.length > 0 && !isPunctOrSpace(item.text));

    if (candidates.length < 3) return;

    const diffMeta = getDifficultyMeta(getQuizDifficulty());
    const targetCount = Math.max(diffMeta.min, Math.min(diffMeta.max, Math.round(candidates.length * diffMeta.ratio)));

    const shuffled = [...candidates].sort(() => Math.random() - 0.5);
    const picked = shuffled.slice(0, targetCount).sort((a, b) => a.idx - b.idx);

    active = true;
    submitted = false;
    window.__qzTaskState = { fillDone: false, hwDone: false };
    activeSlotPos = 0;
    ensureQuizButton();

    isMutatingOwnDom = true;
    slots = picked.map((item, sPos) => {
      const units = countDisplayUnits(item.text, isEn);
      const origHtml = item.el.innerHTML;
      item.el.dataset.quizSlot = String(sPos);
      item.el.style.cssText = 'display:inline-block;min-width:1.4em;padding:0 4px;margin:0 2px;border-bottom:2.5px solid #D97706;color:#D97706;font-weight:900;background:#FFFBEB;border-radius:6px 6px 0 0;cursor:pointer;transition:all 0.15s;';
      item.el.textContent = buildUnderlines(units, isEn);
      // 在測驗模式下點擊左上角「⬅️ 返回」時，優先退出測驗模式回到正常閱讀頁
  document.addEventListener('click', (e) => {
    if (!active) return;
    const backBtn = e.target.closest('#btn-back');
    if (backBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      exitQuiz();
      if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('🚪 已退出測驗模式', '🚪 已退出测验模式', '🚪 Exited Quiz Mode'));
      }
    }
  }, true);

  // 監聽小朋友「自己讀」完成（當錄音試聽面板打開時代表已完成本篇跟讀）
  return { sPos, idx: item.idx, tokenIdx: item.tokenIdx, el: item.el, origHtml, answer: item.text, units, isEn, userVal: null, bankId: null, correct: null };
    });

    bankItems = slots.map((s, i) => ({ id: 'bk_' + i, word: s.answer, tokenIdx: s.tokenIdx, usedBySlotPos: null })).sort(() => Math.random() - 0.5);
    startCountdownTimer();
    highlightActiveSlot();
    renderDockPanel();
    setTimeout(() => { isMutatingOwnDom = false; }, 30);
  }

  function setTapToJumpState(enable) {
    try { if (typeof tapToJump !== 'undefined') tapToJump = !!enable; } catch (e) {}
    localStorage.setItem('reading_tapToJump', enable ? 'true' : 'false');
    if (typeof applyUiLanguage === 'function') applyUiLanguage();
  }

  function exitQuiz() {
    stopCountdownTimer();
    isMutatingOwnDom = true;
    slots.forEach(s => {
      s.el.innerHTML = s.origHtml;
      s.el.style.cssText = '';
      delete s.el.dataset.quizSlot;
    });
    slots = [];
    bankItems = [];
    active = false;
    submitted = false;
    if (prevTapToJump !== null) {
      setTapToJumpState(prevTapToJump);
      prevTapToJump = null;
    }
    const dock = document.getElementById('quiz-exam-dock');
    if (dock) dock.remove();
    ensureQuizButton();
    try { window.dispatchEvent(new CustomEvent('reading:quiz-closed')); } catch (e) {}
    setTimeout(() => { isMutatingOwnDom = false; }, 30);
  }
  function highlightActiveSlot() {
    slots.forEach((s, i) => {
      if (submitted) return;
      if (i === activeSlotPos) {
        s.el.style.background = '#FEF08A';
        s.el.style.boxShadow = '0 0 0 2px #F59E0B';
        s.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        s.el.style.background = s.userVal ? '#E0F2FE' : '#FFFBEB';
        s.el.style.boxShadow = 'none';
      }
    });
  }

  function speakQuizWord(word, tokenIdx) {
    try {
      const rate = (typeof SPEEDS !== 'undefined' && typeof speedIdx !== 'undefined' && SPEEDS[speedIdx]) ? SPEEDS[speedIdx].rate : 1.0;
      if (typeof tokenIdx === 'number' && !Number.isNaN(tokenIdx)) {
        if (typeof useParentVoice !== 'undefined' && useParentVoice && typeof ParentVoice !== 'undefined' && ParentVoice.playParentSingleWord) {
          if (ParentVoice.playParentSingleWord(tokenIdx, rate, () => {})) return;
        }
        if (typeof getCurrentTrack === 'function') {
          const track = getCurrentTrack();
          const tok = track && track.tokens ? track.tokens[tokenIdx] : null;
          if (tok && tok.wordAudio) {
            if (typeof wordPlayer !== 'undefined' && wordPlayer) {
              wordPlayer.pause();
              wordPlayer.src = tok.wordAudio;
              wordPlayer.playbackRate = rate;
              wordPlayer.play().catch(() => {});
              return;
            } else {
              const a = new Audio(tok.wordAudio);
              a.playbackRate = rate;
              a.play().catch(() => {});
              return;
            }
          }
        }
      }
    } catch (e) {}

    if (!word || typeof window.speechSynthesis === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(word);
      const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
      const langMap = { hk: 'zh-HK', tw: 'zh-TW', cn: 'zh-CN', en: 'en-US' };
      const targetLang = langMap[vId] || 'zh-HK';
      u.lang = targetLang;
      u.rate = 0.92;
      const voices = window.speechSynthesis.getVoices();
      const matched = voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase())
        || voices.find(v => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase()));
      if (matched) u.voice = matched;
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function handlePickWord(bankId) {
    if (!active || submitted) return;
    const item = bankItems.find(b => b.id === bankId);
    if (!item || item.usedBySlotPos !== null) return;
    speakQuizWord(item.word, item.tokenIdx);
    const slot = slots[activeSlotPos];
    if (!slot) return;

    if (slot.bankId) {
      const prev = bankItems.find(b => b.id === slot.bankId);
      if (prev) prev.usedBySlotPos = null;
    }

    if (hintMode) {
      if (item.word === slot.answer) {
        slot.userVal = item.word; slot.bankId = item.id; slot.correct = true;
        item.usedBySlotPos = slot.sPos;
        slot.el.textContent = item.word;
        slot.el.style.background = '#DCFCE7'; slot.el.style.borderBottomColor = '#16A34A'; slot.el.style.color = '#15803D';
        if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('star');
        const nextEmpty = slots.findIndex(s => !s.userVal);
        if (nextEmpty !== -1) activeSlotPos = nextEmpty;
        highlightActiveSlot(); renderDockPanel();
        if (nextEmpty === -1) finishAndScore();
      } else {
        slot.el.style.background = '#FEE2E2'; slot.el.style.borderBottomColor = '#EF4444';
        if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('❌ 這個詞好像不對喔，再試試看！', '❌ 这个词好像不对哦，再试试看！', '❌ Not quite right, try again!'));
        setTimeout(() => highlightActiveSlot(), 450);
      }
      return;
    }

    slot.userVal = item.word; slot.bankId = item.id; item.usedBySlotPos = slot.sPos;
    slot.el.textContent = item.word;
    slot.el.style.background = '#E0F2FE'; slot.el.style.borderBottomColor = '#0284C7'; slot.el.style.color = '#0369A1';
    const nextEmpty = slots.findIndex(s => !s.userVal);
    if (nextEmpty !== -1) activeSlotPos = nextEmpty;
    highlightActiveSlot(); renderDockPanel();
  }

  function handleSlotClick(sPos) {
    if (!active || submitted) return;
    const slot = slots[sPos];
    if (!slot) return;
    if (isSpeakSlotEnabled() && slot.answer) speakQuizWord(slot.answer, slot.tokenIdx);
    if (slot.userVal && !(hintMode && slot.correct)) {
      const prev = bankItems.find(b => b.id === slot.bankId);
      if (prev) prev.usedBySlotPos = null;
      slot.userVal = null; slot.bankId = null; slot.correct = null;
      slot.el.textContent = buildUnderlines(slot.units, slot.isEn);
      slot.el.style.borderBottomColor = '#D97706'; slot.el.style.color = '#D97706';
    }
    activeSlotPos = sPos;
    highlightActiveSlot(); renderDockPanel();
  }
  function finishAndScore() {
    if (submitted) return;
    submitted = true;
    stopCountdownTimer();
    let rightCount = 0;

    slots.forEach(s => {
      const isOk = s.userVal === s.answer;
      s.correct = isOk;
      if (isOk) {
        rightCount++;
        s.el.textContent = s.answer;
        s.el.style.background = '#DCFCE7'; s.el.style.borderBottomColor = '#16A34A'; s.el.style.color = '#15803D';
      } else {
        s.el.innerHTML = '<span style="text-decoration:line-through;color:#DC2626;margin-right:3px;">' + (s.userVal || '？') + '</span><span style="color:#15803D;">' + s.answer + '</span>';
        s.el.style.background = '#FEE2E2'; s.el.style.borderBottomColor = '#EF4444';
      }
      s.el.style.boxShadow = 'none';
    });

    const total = slots.length;
    const score = Math.round((rightCount / total) * 100);
    const learner = typeof FamilyManager !== 'undefined' ? FamilyManager.getActiveMember() : { id: 'kid', name: '寶寶', avatar: '🧒' };
    const storyTitle = (typeof getDisplayTitle === 'function' && typeof currentStory !== 'undefined' && currentStory) ? getDisplayTitle(currentStory) : '故事測驗';

    saveRecord({
      id: 'qz_' + Date.now(),
      learnerId: learner.id,
      learnerName: learner.avatar + ' ' + (typeof FamilyManager !== 'undefined' ? FamilyManager.getDisplayName(learner) : learner.name),
      storyId: (typeof currentStory !== 'undefined' && currentStory?.id) || '',
      storyTitle, score, rightCount, total, hintMode, createdAt: Date.now()
    });

    if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('win');
    try { window.dispatchEvent(new CustomEvent('reading:quiz-completed', { detail: { score, rightCount, total } })); } catch (e) {}

    if (total > 0 && rightCount === total) {
      if (!window.__qzTaskState) window.__qzTaskState = { fillDone: false, hwDone: false };
      window.__qzTaskState.fillDone = true;
      const hwEnabled = typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('handwriting_practice');
      const vIdNow = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
      const needHw = hwEnabled && vIdNow !== 'en' && typeof window.openHandwritingStep === 'function';

      if (!needHw || window.__qzTaskState.hwDone) {
        // 兩項任務均已完成，正式派發測驗通關事件解鎖下一個故事！
        window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
      } else {
        // 填空已過關，自動打開尚未完成的「✍️ 筆順寫字」
        const testedWords = Array.isArray(slots) ? slots.map(s => s.answer).filter(Boolean) : [];
        window.openHandwritingStep({
          preferredWords: testedWords,
          onComplete: () => {
            window.__qzTaskState.hwDone = true;
            renderDockPanel({ score, rightCount, total });
            window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
          }
        });
      }
    }
    renderDockPanel({ score, rightCount, total });
  }

  function showHistoryModal() {
    const old = document.getElementById('quiz-history-modal');
    if (old) old.remove();
    const list = getRecords();
    const m = document.createElement('div');
    m.id = 'quiz-history-modal';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
    const rowsHtml = list.length === 0
      ? '<div style="text-align:center;color:#94A3B8;padding:24px 0;font-size:14px;">' + t('暫無測驗記錄，快去挑戰吧！', '暂无测验记录，快去挑战吧！', 'No records yet!') + '</div>'
      : list.map(r => '<div style="background:#fff;border:1px solid #FDE68A;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;"><div style="min-width:0;"><div style="font-size:14px;font-weight:bold;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r.storyTitle + '</div><div style="font-size:12px;color:#64748B;">' + r.learnerName + ' · ' + (r.hintMode ? t('提示模式', '提示模式', 'Hint') : t('考試模式', '考试模式', 'Exam')) + ' · ' + new Date(r.createdAt).toLocaleDateString() + '</div></div><div style="text-align:right;flex-shrink:0;"><div style="font-size:18px;font-weight:900;color:' + (r.score >= 80 ? '#16A34A' : '#D97706') + ';">' + r.score + '分</div><div style="font-size:11px;color:#64748B;">' + r.rightCount + '/' + r.total + '</div></div></div>').join('');

    m.innerHTML = '<div style="background:#FFFDF7;border:2px solid #FDE68A;border-radius:20px;max-width:420px;width:100%;max-height:80vh;display:flex;flex-direction:column;padding:16px;box-shadow:0 20px 40px rgba(0,0,0,0.25);"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #FDE68A;padding-bottom:8px;"><h4 style="margin:0;font-size:16px;color:#78350F;">🏆 ' + t('測驗成績記錄', '测验成绩记录', 'Quiz Score History') + '</h4><button type="button" id="qz-hist-close" style="border:none;background:#FEF3C7;color:#92400E;border-radius:99px;width:28px;height:28px;font-weight:bold;cursor:pointer;">✕</button></div><div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div></div>';
    document.body.appendChild(m);
    m.querySelector('#qz-hist-close').onclick = () => m.remove();
    m.onclick = (e) => { if (e.target === m) m.remove(); };
  }
  function renderDockPanel(result = null) {
    let dock = document.getElementById('quiz-exam-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'quiz-exam-dock';
      dock.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9500;background:#FFFDF7;border-top:2px solid #F59E0B;box-shadow:0 -8px 28px rgba(120,80,20,0.18);padding:12px 14px calc(14px + env(safe-area-inset-bottom)) 14px;';
      document.body.appendChild(dock);
    }

    const filledCount = slots.filter(s => !!s.userVal).length;
    const allFilled = filledCount === slots.length;

    if (result) {
      const hwOnRes = typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('handwriting_practice') && (typeof VOICE_PREFS === 'undefined' || VOICE_PREFS.at(voiceIdx)?.id !== 'en');
      const tsRes = window.__qzTaskState || (window.__qzTaskState = { fillDone: false, hwDone: false });
      const resTabsHtml = hwOnRes ? (
        '<div style="display:flex;gap:6px;margin-bottom:8px;padding:4px;background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:12px;">' +
          '<button type="button" style="flex:1;padding:6px 8px;border-radius:9px;border:1.5px solid #22C55E;background:#DCFCE7;color:#15803D;font-size:12px;font-weight:900;">✅ ' + t('詞彙填空', '词汇填空', 'Fill-in') + '</button>' +
          '<button type="button" id="qz-res-tab-hw" style="flex:1;padding:6px 8px;border-radius:9px;border:1.5px solid ' + (tsRes.hwDone ? '#22C55E' : '#F59E0B') + ';background:' + (tsRes.hwDone ? '#DCFCE7' : '#F59E0B') + ';color:' + (tsRes.hwDone ? '#15803D' : '#FFFFFF') + ';font-size:12px;font-weight:900;cursor:pointer;">' + (tsRes.hwDone ? '✅ ' : '✍️ ') + t('筆順寫字', '笔顺写字', 'Handwriting') + '</button>' +
        '</div>'
      ) : '';
      dock.innerHTML = '<div style="max-width:640px;margin:0 auto;text-align:center;">' + resTabsHtml + '<div style="font-size:18px;font-weight:900;color:#78350F;margin-bottom:4px;">🎉 ' + t('測驗完成！得分：', '测验完成！得分：', 'Quiz Complete! Score: ') + '<span style="color:#16A34A;font-size:24px;">' + result.score + '</span> 分（' + result.rightCount + '/' + result.total + '）</div><div style="display:flex;justify-content:center;gap:10px;margin-top:10px;"><button type="button" id="qz-btn-retry" style="padding:8px 16px;border-radius:12px;border:none;background:#F59E0B;color:#fff;font-weight:bold;font-size:14px;cursor:pointer;">🔄 ' + t('再測一次', '再测一次', 'Try Again') + '</button><button type="button" id="qz-btn-hist" style="padding:8px 16px;border-radius:12px;border:1.5px solid #F59E0B;background:#FEF3C7;color:#92400E;font-weight:bold;font-size:14px;cursor:pointer;">🏆 ' + t('成績記錄', '成绩记录', 'Records') + '</button><button type="button" id="qz-btn-done" style="padding:8px 16px;border-radius:12px;border:1px solid #CBD5E1;background:#fff;color:#475569;font-weight:bold;font-size:14px;cursor:pointer;">🚪 ' + t('返回閱讀', '返回阅读', 'Done') + '</button></div></div>';
      dock.querySelector('#qz-btn-retry').onclick = () => { exitQuiz(); startQuiz(); };
      dock.querySelector('#qz-btn-hist').onclick = showHistoryModal;
      const resHwBtn = dock.querySelector('#qz-res-tab-hw');
      if (resHwBtn) resHwBtn.onclick = () => { if (typeof window.openHandwritingStep === 'function') window.openHandwritingStep({ preferredWords: slots.map(s => s.answer).filter(Boolean), onComplete: () => { window.__qzTaskState.hwDone = true; renderDockPanel(result); if (window.__qzTaskState.fillDone) window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } })); } }); };
      dock.querySelector('#qz-btn-done').onclick = exitQuiz;
      return;
    }

    const bankHtml = bankItems.map(b => {
      const used = b.usedBySlotPos !== null;
      return '<button type="button" data-qz-bank="' + b.id + '" ' + (used ? 'disabled' : '') + ' style="padding:7px 14px;border-radius:12px;border:2px solid ' + (used ? '#E2E8F0' : '#F59E0B') + ';background:' + (used ? '#F1F5F9' : '#FFFFFF') + ';color:' + (used ? '#94A3B8' : '#78350F') + ';font-size:16px;font-weight:900;cursor:' + (used ? 'default' : 'pointer') + ';opacity:' + (used ? '0.45' : '1') + ';">' + b.word + '</button>';
    }).join('');

    const submitHtml = !hintMode ? '<button type="button" id="qz-btn-submit" ' + (allFilled ? '' : 'disabled') + ' style="padding:5px 12px;border-radius:10px;border:none;background:' + (allFilled ? '#16A34A' : '#CBD5E1') + ';color:#fff;font-size:13px;font-weight:bold;cursor:' + (allFilled ? 'pointer' : 'not-allowed') + ';">🎯 ' + t('交卷計分', '交卷计分', 'Submit') + '</button>' : '';

    const hwOn = typeof PluginManager !== 'undefined' && PluginManager.isEnabled && PluginManager.isEnabled('handwriting_practice') && (typeof VOICE_PREFS === 'undefined' || VOICE_PREFS.at(voiceIdx)?.id !== 'en');
    const tsObj = window.__qzTaskState || (window.__qzTaskState = { fillDone: false, hwDone: false });
    const dualTabsHtml = hwOn ? (
      '<div style="display:flex;gap:6px;margin-bottom:8px;padding:4px;background:#FFFBEB;border:1.5px solid #FDE68A;border-radius:12px;">' +
        '<button type="button" id="qz-tab-fill" style="flex:1;padding:6px 8px;border-radius:9px;border:1.5px solid #F59E0B;background:#F59E0B;color:#fff;font-size:12px;font-weight:900;cursor:pointer;">' +
          (tsObj.fillDone ? '✅ ' : '1️⃣ ') + t('詞彙填空', '词汇填空', 'Fill-in') +
        '</button>' +
        '<button type="button" id="qz-tab-hw" style="flex:1;padding:6px 8px;border-radius:9px;border:1.5px solid ' + (tsObj.hwDone ? '#22C55E' : '#FCD34D') + ';background:' + (tsObj.hwDone ? '#DCFCE7' : '#FFFFFF') + ';color:' + (tsObj.hwDone ? '#15803D' : '#92400E') + ';font-size:12px;font-weight:900;cursor:pointer;">' +
          (tsObj.hwDone ? '✅ ' : '✍️ ') + t('筆順寫字', '笔顺写字', 'Handwriting') +
        '</button>' +
      '</div>'
    ) : '';

    dock.innerHTML = '<div style="max-width:640px;margin:0 auto;">' + dualTabsHtml + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;"><div style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;"><label style="display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:bold;color:#78350F;cursor:pointer;background:#FEF3C7;padding:4px 10px;border-radius:99px;border:1px solid #FDE68A;"><input type="checkbox" id="qz-hint-chk" ' + (hintMode ? 'checked' : '') + ' style="width:15px;height:15px;accent-color:#D97706;" /><span>💡 ' + t('提示模式', '提示模式', 'Hint') + '</span></label><span style="padding:4px 9px;border-radius:99px;border:1px solid #FDE68A;background:#FFFBEB;color:#92400E;font-size:12px;font-weight:800;user-select:none;">' + getDifficultyMeta(getQuizDifficulty()).label + '</span></div><div style="display:flex;align-items:center;gap:6px;">' + (resolveQuizTimerLimitSec() > 0 ? '<span id="qz-timer-badge" style="padding:3px 8px;border-radius:99px;border:1px solid ' + (remainSeconds <= 10 ? '#EF4444' : '#F59E0B') + ';background:' + (remainSeconds <= 10 ? '#FEE2E2' : '#FFFBEB') + ';color:' + (remainSeconds <= 10 ? '#DC2626' : '#B45309') + ';font-size:12px;font-weight:900;font-variant-numeric:tabular-nums;">⏱️ ' + formatSec(remainSeconds) + '</span>' : '') + '<span style="font-size:12px;color:#92400E;font-weight:bold;">' + filledCount + '/' + slots.length + '</span><button type="button" id="qz-btn-hist" style="padding:4px 9px;border-radius:8px;border:1px solid #FDE68A;background:#fff;color:#92400E;font-size:12px;font-weight:bold;cursor:pointer;">🏆 ' + t('記錄', '记录', 'Scores') + '</button>' + submitHtml + '<button type="button" id="qz-btn-exit" style="padding:4px 9px;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:12px;font-weight:bold;cursor:pointer;">✕</button></div></div><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-height:130px;overflow-y:auto;padding:2px;">' + bankHtml + '</div></div>';

    const hwTabBtn = dock.querySelector('#qz-tab-hw');
    if (hwTabBtn) {
      hwTabBtn.onclick = () => {
        const hasFilledSome = Array.isArray(slots) && slots.some(s => s.userVal !== null && s.userVal !== '');
        if (!submitted && hasFilledSome && !(window.__qzTaskState && window.__qzTaskState.fillDone)) {
          try { if (typeof SoundFX !== 'undefined' && SoundFX.play) SoundFX.play('locked_bump', true); } catch (e) {}
          if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔒 詞彙填空作答進行中，請先交卷計分或清空空格後再切換寫字喔！', '🔒 词汇填空作答进行中，请先交卷计分或清空空格后再切换写字哦！', '🔒 Submit or clear Fill-in quiz before switching to Handwriting!'));
          return;
        }
        if (typeof window.openHandwritingStep === 'function') {
          const testedWords = Array.isArray(slots) ? slots.map(s => s.answer).filter(Boolean) : [];
          window.openHandwritingStep({
            preferredWords: testedWords,
            onComplete: () => {
              if (!window.__qzTaskState) window.__qzTaskState = { fillDone: false, hwDone: false };
              window.__qzTaskState.hwDone = true;
              renderDockPanel(result);
              if (window.__qzTaskState.fillDone) {
                window.dispatchEvent(new CustomEvent('reading:step-completed', { detail: { stepId: 'quiz' } }));
              } else if (typeof CustomUI !== 'undefined') {
                CustomUI.showToast(t('✅ 筆順寫字完成！請繼續完成「詞彙填空」即可通關！', '✅ 笔顺写字完成！请继续完成「词汇填空」即可通关！', '✅ Handwriting done! Now finish Fill-in quiz!'));
              }
            }
          });
        }
      };
    }
    dock.querySelector('#qz-hint-chk').onchange = (e) => { hintMode = e.target.checked; localStorage.setItem(HINT_PREF_KEY, hintMode ? 'true' : 'false'); renderDockPanel(); };
    dock.querySelector('#qz-btn-hist').onclick = showHistoryModal;
    dock.querySelector('#qz-btn-exit').onclick = exitQuiz;
    const subBtn = dock.querySelector('#qz-btn-submit');
    if (subBtn) subBtn.onclick = finishAndScore;
  }

  document.addEventListener('click', (e) => {
    const bankBtn = e.target.closest('[data-qz-bank]');
    if (bankBtn) { e.stopImmediatePropagation(); handlePickWord(bankBtn.dataset.qzBank); return; }
    const slotEl = e.target.closest('[data-quiz-slot]');
    if (slotEl && active) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleSlotClick(Number(slotEl.dataset.quizSlot));
    }
  }, true);

  return {
    mount: () => { isQuizPluginMounted = true; ensureQuizButton(); injectPluginSubSetting(); setTimeout(ensureQuizButton, 150); if (window.StoryStepRegistry) window.StoryStepRegistry.registerStep({ id: 'quiz', pluginId: 'quiz_exam', order: 30, btnId: 'btn-story-quiz', labels: { hk: '測驗', cn: '测验', en: 'Quiz' }, icons: { active: '📝', locked: '🔒' } }); },
    onSettingsRender: () => { injectPluginSubSetting(); },
    unmount: () => { isQuizPluginMounted = false; if (window.StoryStepRegistry) window.StoryStepRegistry.unregisterStep('quiz'); exitQuiz(); const b = document.getElementById('btn-story-quiz'); if (b) b.remove(); },
    onLangChange: () => {
      ensureQuizButton();
      if (active) {
        slots = [];
        bankItems = [];
        submitted = false;
        setTimeout(() => {
          if (!active) return;
          if (isRequireReadEnabled() && !hasCompletedCurrentStory()) {
            exitQuiz();
          } else {
            startQuiz();
            if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
              CustomUI.showToast(t('🔄 已切換語音並更新測驗題目', '🔄 已切换语音并更新测验题目', '🔄 Voice switched, quiz regenerated'));
            }
          }
        }, 60);
      }
    },
    onStoryOpen: () => { if (active) exitQuiz(); ensureQuizButton(); },
    onStoryComplete: () => { markCurrentStoryReadDone(); }
  };
})());
