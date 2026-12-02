PluginManager.define('leaderboard', (() => {
  const BTN_ID = 'btn-open-leaderboard';
  const MODAL_ID = 'modal-leaderboard';
  const STATS_KEY = 'reading_listen_stats_v1';
  const QUIZ_KEY = 'reading_quiz_records_v1';

  function getStats() {
    try { return JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch (e) { return {}; }
  }

  function getQuizRecords() {
    try { return JSON.parse(localStorage.getItem(QUIZ_KEY) || '[]'); } catch (e) { return []; }
  }

  function recordListenComplete() {
    if (typeof FamilyManager === 'undefined') return;
    const active = FamilyManager.getActiveMember();
    if (!active) return;
    const stats = getStats();
    stats[active.id] = (stats[active.id] || 0) + 1;
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  }

  function getTexts(lang) {
    if (lang === 'en') return { btn: '🏆 Rank', title: '🏆 Family Reading Leaderboard', rule: 'Rec +10 ⭐ ｜ Story +5 ⭐ ｜ Quiz up to +8 ⭐', rec: 'Rec', read: 'Read', quiz: 'Quiz', pts: '⭐', close: '✅ Close', empty: 'No family members yet' };
    if (lang === 'cn') return { btn: '🏆 排行榜', title: '🏆 家庭阅读排行榜', rule: '录音 +10 ⭐ ｜ 完读 +5 ⭐ ｜ 测验最高 +8 ⭐', rec: '录音', read: '完读', quiz: '测验', pts: '⭐', close: '✅ 关闭', empty: '暂无家庭成员' };
    return { btn: '🏆 排行榜', title: '🏆 家庭閱讀排行榜', rule: '錄音 +10 ⭐ ｜ 完讀 +5 ⭐ ｜ 測驗最高 +8 ⭐', rec: '錄音', read: '完讀', quiz: '測驗', pts: '⭐', close: '✅ 關閉', empty: '暫無家庭成員' };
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
    const listenStats = getStats();
    const quizList = getQuizRecords();

    const rows = members.map((m) => {
      const dispName = FamilyManager.getDisplayName ? FamilyManager.getDisplayName(m) : m.name;
      const recCount = recs.filter(r => r.memberId === m.id || r.label === m.name || r.label === dispName || (r.label && r.label.includes(dispName))).length;
      const readCount = listenStats[m.id] || 0;

      const myQuizzes = quizList.filter(q => q.learnerId === m.id);
      const quizCount = myQuizzes.length;
      const avgQuiz = quizCount > 0 ? Math.round(myQuizzes.reduce((s, q) => s + (q.score || 0), 0) / quizCount) : 0;
      const quizStars = myQuizzes.reduce((sum, q) => {
        if (q.score >= 100) return sum + 8;
        if (q.score >= 80) return sum + 5;
        if (q.score >= 60) return sum + 3;
        return sum + 1;
      }, 0);

      const score = recCount * 10 + readCount * 5 + quizStars;
      return { m, dispName, recCount, readCount, quizCount, avgQuiz, score };
    }).sort((a, b) => b.score - a.score || b.quizCount - a.quizCount || b.recCount - a.recCount);

    const maxScore = Math.max(10, ...rows.map(r => r.score));
    const medals = ['🥇', '🥈', '🥉'];

    const listHtml = rows.length ? rows.map((r, idx) => {
      const badge = medals[idx] || ('#' + (idx + 1));
      const pct = Math.min(100, Math.round((r.score / maxScore) * 100));
      const isTop = idx === 0 && r.score > 0;
      const roleBadge = r.m.canTutor
        ? '<span style="font-size:11px;padding:1px 6px;border-radius:99px;background:#E0F2FE;color:#0369A1;font-weight:bold;">' + (lang === 'en' ? 'Tutor' : '輔導') + '</span>'
        : '<span style="font-size:11px;padding:1px 6px;border-radius:99px;background:#FEF3C7;color:#B45309;font-weight:bold;">' + (lang === 'en' ? 'Learner' : '學習') + '</span>';
      const quizInfo = r.quizCount > 0 ? ('<span>📝 ' + txt.quiz + ': <b>' + r.quizCount + '</b> (' + r.avgQuiz + '分)</span>') : '';

      return '<div style="background:' + (isTop ? '#FFFBEB' : '#F8FAFC') + ';border:2px solid ' + (isTop ? '#F59E0B' : '#E2E8F0') + ';border-radius:16px;padding:12px 14px;margin-bottom:8px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
            '<span style="font-size:20px;flex-shrink:0;">' + badge + '</span>' +
            '<span style="font-size:20px;flex-shrink:0;">' + r.m.avatar + '</span>' +
            '<span style="font-size:16px;font-weight:900;color:#1E293B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + r.dispName + '</span>' +
            roleBadge +
          '</div>' +
          '<span style="font-size:17px;font-weight:900;color:#D97706;flex-shrink:0;">' + r.score + ' ' + txt.pts + '</span>' +
        '</div>' +
        '<div style="height:8px;background:#E2E8F0;border-radius:99px;overflow:hidden;margin-bottom:6px;">' +
          '<div style="width:' + pct + '%;height:100%;background:' + (isTop ? 'linear-gradient(90deg,#F59E0B,#EA580C)' : '#38BDF8') + ';border-radius:99px;transition:width 0.4s ease;"></div>' +
        '</div>' +
        '<div style="font-size:12px;color:#64748B;display:flex;flex-wrap:wrap;gap:10px;">' +
          '<span>🎤 ' + txt.rec + ': <b>' + r.recCount + '</b></span>' +
          '<span>📖 ' + txt.read + ': <b>' + r.readCount + '</b></span>' +
          quizInfo +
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
    onLangChange: (payload, ctx) => syncButton(ctx),
    onStoryComplete: () => recordListenComplete()
  };
})());
