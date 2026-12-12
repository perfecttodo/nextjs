
  // 統一的已練字詞儲存管理器（合併碎片鍵 + 按家庭成員隔離 + 過濾無意義虛詞）
  window.QuizSeenStore = window.QuizSeenStore || (() => {
    const V2_KEY = 'reading_quiz_seen_history_v2';
    const STOP_WORDS = new Set(['的', '了', '和', '也', '時', '时', '就', '在', '是', '有', '這', '这', '那', '著', '着', '過', '过', '呢', '吧', '嗎', '吗', '啊', '呀', '與', '与', '及']);

    const getUid = () => (typeof FamilyManager !== 'undefined' && FamilyManager.getActiveMember)
      ? FamilyManager.getActiveMember().id
      : 'kid_default';

    function loadAll() {
      try { return JSON.parse(localStorage.getItem(V2_KEY) || '{}'); } catch { return {}; }
    }
    function saveAll(data) {
      try { localStorage.setItem(V2_KEY, JSON.stringify(data)); } catch {}
    }

    // 自動將舊版零散 reading_qam_seen_* 與 reading_hw_seen_* 遷移至目前成員名下並清理舊鍵
    function migrateLegacyKeys() {
      try {
        const keysToRemove = [];
        const all = loadAll();
        const uid = getUid();
        if (!all[uid]) all[uid] = { qam: {}, hw: {} };

        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k) continue;
          if (k.startsWith('reading_qam_seen_')) {
            const subKey = k.replace('reading_qam_seen_', '');
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(w => w && !STOP_WORDS.has(String(w).trim()));
              all[uid].qam[subKey] = Array.from(new Set([...(all[uid].qam[subKey] || []), ...cleaned]));
            }
            keysToRemove.push(k);
          } else if (k.startsWith('reading_hw_seen_')) {
            const subKey = k.replace('reading_hw_seen_', '');
            const arr = JSON.parse(localStorage.getItem(k) || '[]');
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(w => w && !STOP_WORDS.has(String(w).trim()));
              all[uid].hw[subKey] = Array.from(new Set([...(all[uid].hw[subKey] || []), ...cleaned]));
            }
            keysToRemove.push(k);
          }
        }
        if (keysToRemove.length > 0) {
          saveAll(all);
          keysToRemove.forEach(k => localStorage.removeItem(k));
        }
      } catch {}
    }

    migrateLegacyKeys();

    return {
      getSeen(category, subKey) {
        const all = loadAll();
        const uid = getUid();
        return (all[uid] && all[uid][category] && Array.isArray(all[uid][category][subKey]))
          ? all[uid][category][subKey]
          : [];
      },
      setSeen(category, subKey, list) {
        const all = loadAll();
        const uid = getUid();
        if (!all[uid]) all[uid] = { qam: {}, hw: {} };
        if (!all[uid][category]) all[uid][category] = {};
        const filtered = (Array.isArray(list) ? list : []).filter(w => w && !STOP_WORDS.has(String(w).trim()));
        all[uid][category][subKey] = Array.from(new Set(filtered));
        saveAll(all);
      },
      clearMemberSeen(uid = getUid()) {
        const all = loadAll();
        delete all[uid];
        saveAll(all);
      },
      isStopWord: (w) => STOP_WORDS.has(String(w || '').trim())
    };
  })();

