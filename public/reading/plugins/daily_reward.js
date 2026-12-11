PluginManager.define('daily_reward', (() => {
  'use strict';

  const CFG_KEY = 'reading_daily_reward_cfg_v1';
  const STATE_KEY = 'reading_daily_reward_state_v1';
  const DONE_KEY = 'reading_story_prog_done_v1';

  let isMounted = false;
  let modalOpen = false;

  function getCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
      return {
        targetNew: Math.max(1, parseInt(raw.targetNew ?? 5, 10) || 5),
        targetReview: Math.max(0, parseInt(raw.targetReview ?? 3, 10) || 3),
      };
    } catch {
      return { targetNew: 5, targetReview: 3 };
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

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let r = Math.imul(a ^ (a >>> 15), 1 | a);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pickDeterministicUnique(pool, count, seedStr) {
    const uniquePool = Array.from(new Set(pool));
    if (count <= 0 || uniquePool.length === 0) return [];
    const rng = mulberry32(hashSeed(seedStr));
    const arr = uniquePool.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr.slice(0, Math.min(count, arr.length));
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

  function getStoryTitle(sid) {
    const lang = getLang();
    const list = Array.isArray(window.allStories) ? window.allStories : [];
    const found = list.find((s) => s.id === sid);
    if (found && found.titles) {
      return found.titles[lang] || found.titles.hk || found.titles.cn || found.titles.en || sid;
    }
    return sid;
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
        reviewAssigned: [],
        reviewDone: [],
        rewarded: false,
        rewardedAt: null,
      };
      all[uid].days[day] = rec;
    }

    const histAll = getHistoricalPassedIds(uid);
    const oldCandidates = histAll.filter((id) => !rec.newPassed.includes(id));

    const existingValid = (rec.reviewAssigned || []).filter((id) => oldCandidates.includes(id));
    if (existingValid.length < cfg.targetReview && oldCandidates.length > existingValid.length) {
      const remainingPool = oldCandidates.filter((id) => !existingValid.includes(id));
      const extraNeeded = cfg.targetReview - existingValid.length;
      const picked = pickDeterministicUnique(remainingPool, extraNeeded, `${day}__${uid}__${existingValid.length}`);
      rec.reviewAssigned = existingValid.concat(picked);
      saveAllState(all);
    } else if (existingValid.length > cfg.targetReview) {
      rec.reviewAssigned = existingValid.slice(0, cfg.targetReview);
      saveAllState(all);
    }

    return { uid, day, cfg, all, rec, totalRewards: all[uid].totalRewards || 0 };
  }

  function isTodayCompleted(rec, cfg) {
    const newOk = rec.newPassed.length >= cfg.targetNew;
    const reqReview = rec.reviewAssigned.length;
    const revOk = rec.reviewDone.length >= reqReview;
    return newOk && revOk;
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
          ${t('你已經完成了今天所有新故事通關與舊故事複習任務！', '你已经完成了今天所有新故事通关与旧故事复习任务！', 'You finished all new stories and review stories for today!')}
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

  
  let syncTimer = null;

  function syncWithLatestProgress() {
    if (!isMounted) return;
    const { uid, cfg, all, rec } = getTodayRecord();
    const currentPassed = getHistoricalPassedIds(uid);
    if (currentPassed.length === 0) {
      renderFloatingPill();
      return;
    }

    // 記錄當日首次快照基準線（昨日及更早之前就已通關的故事），避免把舊故事誤算成今天新通過的
    if (!Array.isArray(rec.baselinePassed)) {
      rec.baselinePassed = currentPassed.filter((id) => !rec.newPassed.includes(id));
      saveAllState(all);
    }

    let changed = false;
    for (const sid of currentPassed) {
      if (rec.reviewAssigned.includes(sid)) {
        if (!rec.reviewDone.includes(sid)) {
          rec.reviewDone.push(sid);
          changed = true;
        }
      } else if (!rec.baselinePassed.includes(sid) && !rec.newPassed.includes(sid)) {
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
    }
  }

  function handleProgressEvent(e) {
    if (!isMounted) return;
    const detail = e?.detail || {};
    const sid = detail.sid || detail.storyId || (window.currentStory && window.currentStory.id);
    if (!sid) return;
    const passed = Boolean(detail.passed) || (window.StoryProgression && typeof window.StoryProgression.isStoryPassed === 'function' && window.StoryProgression.isStoryPassed(sid));
    if (!passed) return;

    const { cfg, all, rec } = getTodayRecord();
    let changed = false;

    if (rec.reviewAssigned.includes(sid)) {
      if (!rec.reviewDone.includes(sid)) {
        rec.reviewDone.push(sid);
        changed = true;
      }
    } else {
      if (!rec.newPassed.includes(sid)) {
        rec.newPassed.push(sid);
        changed = true;
      }
    }

    if (changed) {
      if (!rec.rewarded && isTodayCompleted(rec, cfg)) {
        rec.rewarded = true;
        rec.rewardedAt = Date.now();
        all[getCurUid()].totalRewards = (all[getCurUid()].totalRewards || 0) + 1;
        saveAllState(all);
        renderFloatingPill();
        if (modalOpen) renderTaskModal();
        showCelebrationModal(all[getCurUid()].totalRewards);
        return;
      }
      saveAllState(all);
      renderFloatingPill();
      if (modalOpen) renderTaskModal();
    }
  }

  function markStoryReviewedIfAssigned(sid) {
    if (!isMounted || !sid) return;
    const { cfg, all, rec } = getTodayRecord();
    if (!rec.reviewAssigned.includes(sid) || rec.reviewDone.includes(sid)) return;
    rec.reviewDone.push(sid);
    if (!rec.rewarded && isTodayCompleted(rec, cfg)) {
      rec.rewarded = true;
      rec.rewardedAt = Date.now();
      all[getCurUid()].totalRewards = (all[getCurUid()].totalRewards || 0) + 1;
      saveAllState(all);
      renderFloatingPill();
      if (modalOpen) renderTaskModal();
      showCelebrationModal(all[getCurUid()].totalRewards);
      return;
    }
    saveAllState(all);
    renderFloatingPill();
    if (modalOpen) renderTaskModal();
    if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
      CustomUI.showToast(t('✅ 已完成一篇指定舊故事複習！', '✅ 已完成一篇指定旧故事复习！', '✅ Assigned review story completed!'));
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
      } else if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
        CustomUI.showToast(t('📖 請在目錄點擊該故事開始複習', '📖 请在目录点击该故事开始复习', '📖 Click the story in catalog to review'));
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
    const reqRev = rec.reviewAssigned.length;
    const revDone = rec.reviewDone.length;

    const overlay = document.createElement('div');
    overlay.id = 'daily-reward-modal';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.48);z-index:10001;display:flex;align-items:center;justify-content:center;padding:16px;';

    const reviewListHtml = reqRev === 0
      ? `<div style="padding:10px;border-radius:10px;background:#F8FAFC;color:#64748B;font-size:13px;text-align:center;">
          ${cfg.targetReview === 0
            ? t('目前設定為無需複習舊故事 (M=0)', '目前设定为无需复习旧故事 (M=0)', 'No review stories required (M=0)')
            : t('尚無歷史已通關的舊故事，先去通關幾篇新故事吧！', '尚无历史已通关的旧故事，先去通关几篇新故事吧！', 'No past stories yet. Pass some new stories first!')}
        </div>`
      : rec.reviewAssigned.map((sid) => {
          const done = rec.reviewDone.includes(sid);
          const title = getStoryTitle(sid);
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:10px;border:1px solid ${done ? '#86EFAC' : '#E2E8F0'};background:${done ? '#F0FDF4' : '#FFF'};">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span style="font-size:16px;">${done ? '✅' : '📖'}</span>
                <span style="font-size:13px;font-weight:700;color:${done ? '#15803D' : '#1E293B'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${title}</span>
              </div>
              <button type="button" data-open-sid="${sid}" style="padding:4px 10px;border-radius:8px;border:1px solid ${done ? '#BBF7D0' : '#FDE68A'};background:${done ? '#DCFCE7' : '#FFFBEB'};color:${done ? '#15803D' : '#B45309'};font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;">
                ${done ? t('已複習', '已复习', 'Reviewed') : t('去複習 →', '去复习 →', 'Review →')}
              </button>
            </div>
          `;
        }).join('');

    overlay.innerHTML = `
      <div style="background:#FFF;border-radius:18px;max-width:440px;width:100%;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.22);">
        <div style="padding:14px 18px;background:linear-gradient(135deg,#FFFBEB,#FEF3C7);border-bottom:1px solid #FDE68A;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <strong style="font-size:16px;color:#92400E;">🎁 ${t('今日學習獎勵任務', '今日学习奖励任务', 'Daily Reward Quests')}</strong>
            <div style="font-size:12px;color:#B45309;margin-top:2px;">⭐ ${t(`累計已獲得 ${totalRewards} 次獎勵`, `累计已获得 ${totalRewards} 次奖励`, `Total Rewards Earned: ${totalRewards}`)}</div>
          </div>
          <button id="drCloseModal" type="button" style="border:none;background:#FDE68A;color:#92400E;border-radius:8px;padding:5px 10px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div style="padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:14px;">
          <div style="padding:12px;border-radius:12px;border:1px solid ${newDone >= cfg.targetNew ? '#86EFAC' : '#E2E8F0'};background:${newDone >= cfg.targetNew ? '#F0FDF4' : '#F8FAFC'};">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:14px;color:#0F172A;">🚀 ${t(`任務 1：通過 ${cfg.targetNew} 關新故事`, `任务 1：通过 ${cfg.targetNew} 关新故事`, `Quest 1: Pass ${cfg.targetNew} New Stories`)}</strong>
              <span style="font-size:13px;font-weight:800;color:${newDone >= cfg.targetNew ? '#16A34A' : '#D97706'};">${Math.min(newDone, cfg.targetNew)} / ${cfg.targetNew}</span>
            </div>
            <div style="height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden;">
              <div style="height:100%;width:${Math.min(100, Math.round((newDone / Math.max(1, cfg.targetNew)) * 100))}%;background:${newDone >= cfg.targetNew ? '#16A34A' : '#F59E0B'};transition:width .3s;"></div>
            </div>
            ${rec.newPassed.length > 0 ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:4px;">${rec.newPassed.map(id => `<span style="font-size:11px;padding:2px 8px;border-radius:99px;background:#DCFCE7;color:#15803D;font-weight:700;">✅ ${getStoryTitle(id)}</span>`).join('')}</div>` : ''}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:14px;color:#0F172A;">🔄 ${t(`任務 2：複習 ${reqRev} 篇今日指定舊故事`, `任务 2：复习 ${reqRev} 篇今日指定旧故事`, `Quest 2: Review ${reqRev} Assigned Past Stories`)}</strong>
              <span style="font-size:13px;font-weight:800;color:${revDone >= reqRev ? '#16A34A' : '#D97706'};">${revDone} / ${reqRev}</span>
            </div>
            <div style="font-size:12px;color:#64748B;">${t('每日從已學故事中隨機指定，每天不重複：', '每日从已学故事中随机指定，每天不重复：', 'Randomly picked from your past stories each day:')}</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${reviewListHtml}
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

  function renderFloatingPill() {
    let pill = document.getElementById('daily-reward-pill');
    if (!isMounted) {
      if (pill) pill.remove();
      return;
    }
    const { cfg, rec } = getTodayRecord();
    const newDone = Math.min(rec.newPassed.length, cfg.targetNew);
    const reqRev = rec.reviewAssigned.length;
    const revDone = Math.min(rec.reviewDone.length, reqRev);
    const doneAll = rec.rewarded || isTodayCompleted(rec, cfg);

    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'daily-reward-pill';
      pill.type = 'button';
      pill.style.cssText = 'position:fixed;right:14px;bottom:16px;z-index:9990;display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,0.16);transition:transform .15s;';
      pill.addEventListener('click', renderTaskModal);
      document.body.appendChild(pill);
    }

    if (doneAll) {
      pill.style.background = 'linear-gradient(135deg,#16A34A,#15803D)';
      pill.style.color = '#FFF';
      pill.style.border = '2px solid #86EFAC';
      pill.innerHTML = `🏆 ${t('今日獎勵已達成', '今日奖励已达成', 'Daily Reward Done')}`;
    } else {
      pill.style.background = 'linear-gradient(135deg,#FFFBEB,#FEF3C7)';
      pill.style.color = '#92400E';
      pill.style.border = '2px solid #F59E0B';
      pill.innerHTML = `🎁 ${t('每日獎勵', '每日奖励', 'Daily')} · ${t('新', '新', 'New')} ${newDone}/${cfg.targetNew} · ${t('複習', '复习', 'Rev')} ${revDone}/${reqRev}`;
    }
  }

  function renderSettings(container) {
    const cfg = getCfg();
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:8px 0;font-size:13px;';
    wrap.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span>${t('每日新通關目標 (N 關)', '每日新通关目标 (N 关)', 'Daily New Stories Goal (N)')}</span>
        <input type="number" min="1" max="50" value="${cfg.targetNew}" data-k="targetNew" style="width:64px;padding:4px 6px;border-radius:6px;border:1px solid #cbd5e1;text-align:center;">
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <span>${t('每日隨機複習舊故事 (M 篇)', '每日随机复习旧故事 (M 篇)', 'Daily Random Review Stories (M)')}</span>
        <input type="number" min="0" max="30" value="${cfg.targetReview}" data-k="targetReview" style="width:64px;padding:4px 6px;border-radius:6px;border:1px solid #cbd5e1;text-align:center;">
      </div>
    `;
    wrap.querySelectorAll('input').forEach((el) => {
      el.addEventListener('change', () => {
        const k = el.getAttribute('data-k');
        const minVal = k === 'targetNew' ? 1 : 0;
        const val = Math.max(minVal, parseInt(el.value || String(minVal), 10) || minVal);
        el.value = String(val);
        saveCfg({ [k]: val });
        renderFloatingPill();
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 每日獎勵目標設定已儲存', '✅ 每日奖励目标设定已储存', '✅ Daily reward goals saved'));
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
    window.addEventListener('reading:quiz-passed', (e) => {
      const sid = e?.detail?.storyId || e?.detail?.sid || (window.currentStory && window.currentStory.id);
      if (sid) setTimeout(() => handleProgressEvent({ detail: { sid } }), 100);
    });
    window.addEventListener('reading:member-changed', renderFloatingPill);
    window.addEventListener('reading:quiz-completed', (e) => {
      const det = e?.detail || {};
      const st = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      const sid = det.storyId || (st && st.id);
      if (sid && typeof det.total === 'number' && det.total > 0 && det.rightCount === det.total) {
        setTimeout(() => handleProgressEvent({ detail: { sid, storyId: sid } }), 80);
      }
    });
    window.addEventListener('reading:steps-changed', renderFloatingPill);
    syncWithLatestProgress();
    renderFloatingPill();
    injectSettingsUI();
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(syncWithLatestProgress, 800);
  }

  function unmount() {
    isMounted = false;
    window.removeEventListener('reading:progress-updated', handleProgressEvent);
    window.removeEventListener('reading:steps-changed', renderFloatingPill);
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    closeTaskModal();
    const sub = document.getElementById('daily-reward-subopt'); if (sub) sub.remove();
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
      renderFloatingPill();
    },
    onLangChange: () => {
      renderFloatingPill();
      if (modalOpen) renderTaskModal();
    },
    onStoryComplete: () => {
      const st = window.currentStory || (typeof currentStory !== 'undefined' ? currentStory : null);
      if (st && st.id) markStoryReviewedIfAssigned(st.id);
    },
  };
})());
