PluginManager.define('attempt_quota', (() => {
  'use strict';

  const CFG_KEY = 'reading_attempt_quota_cfg_v1';
  let isMounted = false;
  const USAGE_KEY = 'reading_attempt_quota_usage_v3';

  function getCfg() {
    try {
      return Object.assign({ readLimit: 0, quizLimit: 0, scope: 'story' }, JSON.parse(localStorage.getItem(CFG_KEY) || '{}'));
    } catch (e) {
      return { readLimit: 0, quizLimit: 0, scope: 'story' };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  function getUsage() {
    try { return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}'); } catch (e) { return {}; }
  }

  function saveUsage(data) {
    try { localStorage.setItem(USAGE_KEY, JSON.stringify(data)); } catch (e) {}
  }

  function t(hk, cn, en) {
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    const l = vId === 'en' ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  }

  function getBucketKey() {
    const baseUid = (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember) ? FamilyManager.getActiveMember().id : 'kid';
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx)) ? VOICE_PREFS.at(voiceIdx).id : 'hk';
    const uid = baseUid + '__' + vId;
    if (getCfg().scope === 'daily') return uid + '__daily__' + new Date().toISOString().slice(0, 10);
    const st = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
    return uid + '__story__' + ((st && st.id) ? st.id : 'default');
  }

  function getCounts() {
    return getUsage()[getBucketKey()] || { read: 0, quiz: 0 };
  }

  function addCount(type) {
    if (!isMounted) return;
    const u = getUsage(), k = getBucketKey();
    const cur = u[k] || { read: 0, quiz: 0 };
    cur[type] = (cur[type] || 0) + 1;
    u[k] = cur;
    saveUsage(u);
    syncButtonsState();
  }

  function syncButtonsState() {
    if (!isMounted) return;
    const cfg = getCfg(), cnt = getCounts();

    const readBtn = document.getElementById('btn-read-along');
    if (readBtn) {
      const isRecNow = (typeof isReadingAlong !== 'undefined' && isReadingAlong);
      const reached = !isRecNow && cfg.readLimit > 0 && cnt.read >= cfg.readLimit;
      if (reached) {
        readBtn.dataset.quotaDone = '1';
        readBtn.style.background = '#DCFCE7'; readBtn.style.color = '#15803D'; readBtn.style.borderColor = '#22C55E';
        const lbl = readBtn.querySelector('.label'), ico = readBtn.querySelector('.icon');
        if (ico) ico.textContent = '✅';
        if (lbl) lbl.textContent = t('已完成', '已完成', 'Done') + ' (' + Math.min(cnt.read, cfg.readLimit) + '/' + cfg.readLimit + ')';
      } else if (readBtn.dataset.quotaDone === '1') {
        delete readBtn.dataset.quotaDone;
        readBtn.style.background = ''; readBtn.style.color = ''; readBtn.style.borderColor = '';
        const ico = readBtn.querySelector('.icon');
        if (ico) ico.textContent = '🎤';
        if (typeof applyUiLanguage === 'function') applyUiLanguage();
      }
    }

    const quizBtn = document.getElementById('btn-story-quiz');
    if (quizBtn) {
      const isQuizOpen = !!document.getElementById('quiz-exam-dock');
      const reached = !isQuizOpen && cfg.quizLimit > 0 && cnt.quiz >= cfg.quizLimit;
      const doneText = t('已完成', '已完成', 'Done') + ' (' + Math.min(cnt.quiz, cfg.quizLimit) + '/' + cfg.quizLimit + ')';
      if (reached) {
        quizBtn.dataset.quotaDone = '1';
        quizBtn.style.setProperty('background', '#DCFCE7', 'important');
        quizBtn.style.setProperty('color', '#15803D', 'important');
        quizBtn.style.setProperty('border', '2px solid #22C55E', 'important');
        if (!quizBtn.textContent.includes(doneText)) {
          quizBtn.innerHTML = '<span class="icon">✅</span><span class="label">' + doneText + '</span>';
        }
      } else if (quizBtn.dataset.quotaDone === '1') {
        delete quizBtn.dataset.quotaDone;
        quizBtn.style.background = '#FEF3C7';
        quizBtn.style.color = '#92400E';
        quizBtn.style.border = '2px solid #F59E0B';
        quizBtn.innerHTML = '<span class="icon">📝</span><span class="label">' + t('測驗', '测验', 'Quiz') + '</span>';
      }
    }
  }
  function injectSubSettings() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('attempt-quota-subopt')) return;
    const btn = body.querySelector("button[onclick*='attempt_quota']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const cfg = getCfg();
    const sub = document.createElement('div');
    sub.id = 'attempt-quota-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:8px 10px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:7px;';
    const renderPills = (key, curVal) => [0, 1, 2, 3, 5].map(n => {
      const on = curVal === n;
      const txt = n === 0 ? t('不限', '不限', 'Off') : (n + t('次', '次', 'x'));
      return '<button type="button" data-aq-key="' + key + '" data-aq-val="' + n + '" style="padding:2px 7px;border-radius:99px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ' + (on ? '#D97706' : '#FDE68A') + ';background:' + (on ? '#F59E0B' : '#FFFFFF') + ';color:' + (on ? '#FFFFFF' : '#78350F') + ';">' + txt + '</button>';
    }).join('');

    sub.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span style="font-size:12px;font-weight:bold;color:#78350F;">🎤 ' + t('自己讀上限', '自己读上限', 'Read Limit') + '</span><div style="display:flex;gap:3px;">' + renderPills('readLimit', cfg.readLimit) + '</div></div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span style="font-size:12px;font-weight:bold;color:#78350F;">📝 ' + t('測驗上限', '测验上限', 'Quiz Limit') + '</span><div style="display:flex;gap:3px;">' + renderPills('quizLimit', cfg.quizLimit) + '</div></div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:4px;border-top:1px dashed #FDE68A;"><div style="display:flex;gap:4px;">' +
        [['story', t('每篇故事', '每篇故事', 'Per Story')], ['daily', t('每日總計', '每日总计', 'Daily')]].map(p => '<button type="button" data-aq-scope="' + p[0] + '" style="padding:2px 8px;border-radius:8px;font-size:11px;font-weight:bold;cursor:pointer;border:1px solid ' + (cfg.scope === p[0] ? '#0284C7' : '#CBD5E1') + ';background:' + (cfg.scope === p[0] ? '#E0F2FE' : '#FFFFFF') + ';color:' + (cfg.scope === p[0] ? '#0369A1' : '#64748B') + ';">' + p[1] + '</button>').join('') +
      '</div><button type="button" id="aq-btn-reset" style="padding:2px 8px;border-radius:8px;border:1px solid #FCA5A5;background:#FEF2F2;color:#DC2626;font-size:11px;font-weight:bold;cursor:pointer;">🔄 ' + t('重置次數', '重置次数', 'Reset') + '</button></div>';

    row.insertAdjacentElement('afterend', sub);
    sub.querySelectorAll('[data-aq-key]').forEach(b => { b.onclick = () => { saveCfg({ [b.dataset.aqKey]: Number(b.dataset.aqVal) }); sub.remove(); injectSubSettings(); syncButtonsState(); }; });
    sub.querySelectorAll('[data-aq-scope]').forEach(b => { b.onclick = () => { saveCfg({ scope: b.dataset.aqScope }); sub.remove(); injectSubSettings(); syncButtonsState(); }; });
    sub.querySelector('#aq-btn-reset').onclick = () => { const u = getUsage(); delete u[getBucketKey()]; saveUsage(u); syncButtonsState(); if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('🔄 已重置當前練習次數！', '🔄 已重置当前练习次数！', '🔄 Reset!')); };
  }

  if (!window.__aqBound) {
    window.__aqBound = true;
    window.addEventListener('reading:quiz-completed', (e) => {
      const det = e && e.detail ? e.detail : null;
      const isAllCorrect = det && typeof det.total === 'number' && det.total > 0 && det.rightCount === det.total;
      if (isAllCorrect) {
        addCount('quiz');
        setTimeout(syncButtonsState, 30);
      } else if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('💪 差一點就全部答對啦！再挑戰一次吧（全對才算通過）', '💪 差一点就全部答对啦！再挑战一次吧（全对才算通过）', '💪 Almost! Get 100% right to pass!'));
      }
    });
    window.addEventListener('reading:quiz-closed', () => {
      setTimeout(syncButtonsState, 20);
    });
  }

  const bodyObs = new MutationObserver(() => {
    if (!isMounted) return;
    const cfg = getCfg(), cnt = getCounts();
    const quizBtn = document.getElementById('btn-story-quiz');
    if (quizBtn && !document.getElementById('quiz-exam-dock') && cfg.quizLimit > 0 && cnt.quiz >= cfg.quizLimit) {
      if (!quizBtn.textContent.includes('✅')) syncButtonsState();
    }
    const readBtn = document.getElementById('btn-read-along');
    if (readBtn && !(typeof isReadingAlong !== 'undefined' && isReadingAlong) && cfg.readLimit > 0 && cnt.read >= cfg.readLimit) {
      if (readBtn.dataset.quotaDone !== '1') syncButtonsState();
    }
  });
  bodyObs.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('click', (e) => {
    if (!isMounted) return;
    const cfg = getCfg(), cnt = getCounts();

    const readBtn = e.target.closest('#btn-read-along');
    if (readBtn && !(typeof isReadingAlong !== 'undefined' && isReadingAlong) && cfg.readLimit > 0 && cnt.read >= cfg.readLimit) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 本項「自己讀」已完成（' + cnt.read + '/' + cfg.readLimit + '），真棒！', '✅ 本项「自己读」已完成（' + cnt.read + '/' + cfg.readLimit + '），真棒！', '✅ Read Along completed!'));
      return;
    }

    const quizBtn = e.target.closest('#btn-story-quiz');
    if (quizBtn && !document.getElementById('quiz-exam-dock') && cfg.quizLimit > 0 && cnt.quiz >= cfg.quizLimit) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (typeof CustomUI !== 'undefined') CustomUI.showToast(t('✅ 本項「測驗」已完成（' + cnt.quiz + '/' + cfg.quizLimit + '），真棒！', '✅ 本项「测验」已完成（' + cnt.quiz + '/' + cfg.quizLimit + '），真棒！', '✅ Quiz completed!'));
    }
  }, true);

  return {
    mount: () => {
      isMounted = true;
      injectSubSettings();
      syncButtonsState();
    },
    unmount: () => {
      isMounted = false;
      const sub = document.getElementById('attempt-quota-subopt');
      if (sub) sub.remove();
      ['btn-read-along', 'btn-story-quiz'].forEach(id => {
        const el = document.getElementById(id);
        if (el && el.dataset.quotaDone) { delete el.dataset.quotaDone; el.style.background = ''; el.style.color = ''; el.style.borderColor = ''; }
      });
    },
    onSettingsRender: () => { injectSubSettings(); },
    onStoryOpen: () => { setTimeout(syncButtonsState, 80); },
    onLangChange: () => { setTimeout(syncButtonsState, 80); },
    onStoryComplete: () => { if (typeof isReadingAlong !== 'undefined' && isReadingAlong) addCount('read'); }
  };
})());
