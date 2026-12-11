PluginManager.define('daily_reward', (() => {
  'use strict';

  const CFG_KEY = 'reading_daily_reward_cfg_v1';
  const STATE_KEY = 'reading_daily_reward_state_v1';
  const DONE_KEY = 'reading_story_prog_done_v1';

  let isMounted = false;
  let modalOpen = false;
  let syncTimer = null;

  function getCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return {
        targetNew: Math.max(1, parseInt(raw.targetNew ?? 5, 10) || 5),
      };
    } catch {
      return { targetNew: 5 };
    }
  }

  function saveCfg(patch) {
    const next = Object.assign(getCfg(), patch);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(next)); } catch {}
    return next;
  }

  function getAllState() {
    try { return JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch { return {}; }
  }

  function saveAllState(st) {
    try { localStorage.setItem(STATE_KEY, JSON.stringify(st)); } catch {}
  }

  const getCurVoiceId = () =>
    (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && VOICE_PREFS.at(voiceIdx))
      ? VOICE_PREFS.at(voiceIdx).id
      : 'hk';

  const getBaseUid = () =>
    (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

  const getCurUid = () => getBaseUid() + '__' + getCurVoiceId();

  const getLang = () => {
    const vId = getCurVoiceId();
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    return (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
  };

  const t = (hk, cn, en) => {
    const l = getLang();
    return l === 'en' ? en : (l === 'cn' ? cn : hk);
  };

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getHistoricalPassedIds(uid) {
    const passedSet = new Set();
    try {
      const doneAll = JSON.parse(localStorage.getItem(DONE_KEY) || '{}');
      const prog = doneAll[uid];
      if (prog && Array.isArray(prog.passed)) {
        prog.passed.forEach((id) => passedSet.add(id));
      }
      if (window.StoryProgression && typeof window.StoryProgression.isStoryPassed === 'function' && Array.isArray(window.allStories)) {
        window.allStories.forEach((st) => {
          if (st && st.id && window.StoryProgression.isStoryPassed(st.id)) {
            passedSet.add(st.id);
          }
        });
      }
    } catch {}
    return Array.from(passedSet);
  }

  function getStoryInfo(sid) {
    const lang = getLang();
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const found = list.find((s) => s.id === sid);
    if (found) {
      const title = (found.titles && (found.titles[lang] || found.titles.hk || found.titles.tw || found.titles.cn || found.titles.en)) || found.title || sid;
      return { title, level: found.level || '' };
    }
    const domCard = document.querySelector(`.story-card[data-sid="${sid}"] .story-title, .story-card[data-sid="${sid}"] h3`);
    if (domCard && domCard.textContent.trim()) {
      return { title: domCard.textContent.trim(), level: '' };
    }
    return { title: sid, level: '' };
  }

  function getTodayRecord() {
    const uid = getCurUid();
    const day = todayStr();
    const cfg = getCfg();
    const all = getAllState();
    if (!all[uid]) all[uid] = { days: {}, totalRewards: 0 };
    if (!all[uid].days) all[uid].days = {};

    let rec = all[uid].days[day];
    if (!rec) {
      rec = {
        newPassed: [],
        baselinePassed: null,
        rewarded: false,
        rewardedAt: null,
      };
      all[uid].days[day] = rec;
    }

    return { uid, day, cfg, all, rec, totalRewards: all[uid].totalRewards || 0 };
  }

  function isTodayCompleted(rec, cfg) {
    return rec.newPassed.length >= cfg.targetNew;
  }

  function showCelebrationModal(totalRewards) {
    const old = document.getElementById('daily-reward-celebrate');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'daily-reward-celebrate';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.55);z-index:10002;display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `
      <div style="background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border:3px solid #F59E0B;border-radius:22px;max-width:380px;width:100%;padding:24px 20px;text-align:center;box-shadow:0 20px 50px rgba(245,158,11,0.35);">
        <div style="font-size:56px;line-height:1.1;margin-bottom:8px;">🏆🎉</div>
        <h3 style="margin:0 0 8px;font-size:20px;color:#92400E;">${t('太棒了！獲得今日獎勵！', '太棒了！获得今日奖励！', 'Awesome! Daily Reward Unlocked!')}</h3>
        <p style="margin:0 0 14px;font-size:14px;color:#78350F;line-height:1.5;">
          ${t('你已經完成了今天所有故事通關任務！', '你已经完成了今天所有故事通关任务！', 'You finished all story goals for today!')}
        </p>
        <div style="display:inline-block;padding:6px 16px;border-radius:99px;background:#F59E0B;color:#FFF;font-weight:800;font-size:14px;margin-bottom:16px;">
          ⭐ ${t(`累計獲得 ${totalRewards} 次每日大獎`, `累计获得 ${totalRewards} 次每日大奖`, `Total Daily Rewards: ${totalRewards}`)}
        </div>
        <div>
          <button id="drCloseCelebrate" type="button" style="padding:10px 28px;border-radius:12px;border:none;background:#D97706;color:#FFF;font-size:15px;font-weight:800;cursor:pointer;box-shadow:0 4px 12px rgba(217,119,6,0.3);">
            ${t('開心收下 ✨', '开心收下 ✨', 'Claim Reward ✨')}
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#drCloseCelebrate')?.addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  }

  function syncWithLatestProgress() {
    if (!isMounted) return;
    const { uid, cfg, all, rec } = getTodayRecord();
    const currentPassed = getHistoricalPassedIds(uid);

    if (!Array.isArray(rec.baselinePassed)) {
      rec.baselinePassed = currentPassed.filter((id) => !rec.newPassed.includes(id));
      saveAllState(all);
    }

    let changed = false;
    for (const sid of currentPassed) {
      if (!rec.baselinePassed.includes(sid) && !rec.newPassed.includes(sid)) {
        rec.newPassed.push(sid);
        changed = true;
      }
    }

    if (changed) {
      if (!rec.rewarded && isTodayCompleted(rec, cfg)) {
        rec.rewarded = true;
        rec.rewardedAt = Date.now();
        all[uid].totalRewards = (all[uid].totalRewards || 0) + 1;
        saveAllState(all);
        renderFloatingPill();
        if (modalOpen) renderTaskModal();
        showCelebrationModal(all[uid].totalRewards);
        return;
      }
      saveAllState(all);
      renderFloatingPill();
      if (modalOpen) renderTaskModal();
    } else {
      renderFloatingPill();
    }
  }

  function handleProgressEvent(e) {
    if (!isMounted) return;
    const detail = e?.detail || {};
    const sid = detail.sid || detail.storyId || (window.currentStory && window.currentStory.id);
    if (!sid) {
      syncWithLatestProgress();
      return;
    }
    const passed = Boolean(detail.passed) || (window.StoryProgression && typeof window.StoryProgression.isStoryPassed === 'function' && window.StoryProgression.isStoryPassed(sid));
    if (!passed) return;

    const { uid, cfg, all, rec } = getTodayRecord();
    if (!Array.isArray(rec.baselinePassed)) {
      rec.baselinePassed = getHistoricalPassedIds(uid).filter((id) => id !== sid && !rec.newPassed.includes(id));
    }
    if (!rec.newPassed.includes(sid)) {
      rec.newPassed.push(sid);
      if (!rec.rewarded && isTodayCompleted(rec, cfg)) {
        rec.rewarded = true;
        rec.rewardedAt = Date.now();
        all[uid].totalRewards = (all[uid].totalRewards || 0) + 1;
        saveAllState(all);
        renderFloatingPill();
        if (modalOpen) renderTaskModal();
        showCelebrationModal(all[uid].totalRewards);
        return;
      }
      saveAllState(all);
      renderFloatingPill();
      if (modalOpen) renderTaskModal();
    }
  }

  function openStoryById(sid) {
    closeTaskModal();
    if (typeof loadStory === 'function') {
      loadStory(sid);
      return;
    }
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const targetStory = list.find((s) => s.id === sid);
    if (targetStory && targetStory.level) {
      const lvlTab = document.querySelector(`#level-tabs .level-tab[data-lvl="${targetStory.level}"]`);
      if (lvlTab && !lvlTab.classList.contains('active') && typeof lvlTab.click === 'function') {
        lvlTab.click();
      }
    }
    setTimeout(() => {
      const card = document.querySelector(`.story-card[data-sid="${sid}"]`);
      if (card && typeof card.click === 'function') {
        card.click();
      }
    }, 80);
  }

  function closeTaskModal() {
    modalOpen = false;
    const el = document.getElementById('daily-reward-modal');
    if (el) el.remove();
  }

  function renderTaskModal() {
    modalOpen = true;
    const old = document.getElementById('daily-reward-modal');
    if (old) old.remove();

    const { cfg, rec, totalRewards } = getTodayRecord();
    const newDone = rec.newPassed.length;

    const overlay = document.createElement('div');
    overlay.id = 'daily-reward-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.48);z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px;';

    overlay.innerHTML = `
      <div style="background:#FFF;border-radius:18px;max-width:440px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.22);">
        <div style="padding:14px 18px;background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border-bottom:1px solid #FDE68A;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <strong style="font-size:16px;color:#92400E;">🎁 ${t('今日學習獎勵任務', '今日学习奖励任务', 'Daily Reward Quest')}</strong>
            <div style="font-size:12px;color:#B45309;margin-top:2px;">⭐ ${t(`累計已獲得 ${totalRewards} 次獎勵`, `累计已获得 ${totalRewards} 次奖励`, `Total Rewards Earned: ${totalRewards}`)}</div>
          </div>
          <button id="drCloseModal" type="button" style="border:none;background:#FDE68A;color:#92400E;border-radius:8px;padding:5px 10px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;">
          <div style="padding:12px;border-radius:12px;border:1px solid ${newDone >= cfg.targetNew ? '#86EFAC' : '#E2E8F0'};background:${newDone >= cfg.targetNew ? '#F0FDF4' : '#F8FAFC'};">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:14px;color:#0F172A;">🚀 ${t(`今日目標：通過 ${cfg.targetNew} 關新故事`, `今日目标：通过 ${cfg.targetNew} 关新故事`, `Daily Goal: Pass ${cfg.targetNew} New Stories`)}</strong>
              <span style="font-size:13px;font-weight:800;color:${newDone >= cfg.targetNew ? '#16A34A' : '#D97706'};">${Math.min(newDone, cfg.targetNew)} / ${cfg.targetNew}</span>
            </div>
            <div style="height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden;">
              <div style="height:100%;width:${Math.min(100, Math.round((newDone / Math.max(1, cfg.targetNew)) * 100))}%;background:${newDone >= cfg.targetNew ? '#16A34A' : '#F59E0B'};transition:width .3s;"></div>
            </div>
            <div style="margin-top:10px;display:flex;flex-direction:column;gap:5px;">
              ${rec.newPassed.length === 0
                ? `<div style="font-size:12px;color:#64748B;">${t('今天還未通過新故事，快去挑戰第一關吧！', '今天还未通过新故事，快去挑战第一关吧！', 'No new stories passed yet today. Start your first one!')}</div>`
                : rec.newPassed.map((id, idx) => {
                    const info = getStoryInfo(id);
                    const lvTag = info.level ? `<span style="font-size:11px;padding:1px 6px;border-radius:6px;background:#E2E8F0;color:#475569;font-weight:700;">Lv.${info.level}</span>` : '';
                    return `
                      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:8px;background:#FFF;border:1px solid #BBF7D0;">
                        <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                          <span style="font-size:14px;">✅</span>
                          <span style="font-size:11px;font-weight:800;color:#16A34A;">#${idx + 1}</span>
                          ${lvTag}
                          <span style="font-size:13px;font-weight:700;color:#15803D;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${info.title}</span>
                        </div>
                        <button type="button" data-open-sid="${id}" style="padding:3px 8px;border-radius:6px;border:1px solid #BBF7D0;background:#F0FDF4;color:#15803D;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">
                          ${t('重溫 →', '重温 →', 'Revisit →')}
                        </button>
                      </div>
                    `;
                  }).join('')}
            </div>
          </div>

          ${rec.rewarded ? `
            <div style="padding:12px;border-radius:12px;background:linear-gradient(135deg,#FEF3C7,#FDE68A);border:1px solid #F59E0B;text-align:center;color:#92400E;font-weight:800;font-size:14px;">
              🏆 ${t('今日獎勵已成功領取！明天再來挑戰吧！', '今日奖励已成功领取！明天再来挑战吧！', 'Today\'s reward claimed! Come back tomorrow!')}
            </div>
          ` : ''}
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    overlay.querySelector('#drCloseModal')?.addEventListener('click', closeTaskModal);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeTaskModal(); });
    overlay.querySelectorAll('button[data-open-sid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-open-sid');
        if (sid) openStoryById(sid);
      });
    });
  }

  const COLLAPSE_KEY = 'reading_daily_reward_collapsed_v1';
  let pillCollapsed = localStorage.getItem(COLLAPSE_KEY) === 'true';

  function setPillCollapsed(val) {
    pillCollapsed = Boolean(val);
    try { localStorage.setItem(COLLAPSE_KEY, pillCollapsed ? 'true' : 'false'); } catch {}
    renderFloatingPill();
  }

  function renderFloatingPill() {
    let wrap = document.getElementById('daily-reward-pill');
    if (!isMounted) {
      if (wrap) wrap.remove();
      return;
    }
    const { cfg, rec } = getTodayRecord();
    const newDone = Math.min(rec.newPassed.length, cfg.targetNew);
    const doneAll = rec.rewarded || isTodayCompleted(rec, cfg);

    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'daily-reward-pill';
      document.body.appendChild(wrap);
    }

    const bgStyle = doneAll
      ? 'background:linear-gradient(135deg,#16A34A,#15803D);color:#FFF;border:2px solid #86EFAC;'
      : 'background:linear-gradient(135deg,#FFFBEB,#FEF3C7);color:#92400E;border:2px solid #F59E0B;';

    if (pillCollapsed) {
      // 隱藏於右側邊緣的小標籤，點擊即可展開
      wrap.style.cssText = 'position:fixed;right:0;bottom:22px;z-index:9990;display:inline-flex;align-items:center;border-radius:999px 0 0 999px;border-right:none !important;box-shadow:-3px 4px 14px rgba(0,0,0,0.16);overflow:hidden;transition:all .2s ease;' + bgStyle;
      wrap.innerHTML = `
        <button type="button" id="dr-pill-expand" title="${t('展開每日獎勵', '展开每日奖励', 'Expand Daily Reward')}" style="border:none;background:transparent;color:inherit;padding:8px 10px 8px 12px;font-size:13px;font-weight:900;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">
          <span style="font-size:14px;opacity:0.85;">‹</span>
          <span>${doneAll ? '🏆' : '🎁'}</span>
          <span>${newDone}/${cfg.targetNew}</span>
        </button>
      `;
      wrap.querySelector('#dr-pill-expand').onclick = (e) => {
        e.stopPropagation();
        setPillCollapsed(false);
      };
    } else {
      // 展開狀態：主體點擊打開任務清單，右側「›」一鍵收合隱藏至側邊
      wrap.style.cssText = 'position:fixed;right:12px;bottom:22px;z-index:9990;display:inline-flex;align-items:center;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,0.16);overflow:hidden;transition:all .2s ease;' + bgStyle;
      const mainLabel = doneAll
        ? `🏆 ${t('今日獎勵已達成', '今日奖励已达成', 'Daily Reward Done')}`
        : `🎁 ${t('每日獎勵', '每日奖励', 'Daily')} · ${t('已過', '已过', 'Passed')} ${newDone}/${cfg.targetNew}`;
      const dividerColor = doneAll ? 'rgba(255,255,255,0.3)' : 'rgba(217,119,6,0.25)';

      wrap.innerHTML = `
        <button type="button" id="dr-pill-main" style="border:none;background:transparent;color:inherit;padding:8px 10px 8px 14px;font-size:13px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
          ${mainLabel}
        </button>
        <button type="button" id="dr-pill-collapse" title="${t('收合至側邊', '收合至侧边', 'Hide to side')}" style="border:none;border-left:1px solid ${dividerColor};background:rgba(0,0,0,0.05);color:inherit;padding:8px 10px 8px 8px;font-size:14px;font-weight:900;cursor:pointer;line-height:1;">
          ›
        </button>
      `;
      wrap.querySelector('#dr-pill-main').onclick = () => renderTaskModal();
      wrap.querySelector('#dr-pill-collapse').onclick = (e) => {
        e.stopPropagation();
        setPillCollapsed(true);
      };
    }
  }

  function renderSettings(container) {
    const cfg = getCfg();
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:4px 0;font-size:13px;';
    wrap.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span style="font-weight:700;color:#78350F;">🚀 ${t('每日新通關目標 (N 關)', '每日新通关目标 (N 关)', 'Daily New Stories Goal (N)')}</span>
        <input type="number" min="1" max="50" value="${cfg.targetNew}" data-k="targetNew" style="width:68px;padding:4px 6px;border-radius:6px;border:1px solid #F59E0B;text-align:center;font-weight:700;">
      </div>
    `;
    wrap.querySelectorAll('input').forEach((el) => {
      el.addEventListener('change', () => {
        const val = Math.max(1, parseInt(el.value || '1', 10) || 1);
        el.value = String(val);
        saveCfg({ targetNew: val });
        renderFloatingPill();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 每日獎勵目標設定已儲存', '✅ 每日奖励目标设定已储存', '✅ Daily reward goal saved'));
        }
      });
    });
    container.appendChild(wrap);
  }

  function injectSettingsUI() {
    const body = document.getElementById('adv-settings-body');
    if (!body || document.getElementById('daily-reward-subopt')) return;
    const btn = body.querySelector("button[onclick*='daily_reward']");
    const row = btn ? btn.closest('.setting-row') : null;
    if (!row) return;

    const sub = document.createElement('div');
    sub.id = 'daily-reward-subopt';
    sub.style.cssText = 'margin:-2px 0 10px 0;padding:10px 12px;border-radius:10px;background:#FFFBEB;border:1px solid #FDE68A;display:flex;flex-direction:column;gap:8px;';
    renderSettings(sub);
    row.insertAdjacentElement('afterend', sub);
  }

  function mount() {
    if (isMounted) return;
    isMounted = true;
    window.addEventListener('reading:progress-updated', handleProgressEvent);
    window.addEventListener('reading:quiz-passed', handleProgressEvent);
    window.addEventListener('reading:member-changed', syncWithLatestProgress);
    syncWithLatestProgress();
    renderFloatingPill();
    injectSettingsUI();
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(syncWithLatestProgress, 800);
  }

  function unmount() {
    isMounted = false;
    window.removeEventListener('reading:progress-updated', handleProgressEvent);
    window.removeEventListener('reading:quiz-passed', handleProgressEvent);
    window.removeEventListener('reading:member-changed', syncWithLatestProgress);
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    closeTaskModal();
    document.getElementById('daily-reward-subopt')?.remove();
    const pill = document.getElementById('daily-reward-pill');
    if (pill) pill.remove();
  }

  const observer = new MutationObserver(() => {
    injectSettingsUI();
    if (isMounted && !document.getElementById('daily-reward-pill')) renderFloatingPill();
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  return {
    mount,
    unmount,
    renderSettings,
    openModal: renderTaskModal,
    onSettingsRender: () => {
      injectSettingsUI();
    },
    onStoryOpen: () => {
      syncWithLatestProgress();
    },
    onLangChange: () => {
      syncWithLatestProgress();
      if (modalOpen) renderTaskModal();
    },
    onStoryComplete: () => {
      syncWithLatestProgress();
    },
  };
})());
