PluginManager.define('leaderboard', (() => {
  const BTN_ID = 'btn-open-leaderboard';
  const MODAL_ID = 'modal-leaderboard';
  const PROG_KEY = 'reading_story_prog_done_v1';
  const QUIZ_KEY = 'reading_quiz_records_v1';

  function getProgMap() {
    try { return JSON.parse(localStorage.getItem(PROG_KEY) || '{}'); } catch (e) { return {}; }
  }

  function getQuizRecords() {
    try { return JSON.parse(localStorage.getItem(QUIZ_KEY) || '[]'); } catch (e) { return []; }
  }

  function getMemberUnlockedStats(memberId) {
    const map = getProgMap();
    const voiceLabels = { hk: '粵語', tw: '國語', cn: '普通話', en: 'English' };
    let totalPassed = 0;
    const byVoice = [];

    Object.keys(voiceLabels).forEach(vId => {
      const bucket = map[memberId + '__' + vId];
      const passedArr = bucket && Array.isArray(bucket.passed) ? Array.from(new Set(bucket.passed)) : [];
      if (passedArr.length > 0) {
        totalPassed += passedArr.length;
        byVoice.push({ vId, label: voiceLabels[vId], count: passedArr.length });
      }
    });

    // 兼容早期未分語音的舊版進度鍵
    if (totalPassed === 0 && map[memberId] && Array.isArray(map[memberId].passed)) {
      totalPassed = Array.from(new Set(map[memberId].passed)).length;
    }

    return { totalPassed, byVoice };
  }

  function getTexts(lang) {
    if (lang === 'en') return {
      btn: '🏆 Rank',
      title: '🏆 Story Unlock Leaderboard',
      rule: 'Ranked by total stories cleared & unlocked across all voices',
      unit: 'Stories',
      rec: 'Rec',
      quiz: 'Quiz',
      close: '✅ Close',
      empty: 'No learners yet',
      noneYet: '0 cleared yet'
    };
    if (lang === 'cn') return {
      btn: '🏆 排行榜',
      title: '🏆 故事闯关解锁排行榜',
      rule: '按已通关解锁的故事总数量排名（含各语音版本累计）',
      unit: '篇',
      rec: '录音',
      quiz: '测验',
      close: '✅ 关闭',
      empty: '暂无家庭成员',
      noneYet: '暂未通关故事'
    };
    return {
      btn: '🏆 排行榜',
      title: '🏆 故事闖關解鎖排行榜',
      rule: '按已通關解鎖的故事總數量排名（含各語音版本累計）',
      unit: '篇',
      rec: '錄音',
      quiz: '測驗',
      close: '✅ 關閉',
      empty: '暫無家庭成員',
      noneYet: '暫未通關故事'
    };
  }

  async function renderModal(ctx) {
    let modal = document.getElementById(MODAL_ID);
    const lang = ctx.getLangKey();
    const txt = getTexts(lang);

    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'modal-backdrop hidden';
      modal.onclick = (e) => { if (e.target === modal) modal.classList.add('hidden'); };
      document.body.appendChild(modal);
    }

    const allMembers = typeof FamilyManager !== 'undefined' ? FamilyManager.getMembers() : [];
    const learners = allMembers.filter(m => !m.canTutor);
    const members = learners.length > 0 ? learners : allMembers;
    const recs = typeof ParentVoice !== 'undefined' ? await ParentVoice.getAllRecordings() : [];
    const quizList = getQuizRecords();

    const rows = members.map((m) => {
      const dispName = FamilyManager.getDisplayName ? FamilyManager.getDisplayName(m) : m.name;
      const unlockInfo = getMemberUnlockedStats(m.id);
      const recCount = recs.filter(r => r.memberId === m.id || r.label === m.name || r.label === dispName || (r.label && r.label.includes(dispName))).length;
      const myQuizzes = quizList.filter(q => q.learnerId === m.id);
      const quizCount = myQuizzes.length;
      const avgQuiz = quizCount > 0 ? Math.round(myQuizzes.reduce((s, q) => s + (q.score || 0), 0) / quizCount) : 0;

      return {
        m,
        dispName,
        unlockedCount: unlockInfo.totalPassed,
        byVoice: unlockInfo.byVoice,
        recCount,
        quizCount,
        avgQuiz
      };
    }).sort((a, b) => b.unlockedCount - a.unlockedCount || b.avgQuiz - a.avgQuiz || b.quizCount - a.quizCount || b.recCount - a.recCount);

    const maxUnlocked = Math.max(1, ...rows.map(r => r.unlockedCount));
    const medals = ['🥇', '🥈', '🥉'];

    const listHtml = rows.length ? rows.map((r, idx) => {
      const badge = medals[idx] || ('#' + (idx + 1));
      const pct = Math.min(100, Math.round((r.unlockedCount / maxUnlocked) * 100));
      const isTop = idx === 0 && r.unlockedCount > 0;
      const voiceDetail = r.byVoice.length > 0
        ? r.byVoice.map(v => '<span style="background:#FEF3C7;color:#92400E;padding:1px 7px;border-radius:99px;font-weight:bold;">🗣️ ' + v.label + ' ' + v.count + '</span>').join(' ')
        : '<span>' + txt.noneYet + '</span>';
      const extraStats = [
        r.recCount > 0 ? ('<span>🎤 ' + txt.rec + ': <b>' + r.recCount + '</b></span>') : '',
        r.quizCount > 0 ? ('<span>📝 ' + txt.quiz + ': <b>' + r.quizCount + '</b> (' + r.avgQuiz + '分)</span>') : ''
      ].filter(Boolean).join('');

      return '<div style="background:' + (isTop ? '#FFFBEB' : '#F8FAFC') + ';border:2px solid ' + (isTop ? '#F59E0B' : '#E2E8F0') + ';border-radius:16px;padding:12px 14px;margin-bottom:8px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
            '<span style="font-size:20px;flex-shrink:0;">' + badge + '</span>' +
            '<span style="font-size:20px;flex-shrink:0;">' + r.m.avatar + '</span>' +
            '<span style="font-size:16px;font-weight:900;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r.dispName + '</span>' +
          '</div>' +
          '<span style="font-size:17px;font-weight:900;color:#D97706;flex-shrink:0;">🔓 ' + r.unlockedCount + ' ' + txt.unit + '</span>' +
        '</div>' +
        '<div style="height:8px;background:#E2E8F0;border-radius:99px;overflow:hidden;margin-bottom:8px;">' +
          '<div style="width:' + pct + '%;height:100%;background:' + (isTop ? 'linear-gradient(90deg,#F59E0B,#EA580C)' : '#38BDF8') + ';border-radius:99px;transition:width 0.4s ease;"></div>' +
        '</div>' +
        '<div style="font-size:12px;color:#64748B;display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
          voiceDetail +
          extraStats +
        '</div>' +
      '</div>';
    }).join('') : '<p style="text-align:center;color:#64748B;padding:20px 0;">' + txt.empty + '</p>';

    modal.innerHTML = '<div class="modal-card" style="max-width:480px;max-height:84vh;display:flex;flex-direction:column;text-align:left;">' +
      '<div class="manager-header-bar"><h3 style="margin:0;">' + txt.title + '</h3><button type="button" class="btn-close-circle" onclick="document.getElementById(\'' + MODAL_ID + '\').classList.add(\'hidden\')">✕</button></div>' +
      '<div style="font-size:12px;color:#0369A1;background:#F0F9FF;padding:6px 10px;border-radius:10px;margin-bottom:10px;text-align:center;font-weight:bold;">' + txt.rule + '</div>' +
      '<div style="overflow-y:auto;flex:1;padding-right:2px;">' + listHtml + '</div>' +
      '<button type="button" class="btn-manager-bottom-close" onclick="document.getElementById(\'' + MODAL_ID + '\').classList.add(\'hidden\')">' + txt.close + '</button>' +
    '</div>';
    modal.classList.remove('hidden');
  }

  function syncButton(ctx) {
    const lang = ctx.getLangKey();
    const txt = getTexts(lang);
    let btn = document.getElementById(BTN_ID);
    if (!btn) {
      const anchor = document.getElementById('btn-open-manager') || document.getElementById('btn-open-settings');
      if (!anchor) return;
      btn = document.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.className = 'btn-speed';
      Object.assign(btn.style, { borderColor: '#F59E0B', background: '#FFFBEB', color: '#B45309', fontWeight: '800' });
      btn.onclick = () => renderModal(ctx);
      anchor.parentNode.insertBefore(btn, anchor);
    }
    btn.textContent = txt.btn;
  }

  return {
    mount: (ctx) => syncButton(ctx),
    unmount: () => {
      document.getElementById(BTN_ID)?.remove();
      document.getElementById(MODAL_ID)?.remove();
    },
    onLangChange: (payload, ctx) => syncButton(ctx)
  };
})());