const PluginManager = (() => {

  // ==================== 測驗母子插件一體化分組卡片（Unified Grouped Card） ====================
  function organizeQuizPluginTree() {
    if (typeof organizeQuizPluginTreeForRewardHub === 'function') organizeQuizPluginTreeForRewardHub();
    const body = document.getElementById('adv-settings-body');
    if (!body) return;

    const parentBtn = body.querySelector("button[onclick*=\"'quiz_exam'\"]");
    const parentRow = parentBtn ? parentBtn.closest('.setting-row') : null;
    if (!parentRow) return;

    const childIds = ['quiz_fill_blank', 'quiz_comprehension', 'handwriting_practice', 'quiz_audio_match', 'quiz_past_words'];
    const childRows = [];
    childIds.forEach(cid => {
      const btn = body.querySelector(`button[onclick*="'${cid}'"]`);
      const r = btn ? btn.closest('.setting-row') : null;
      if (r) childRows.push({ id: cid, row: r, btn });
    });
    if (childRows.length === 0) return;

    const parentOn = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled('quiz_exam') : true;
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    const lang = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    const t = (hk, cn, en) => lang === 'en' ? en : (lang === 'cn' ? cn : hk);

    // 隱藏原始冗餘子插件行與舊子設定框（全部收斂進統一分組卡片）
    childRows.forEach(({ row }) => { row.style.display = 'none'; });
    ['quiz-plugin-subopt', 'hw-plugin-subopt', 'qam-plugin-subopt', 'qpw-plugin-subopt'].forEach(sid => {
      const el = document.getElementById(sid);
      if (el) el.style.display = 'none';
    });

    // 1. 讓總控主行與下方分組列表融為同一張完整的圓角卡片
    parentRow.style.marginBottom = '0';
    parentRow.style.borderBottomLeftRadius = '0';
    parentRow.style.borderBottomRightRadius = '0';
    parentRow.style.borderBottom = 'none';

    let groupBox = document.getElementById('quiz-children-tree-box');
    if (!groupBox) {
      groupBox = document.createElement('div');
      groupBox.id = 'quiz-children-tree-box';
      parentRow.insertAdjacentElement('afterend', groupBox);
    }

    const pStyle = getComputedStyle(parentRow);
    const parentBg = (pStyle.backgroundColor && pStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') ? pStyle.backgroundColor : '#FFFDF7';
    const parentBorder = pStyle.borderColor || '#FDE68A';
    groupBox.style.cssText = [
      'margin: 0 0 12px 0',
      'padding: 2px 14px 6px 14px',
      'background: ' + parentBg,
      'border: 1.5px solid ' + parentBorder,
      'border-top: 1px dashed rgba(217, 119, 6, 0.25)',
      'border-radius: 0 0 14px 14px',
      'opacity: ' + (parentOn ? '1' : '0.55'),
      'pointer-events: ' + (parentOn ? 'auto' : 'none')
    ].join(';');

    const itemsMeta = [
      {
        id: 'quiz_fill_blank',
        title: t('🔤 詞彙填空', '🔤 词汇填空', '🔤 Fill-in Blank'),
        getVal: () => localStorage.getItem('reading_quiz_difficulty_v1') || 'normal',
        setVal: (v) => localStorage.setItem('reading_quiz_difficulty_v1', v),
        opts: [
          { v: 'easy', l: t('3空', '3空', '3W') },
          { v: 'normal', l: t('4空', '4空', '4W') },
          { v: 'hard', l: t('6空', '6空', '6W') }
        ]
      },
      {
        id: 'handwriting_practice',
        title: t('✍️ 筆順寫字', '✍️ 笔顺写字', '✍️ Handwriting'),
        getVal: () => { try { return String(JSON.parse(localStorage.getItem('reading_hw_plugin_cfg_v1') || '{}').wordCount || 3); } catch (e) { return '3'; } },
        setVal: (v) => { try { localStorage.setItem('reading_hw_plugin_cfg_v1', JSON.stringify({ wordCount: Number(v) })); } catch (e) {} },
        opts: [
          { v: '2', l: '2' + t('組', '组', 'G') },
          { v: '3', l: '3' + t('組', '组', 'G') },
          { v: '4', l: '4' + t('組', '组', 'G') }
        ]
      },
      {
        id: 'quiz_audio_match',
        title: t('🎧 聽音辨字詞', '🎧 听音辨字词', '🎧 Audio Match'),
        getVal: () => { try { return String(JSON.parse(localStorage.getItem('reading_qam_cfg_v1') || '{}').qCount || 3); } catch (e) { return '3'; } },
        setVal: (v) => { try { localStorage.setItem('reading_qam_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch (e) {} },
        opts: [
          { v: '3', l: '3' + t('題', '题', 'Q') },
          { v: '5', l: '5' + t('題', '题', 'Q') }
        ]
      },
      {
        id: 'quiz_comprehension',
        title: t('💡 故事理解推理', '💡 故事理解推理', '💡 Story Sense'),
        getVal: () => { try { return String(JSON.parse(localStorage.getItem('reading_qcomp_cfg_v1') || '{}').qCount || 3); } catch (e) { return '3'; } },
        setVal: (v) => { try { localStorage.setItem('reading_qcomp_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch (e) {} },
        opts: [
          { v: '2', l: '2' + t('題', '题', 'Q') },
          { v: '3', l: '3' + t('題', '题', 'Q') },
          { v: '4', l: '4' + t('題', '题', 'Q') }
        ]
      },
      {
        id: 'quiz_past_words',
        title: t('🧠 溫故識字複習', '🧠 温故识字复习', '🧠 Word Review'),
        getVal: () => { try { return String(JSON.parse(localStorage.getItem('reading_qpw_cfg_v1') || '{}').qCount || 5); } catch (e) { return '5'; } },
        setVal: (v) => { try { localStorage.setItem('reading_qpw_cfg_v1', JSON.stringify({ qCount: Number(v) })); } catch (e) {} },
        opts: [
          { v: '3', l: '3' + t('詞', '词', 'W') },
          { v: '5', l: '5' + t('詞', '词', 'W') },
          { v: '8', l: '8' + t('詞', '词', 'W') }
        ]
      }
    ];

    const bankSpeakOn = localStorage.getItem('reading_quiz_bank_speak_v1') !== 'false';

    groupBox.innerHTML = itemsMeta.map((item, idx) => {
      const isOn = PluginManager.isEnabled && PluginManager.isEnabled(item.id);
      const curV = item.getVal();
      const isLast = idx === itemsMeta.length - 1;
      const segHtml = isOn ? (
        '<div style="display:inline-flex;background:rgba(245, 158, 11, 0.12);padding:2px;border-radius:8px;margin-right:8px;">' +
          item.opts.map(o => {
            const active = curV === o.v;
            return '<button type="button" data-grp-opt="' + item.id + ':' + o.v + '" style="border:none;padding:3px 7px;border-radius:6px;font-size:11px;font-weight:800;cursor:pointer;background:' + (active ? '#FFFFFF' : 'transparent') + ';color:' + (active ? '#D97706' : '#64748B') + ';box-shadow:' + (active ? '0 1px 2px rgba(0,0,0,0.08)' : 'none') + ';">' + o.l + '</button>';
          }).join('') +
        '</div>'
      ) : '';

      const hintModeOn = localStorage.getItem('reading_quiz_hint_mode_v1') === 'true';
      const subChildHtml = (item.id === 'quiz_fill_blank' && isOn) ? (
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:5px 2px 8px 16px;border-bottom:' + (isLast ? 'none' : '1px solid rgba(217, 119, 6, 0.14)') + ';gap:8px;">' +
          '<span style="font-size:12px;font-weight:700;color:#92400E;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;"><span style="color:#D97706;font-weight:900;">└─</span> ' + t('🔊 點擊詞庫發音', '🔊 点击词库发音', '🔊 Speak Word Bank') + '</span>' +
          '<button type="button" id="qz-bank-speak-sw" style="width:36px;height:20px;border-radius:99px;border:none;padding:2px;cursor:pointer;background:' + (bankSpeakOn ? '#10B981' : '#CBD5E1') + ';display:inline-flex;align-items:center;justify-content:' + (bankSpeakOn ? 'flex-end' : 'flex-start') + ';transition:all 0.15s;">' +
            '<span style="width:16px;height:16px;border-radius:99px;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,0.2);"></span>' +
          '</button>' +
        '</div>'
       +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 2px 9px 14px;border-bottom:' + (isLast ? 'none' : '1px solid rgba(217, 119, 6, 0.14)') + ';gap:8px;">' +
          '<span style="font-size:12px;font-weight:700;color:#92400E;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;"><span style="color:#D97706;font-weight:900;">└─</span> ' + t('💡 當前空格答案提示', '💡 当前空格答案提示', '💡 Active Blank Hint') + '</span>' +
          '<button type="button" id="qz-hint-mode-sw" style="width:36px;height:20px;border-radius:99px;border:none;padding:2px;cursor:pointer;background:' + (hintModeOn ? '#10B981' : '#CBD5E1') + ';display:inline-flex;align-items:center;justify-content:' + (hintModeOn ? 'flex-end' : 'flex-start') + ';transition:all 0.15s;">' +
            '<span style="width:16px;height:16px;border-radius:99px;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,0.2);"></span>' +
          '</button>' +
        '</div>') : '';

      const rowBorderBottom = (subChildHtml || isLast) ? 'none' : '1px solid rgba(217, 119, 6, 0.14)';
      const rowPadBottom = subChildHtml ? '4px' : '9px';

      return '<div style="display:flex;align-items:center;justify-content:space-between;padding:9px 2px ' + rowPadBottom + ' 2px;border-bottom:' + rowBorderBottom + ';gap:8px;">' +
        '<span style="font-size:13px;font-weight:700;color:' + (isOn ? '#1E293B' : '#94A3B8') + ';white-space:nowrap;">' + item.title + '</span>' +
        '<div style="display:flex;align-items:center;">' +
          segHtml +
          '<button type="button" data-grp-sw="' + item.id + '" style="width:42px;height:24px;border-radius:99px;border:none;padding:2px;cursor:pointer;background:' + (isOn ? '#F59E0B' : '#CBD5E1') + ';display:inline-flex;align-items:center;justify-content:' + (isOn ? 'flex-end' : 'flex-start') + ';transition:all 0.15s;">' +
            '<span style="width:20px;height:20px;border-radius:99px;background:#FFFFFF;box-shadow:0 1px 3px rgba(0,0,0,0.2);"></span>' +
          '</button>' +
        '</div>' +
      '</div>' + subChildHtml;
    }).join('');

    groupBox.querySelectorAll('[data-grp-opt]').forEach(b => {
      b.onclick = (e) => {
        e.stopPropagation();
        const [tid, val] = b.dataset.grpOpt.split(':');
        const meta = itemsMeta.find(m => m.id === tid);
        if (meta) { meta.setVal(val); organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }
      };
    });

    const hintSw = groupBox.querySelector('#qz-hint-mode-sw');
    if (hintSw) {
      hintSw.onclick = () => {
        const nextVal = localStorage.getItem('reading_quiz_hint_mode_v1') !== 'true';
        localStorage.setItem('reading_quiz_hint_mode_v1', nextVal ? 'true' : 'false');
        window.dispatchEvent(new CustomEvent('reading:quiz-hint-changed', { detail: { hintMode: nextVal } }));
        if (typeof PluginManager !== 'undefined' && PluginManager.renderSettingsSection) PluginManager.renderSettingsSection();
      };
    }
    const bsBtn = groupBox.querySelector('#qz-bank-speak-sw');
    if (bsBtn) {
      bsBtn.onclick = (e) => {
        e.stopPropagation();
        const nextOn = localStorage.getItem('reading_quiz_bank_speak_v1') === 'false';
        localStorage.setItem('reading_quiz_bank_speak_v1', nextOn ? 'true' : 'false');
        organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub();
      };
    }

    groupBox.querySelectorAll('[data-grp-sw]').forEach(b => {
      b.onclick = (e) => {
        e.stopPropagation();
        const tid = b.dataset.grpSw;
        const origBtn = childRows.find(c => c.id === tid)?.btn;
        if (origBtn) origBtn.click();
      };
    });
  }

  function organizeQuizPluginTreeForRewardHub() {
    const body = document.getElementById('adv-settings-body');
    if (!body) return;

    const parentBtn = body.querySelector('button[onclick*="reward_hub"]');
    const parentRow = parentBtn ? parentBtn.closest('.setting-row') : null;
    if (!parentRow) return;

    const childIds = ['daily_checkin', 'daily_reward', 'gift_network_unlock'];
    const childRows = [];
    childIds.forEach(cid => {
      const btn = body.querySelector('button[onclick*="' + cid + '"]');
      const r = btn ? btn.closest('.setting-row') : null;
      if (r) childRows.push({ id: cid, row: r, btn });
    });
    if (childRows.length === 0) return;

    const parentOn = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled('reward_hub') : true;
    const vId = typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' ? VOICE_PREFS.at(voiceIdx)?.id : 'hk';
    const sId = typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined' ? SCRIPT_PREFS.at(scriptIdx)?.id : 'hk';
    const lang = (window.isNonChineseVoice ? window.isNonChineseVoice(vId) : vId === 'en') ? 'en' : (sId === 'cn' ? 'cn' : 'hk');
    const t = (hk, cn, en) => lang === 'en' ? en : (lang === 'cn' ? cn : hk);

    childRows.forEach(({ row }) => { row.style.display = 'none'; });
    ['daily-reward-subopt', 'gift-network-subopt'].forEach(sid => {
      const el = document.getElementById(sid);
      if (el) el.style.display = 'none';
    });

    parentRow.style.marginBottom = '0';
    parentRow.style.borderBottomLeftRadius = '0';
    parentRow.style.borderBottomRightRadius = '0';
    parentRow.style.borderBottom = 'none';

    let groupBox = document.getElementById('reward-hub-children-tree-box');
    if (!groupBox) {
      groupBox = document.createElement('div');
      groupBox.id = 'reward-hub-children-tree-box';
      parentRow.insertAdjacentElement('afterend', groupBox);
    }

    const pStyle = getComputedStyle(parentRow);
    const parentBg = (pStyle.backgroundColor && pStyle.backgroundColor !== 'rgba(0, 0, 0, 0)') ? pStyle.backgroundColor : '#FFFDF7';
    const parentBorder = pStyle.borderColor || '#FDE68A';
    groupBox.style.cssText = [
      'margin: 0 0 12px 0',
      'padding: 2px 14px 6px 14px',
      'background: ' + parentBg,
      'border: 1.5px solid ' + parentBorder,
      'border-top: 1px dashed rgba(217, 119, 6, 0.25)',
      'border-radius: 0 0 14px 14px',
      'opacity: ' + (parentOn ? '1' : '0.55'),
      'pointer-events: ' + (parentOn ? 'auto' : 'none')
    ].join(';');

    const getCiCfg = () => { try { return JSON.parse(localStorage.getItem('reading_daily_checkin_cfg_v1') || '{}'); } catch { return {}; } };
    const getDrCfg = () => { try { return JSON.parse(localStorage.getItem('reading_daily_reward_cfg_v1') || '{}'); } catch { return {}; } };
    const getNwCfg = () => { try { return JSON.parse(localStorage.getItem('reading_gift_network_cfg_v1') || '{}'); } catch { return {}; } };

    const itemsMeta = [
      {
        id: 'daily_checkin',
        title: t('📅 每日簽到領金幣', '📅 每日签到领金币', '📅 Daily Check-in Coin'),
        getVal: () => String(getCiCfg().dailyCoins || 1),
        setVal: (v) => {
          const raw = getCiCfg();
          raw.dailyCoins = Math.max(1, parseInt(v, 10) || 1);
          try { localStorage.setItem('reading_daily_checkin_cfg_v1', JSON.stringify(raw)); } catch {}
          if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
        },
        opts: [
          { v: '1', l: t('領1金幣', '领1金币', '1 Coin') },
          { v: '2', l: t('領2金幣', '领2金币', '2 Coins') },
          { v: '3', l: t('領3金幣', '领3金币', '3 Coins') },
          { v: '5', l: t('領5金幣', '领5金币', '5 Coins') },
          { v: '10', l: t('領10金幣', '领10金币', '10 Coins') }
        ]
      },
      {
        id: 'daily_reward',
        title: t('🎁 任務一：每日首通', '🎁 任务一：每日首通', '🎁 Quest 1: Daily Goal'),
        getVal: () => String(getDrCfg().targetNew || 5),
        setVal: (v) => {
          const raw = getDrCfg();
          raw.targetNew = Math.max(1, parseInt(v, 10) || 5);
          try { localStorage.setItem('reading_daily_reward_cfg_v1', JSON.stringify(raw)); } catch {}
          if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
        },
        opts: [
          { v: '2', l: t('每日2關', '每日2关', '2/day') },
          { v: '3', l: t('每日3關', '每日3关', '3/day') },
          { v: '5', l: t('每日5關', '每日5关', '5/day') },
          { v: '8', l: t('每日8關', '每日8关', '8/day') },
          { v: '10', l: t('每日10關', '每日10关', '10/day') }
        ],
        getVal2: () => String(getDrCfg().rewardCoins || 3),
        setVal2: (v) => {
          const raw = getDrCfg();
          raw.rewardCoins = Math.max(1, parseInt(v, 10) || 3);
          try { localStorage.setItem('reading_daily_reward_cfg_v1', JSON.stringify(raw)); } catch {}
        },
        opts2: [
          { v: '1', l: t('獎1金幣', '奖1金币', '+1 Coin') },
          { v: '2', l: t('獎2金幣', '奖2金币', '+2 Coins') },
          { v: '3', l: t('獎3金幣', '奖3金币', '+3 Coins') },
          { v: '5', l: t('獎5金幣', '奖5金币', '+5 Coins') },
          { v: '10', l: t('獎10金幣', '奖10金币', '+10 Coins') }
        ]
      },
      {
        id: 'gift_network_unlock',
        title: t('🌐 網絡開啟（禮物）', '🌐 开启网络（礼物）', '🌐 Enable Network (Gift)'),
        getVal: () => String(getNwCfg().costCoins || 2),
        setVal: (v) => {
          const raw = getNwCfg();
          raw.costCoins = Math.max(1, parseInt(v, 10) || 5);
          try { localStorage.setItem('reading_gift_network_cfg_v1', JSON.stringify(raw)); } catch {}
        },
        opts: [
          { v: '2', l: t('需2金幣', '需2金币', '2 Coins') },
          { v: '5', l: t('需5金幣', '需5金币', '5 Coins') },
          { v: '8', l: t('需8金幣', '需8金币', '8 Coins') },
          { v: '10', l: t('需10金幣', '需10金币', '10 Coins') },
          { v: '15', l: t('需15金幣', '需15金币', '15 Coins') }
        ]
      }
    ];

    groupBox.innerHTML = itemsMeta.map((item, idx) => {
      const enabled = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled(item.id) : true;
      const curVal = item.getVal();
      const optsHtml = item.opts.map(o => '<option value="' + o.v + '" ' + (curVal === o.v ? 'selected' : '') + '>' + o.l + '</option>').join('');
      const opts2Html = item.opts2
        ? '<select data-rh-subsel2="' + item.id + '" ' + (enabled && parentOn ? '' : 'disabled') + ' style="padding:2px 6px;border-radius:6px;border:1px solid #FDE68A;background:#FFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">' + item.opts2.map(o => '<option value="' + o.v + '" ' + (item.getVal2() === o.v ? 'selected' : '') + '>' + o.l + '</option>').join('') + '</select>'
        : '';
      const isLast = idx === itemsMeta.length - 1;
      const borderB = isLast ? 'none' : '1px dashed rgba(217, 119, 6, 0.18)';
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 0 7px 6px;border-bottom:' + borderB + ';">' +
        '<div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">' +
          '<span style="color:#D97706;font-weight:900;font-size:12px;">' + (isLast ? '└' : '├') + '</span>' +
          '<span style="font-size:13px;font-weight:800;color:' + (enabled ? '#78350F' : '#94A3B8') + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + item.title + '</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">' +
          '<select data-rh-subsel="' + item.id + '" ' + (enabled && parentOn ? '' : 'disabled') + ' style="padding:2px 6px;border-radius:6px;border:1px solid #FDE68A;background:#FFF;color:#92400E;font-size:12px;font-weight:800;cursor:pointer;">' + optsHtml + '</select>' +
          opts2Html +
          '<button type="button" data-rh-subbtn="' + item.id + '" style="padding:4px 10px;border-radius:8px;border:none;font-size:12px;font-weight:900;cursor:pointer;background:' + (enabled ? '#16A34A' : '#E2E8F0') + ';color:' + (enabled ? '#FFF' : '#64748B') + ';">' +
            (enabled ? t('已開啟', '已开启', 'ON') : t('已關閉', '已关闭', 'OFF')) +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');

    groupBox.querySelectorAll('[data-rh-subsel]').forEach(sel => {
      sel.onchange = () => {
        const meta = itemsMeta.find(m => m.id === sel.dataset.rhSubsel);
        if (meta) meta.setVal(sel.value);
      };
    });

    groupBox.querySelectorAll('[data-rh-subsel2]').forEach(sel => {
      sel.onchange = () => {
        const meta = itemsMeta.find(m => m.id === sel.dataset.rhSubsel2);
        if (meta && meta.setVal2) meta.setVal2(sel.value);
      };
    });

    
    
    const drCfg = getDrCfg();
    const drEnabled = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled('daily_reward') : true;
    const curBonusN = String(drCfg.bonusEveryN || 3);
    const curBonusM = String(drCfg.bonusRewardCoins || 1);
    const task2RowDiv = document.createElement('div');
    task2RowDiv.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 0 6px 20px;border-bottom:1px dashed rgba(217, 119, 6, 0.18);opacity:' + (drEnabled && parentOn ? '1' : '0.5') + ';';
    task2RowDiv.innerHTML =
      '<span style="font-size:12px;font-weight:800;color:#1D4ED8;white-space:nowrap;">🔁 ' + t('任務二（達標後循環）：', '任务二（达标后循环）：', 'Quest 2 (Loop):') + '</span>' +
      '<div style="display:flex;align-items:center;gap:6px;">' +
        '<select id="rh-dr-bonus-n" ' + (drEnabled && parentOn ? '' : 'disabled') + ' style="padding:2px 6px;border-radius:6px;border:1px solid #93C5FD;background:#FFF;color:#1E3A8A;font-size:12px;font-weight:800;cursor:pointer;">' +
          [1, 2, 3, 5, 8, 10].map(n => '<option value="' + n + '" ' + (curBonusN === String(n) ? 'selected' : '') + '>' + t('每過' + n + '關', '每过' + n + '关', 'Every ' + n) + '</option>').join('') +
        '</select>' +
        '<select id="rh-dr-bonus-m" ' + (drEnabled && parentOn ? '' : 'disabled') + ' style="padding:2px 6px;border-radius:6px;border:1px solid #93C5FD;background:#FFF;color:#1E3A8A;font-size:12px;font-weight:800;cursor:pointer;">' +
          [1, 2, 3, 5, 10].map(m => '<option value="' + m + '" ' + (curBonusM === String(m) ? 'selected' : '') + '>' + t('獎' + m + '金幣', '奖' + m + '金币', '+' + m + ' Coin') + '</option>').join('') +
        '</select>' +
      '</div>';
    groupBox.appendChild(task2RowDiv);

    const selBonusN = task2RowDiv.querySelector('#rh-dr-bonus-n');
    const selBonusM = task2RowDiv.querySelector('#rh-dr-bonus-m');
    if (selBonusN) {
      selBonusN.onchange = () => {
        const raw = getDrCfg();
        raw.bonusEveryN = Math.max(1, parseInt(selBonusN.value, 10) || 3);
        try { localStorage.setItem('reading_daily_reward_cfg_v1', JSON.stringify(raw)); } catch {}
        if (window.DailyRewardSubPlugin && window.DailyRewardSubPlugin.syncNow) window.DailyRewardSubPlugin.syncNow();
        if (window.RewardHub && window.RewardHub.refreshPill) window.RewardHub.refreshPill();
      };
    }
    if (selBonusM) {
      selBonusM.onchange = () => {
        const raw = getDrCfg();
        raw.bonusRewardCoins = Math.max(1, parseInt(selBonusM.value, 10) || 1);
        try { localStorage.setItem('reading_daily_reward_cfg_v1', JSON.stringify(raw)); } catch {}
        if (window.DailyRewardSubPlugin && window.DailyRewardSubPlugin.syncNow) window.DailyRewardSubPlugin.syncNow();
      };
    }

    const nwCfg = getNwCfg();
    const curNwUrl = (typeof nwCfg.enableUrl === 'string' && nwCfg.enableUrl.trim()) ? nwCfg.enableUrl.trim() : 'http://localhost:5001/enable?coin={coin}';
    const nwEnabled = typeof PluginManager !== 'undefined' && PluginManager.isEnabled ? PluginManager.isEnabled('gift_network_unlock') : true;
    const urlRowDiv = document.createElement('div');
    urlRowDiv.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 0 6px 20px;opacity:' + (nwEnabled && parentOn ? '1' : '0.5') + ';';
    urlRowDiv.innerHTML =
      '<span style="font-size:11px;font-weight:800;color:#92400E;white-space:nowrap;">🔗 ' + t('請求URL：', '请求URL：', 'Request URL:') + '</span>' +
      '<input type="text" id="rh-nw-url-input" value="' + curNwUrl.replace(/"/g, '&quot;') + '" ' + (nwEnabled && parentOn ? '' : 'disabled') + ' placeholder="http://localhost:5001/enable?coin={coin}" style="flex:1;min-width:0;padding:3px 7px;border-radius:6px;border:1px solid #F59E0B;background:#FFF;color:#1E293B;font-size:11px;font-family:monospace;">';
    groupBox.appendChild(urlRowDiv);
    const urlInp = urlRowDiv.querySelector('#rh-nw-url-input');
    if (urlInp) {
      urlInp.onchange = () => {
        const val = urlInp.value.trim() || 'http://localhost:5001/enable?coin={coin}';
        urlInp.value = val;
        const raw = getNwCfg();
        raw.enableUrl = val;
        try { localStorage.setItem('reading_gift_network_cfg_v1', JSON.stringify(raw)); } catch {}
        if (typeof CustomUI !== 'undefined' && CustomUI.showToast) {
          CustomUI.showToast(t('✅ 已儲存網路開啟請求 URL', '✅ 已储存网络开启请求 URL', '✅ Saved network enable URL'));
        }
      };
    }

    groupBox.querySelectorAll('[data-rh-subbtn]').forEach(btn => {
      btn.onclick = () => {
        const cid = btn.dataset.rhSubbtn;
        const found = childRows.find(c => c.id === cid);
        if (found && found.btn) found.btn.click();
      };
    });
  }
  const STATE_KEY = 'reading_plugins_enabled_v1';
  let enabledMap = {};
  try { enabledMap = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}
  ['quiz_exam', 'reward_hub', 'daily_checkin', 'daily_reward', 'gift_network_unlock', 'story_progression', 'read_along', 'quiz_fill_blank', 'quiz_comprehension', 'handwriting_practice', 'quiz_audio_match'].forEach(pid => {
    if (enabledMap[pid] === undefined && localStorage.getItem('reading_plugin_user_off_' + pid) !== '1') {
      enabledMap[pid] = true;
    }
  });

  // 兼容舊版 localStorage 狀態遷移
  if (localStorage.getItem('reading_watermark') === 'true' && enabledMap.watermark === undefined) {
    enabledMap.watermark = true;
  }
  try {
    const oldGd = JSON.parse(localStorage.getItem('reading_gdrive_cfg_v1') || '{}');
    if (oldGd.enabled && enabledMap.gdrive === undefined) enabledMap.gdrive = true;
  } catch (e) {}

  const registry = new Map(); // id -> { meta, instance, loaded, loadingPromise }

  function saveState() {
    localStorage.setItem(STATE_KEY, JSON.stringify(enabledMap)); window.dispatchEvent(new CustomEvent('reading:steps-changed'));
  }

  function registerMeta(meta) {
    if (meta && meta.id === 'quiz_past_words' && typeof enabledMap === 'object' && enabledMap[meta.id] === undefined) {
      enabledMap[meta.id] = true;
      try { saveState(); } catch (e) {}
    }
    if (registry.has(meta.id)) return;
    registry.set(meta.id, { meta, instance: null, loaded: false, loadingPromise: null });
    if (enabledMap[meta.id]) {
      enable(meta.id, true);
    }
  }

  function define(id, pluginImpl) {
    const entry = registry.get(id);
    if (!entry) return;
    entry.instance = pluginImpl;
    entry.loaded = true;
    if (enabledMap[id] && typeof pluginImpl.mount === 'function') {
      pluginImpl.mount(getContext());
    }
  }

  function getContext() {
  

  return {
      getSlot: (name) => document.querySelector(`[data-plugin-slot="${name}"]`),
      showToast: (msg, ms) => typeof CustomUI !== 'undefined' && CustomUI.showToast(msg, ms),
      showPrompt: (opts) => typeof CustomUI !== 'undefined' ? CustomUI.showPrompt(opts) : Promise.resolve(null),
      getLangKey: () => {
        if (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined' && (window.isNonChineseVoice ? window.isNonChineseVoice(VOICE_PREFS.at(voiceIdx)?.id) : VOICE_PREFS.at(voiceIdx)?.id === 'en')) return 'en';
        if (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined') return SCRIPT_PREFS.at(scriptIdx)?.id || 'hk';
        return 'hk';
      }
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src + (src.includes('?') ? '&_t=' : '?v=') + Date.now();
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function enable(id, silent = false) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = true;
    saveState();

    if (!entry.loaded) {
      if (!entry.loadingPromise) {
        entry.loadingPromise = loadScript(entry.meta.src).catch((err) => {
          entry.loadingPromise = null;
          enabledMap[id] = false;
          saveState();
          renderSettingsSection(); setTimeout(() => { organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }, 10);
          if (!silent) getContext().showToast(`⚠️ 插件「${getTitle(entry.meta)}」載入失敗`);
          throw err;
        });
      }
      await entry.loadingPromise;
    } else if (entry.instance && typeof entry.instance.mount === 'function') {
      entry.instance.mount(getContext());
    }
    renderSettingsSection(); setTimeout(() => { organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }, 10);
    if (!silent) getContext().showToast(`✅ 已啟用插件：${getTitle(entry.meta)}`);
  }

  function disable(id) {
    const entry = registry.get(id);
    if (!entry) return;
    enabledMap[id] = false;
    saveState();
    if (entry.loaded && entry.instance && typeof entry.instance.unmount === 'function') {
      entry.instance.unmount(getContext());
    }
    renderSettingsSection(); setTimeout(() => { organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }, 10);
    getContext().showToast(`⏹️ 已停用插件：${getTitle(entry.meta)}`);
  }

  function toggle(id) {
    if (enabledMap[id]) disable(id);
    else enable(id);
  }

  function getTitle(meta) {
    const lang = getContext().getLangKey();
    return (meta.titles && meta.titles[lang]) || meta.titles?.hk || meta.id;
  }

  function getDesc(meta) {
    const lang = getContext().getLangKey();
    return (meta.descs && meta.descs[lang]) || meta.descs?.hk || '';
  }

    let advSettingsExpanded = localStorage.getItem('reading_adv_settings_open') === 'true';

  function renderSettingsSection() {
    const host = document.getElementById('plugin-settings-container');
    if (!host) return;
    const lang = getContext().getLangKey();
    const headerTxt = lang === 'en' ? '⚙️ Advanced Settings' : (lang === 'cn' ? '⚙️ 高级设置' : '⚙️ 高級設定');
    const toggleTxt = advSettingsExpanded
      ? (lang === 'en' ? 'Hide ▲' : '收起 ▲')
      : (lang === 'en' ? 'Expand ▼' : (lang === 'cn' ? '展开 ▼' : '展開 ▼'));

    let html = `<div style="margin-top:14px;padding-top:12px;border-top:2px dashed #FDE68A;text-align:left;">
      <div id="adv-settings-toggle-hdr" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;user-select:none;padding:4px 0;">
        <span style="font-size:15px;font-weight:900;color:#78350F;">${headerTxt}</span>
        <span style="font-size:12px;color:#92400E;font-weight:bold;padding:2px 8px;border-radius:99px;background:#FEF3C7;">${toggleTxt}</span>
      </div>
      <div id="adv-settings-body" style="display:${advSettingsExpanded ? 'block' : 'none'};margin-top:8px;">`;

    for (const [id, entry] of registry.entries()) {
      const on = !!enabledMap[id];
      const btnTxt = on ? (lang === 'en' ? 'Enabled' : (lang === 'cn' ? '已启用' : '已啟用')) : (lang === 'en' ? 'Enable' : (lang === 'cn' ? '启用' : '啟用'));
      html += `
        <div class="setting-row" style="align-items:center;gap:10px;padding:8px 0;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:15px;font-weight:800;color:#1E293B;">${getTitle(entry.meta)}</div>
            <div style="font-size:12px;color:#92400E;line-height:1.4;">${getDesc(entry.meta)}</div>
          </div>
          <button type="button" class="btn-speed" style="flex-shrink:0;background:${on ? '#0284C7' : '#FEF3C7'};color:${on ? '#FFF' : '#92400E'};border-color:${on ? '#0284C7' : '#CBD5E1'};" onclick="PluginManager.toggle('${id}')">${btnTxt}</button>
        </div>`;
    }
    html += `</div></div>`;
    host.innerHTML = html;

    const hdr = document.getElementById('adv-settings-toggle-hdr');
    if (hdr) {
      hdr.onclick = () => {
        advSettingsExpanded = !advSettingsExpanded;
        localStorage.setItem('reading_adv_settings_open', advSettingsExpanded ? 'true' : 'false');
        renderSettingsSection(); setTimeout(() => { organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }, 10);
      };
    }
    notifyHook('onSettingsRender'); setTimeout(() => { organizeQuizPluginTree(); organizeQuizPluginTreeForRewardHub(); }, 10);
  }

  function notifyHook(hookName, payload) {
    for (const [id, entry] of registry.entries()) {
      if (enabledMap[id] && entry.loaded && entry.instance && typeof entry.instance[hookName] === 'function') {
        entry.instance[hookName](payload, getContext());
      }
    }
  }

  return { registerMeta, define, enable, disable, toggle, isEnabled: (id) => !!enabledMap[id], renderSettingsSection, notifyHook };
})();
