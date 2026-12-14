(function() {
  'use strict';

  function getUiLangKey(voiceId, scriptId) {
    const v = String(voiceId || '').toLowerCase();
    const s = String(scriptId || '').toLowerCase();
    if (v === 'ja' || v.startsWith('ja-')) return 'ja';
    if (v === 'en' || v.startsWith('en-')) return 'en';
    if (window.isNonChineseVoice && window.isNonChineseVoice(v)) {
      return UI_STRINGS[v] ? v : 'en';
    }
    return s === 'cn' ? 'zh_hans' : 'zh_hant';
  }
  window.getUiLangKey = getUiLangKey;

  const UI_STRINGS = {
    zh_hant: {
      appTitle: '📚 兒童有聲繪本',
      voiceAndScript: '🗣️ 朗讀語音與字形',
      lblFontSize: '🔤 字體大小',
      soundOn: '🔊 音效開',
      soundOff: '🔇 音效關',
      exactMode: '🔤 逐字慢讀',
      naturalMode: '🌊 自然連讀',
      discardRec: '🗑️ 捨棄重錄',
      confirmSave: '✅ 確認儲存',
      managerTitle: '🎙️ 錄音管理庫',
      done: '完成',
      back: '⬅️ 返回',
      play: '▶️ 播放',
      pause: '⏸️ 暫停',
      record: '🎙️ 錄音',
      quiz: '📝 測驗',
      settings: '⚙️ 設定',
      listenSentence: '🔊 朗讀本輪完整句子',
      stopListen: '⏹️ 停止朗讀',
      orderedQuizTitle: '🎯 順序詞彙闖關',
      titleChallenge: '🏷️ 故事標題順序挑戰',
      storySentence: '📖 故事正文句子',
      autoMode: '⚡自動',
      manualMode: '👆手動',
      clearBtn: '↩️ 清空重填',
      submitBtn: '✅ 提交檢查',
      retryBtn: '🔄 重新測試（隨機換詞）',
      nextRoundBtn: '➡️ 立即進入第 {next}/{total} 輪',
      completeQuizBtn: '🏆 全篇過關領獎繼續',
      closeBtn: '關閉'
    },
    zh_hans: {
      appTitle: '📚 儿童有声绘本',
      voiceAndScript: '🗣️ 朗读语音与字形',
      lblFontSize: '🔤 字体大小',
      soundOn: '🔊 音效开',
      soundOff: '🔇 音效关',
      exactMode: '🔤 逐字慢读',
      naturalMode: '🌊 自然连读',
      discardRec: '🗑️ 舍弃重录',
      confirmSave: '✅ 确认保存',
      managerTitle: '🎙️ 录音管理库',
      done: '完成',
      back: '⬅️ 返回',
      play: '▶️ 播放',
      pause: '⏸️ 暂停',
      record: '🎙️ 录音',
      quiz: '📝 测验',
      settings: '⚙️ 设置',
      listenSentence: '🔊 朗读本轮完整句子',
      stopListen: '⏹️ 停止朗读',
      orderedQuizTitle: '🎯 顺序词汇闯关',
      titleChallenge: '🏷️ 故事标题顺序挑战',
      storySentence: '📖 故事正文句子',
      autoMode: '⚡自动',
      manualMode: '👆手动',
      clearBtn: '↩️ 清空重填',
      submitBtn: '✅ 提交检查',
      retryBtn: '🔄 重新测试（随机换词）',
      nextRoundBtn: '➡️ 立即进入第 {next}/{total} 轮',
      completeQuizBtn: '🏆 全篇过关领奖继续',
      closeBtn: '关闭'
    },
    en: {
      appTitle: '📚 Kids Audio Stories',
      voiceAndScript: '🗣️ Voice & Script',
      lblFontSize: '🔤 Font Size',
      soundOn: '🔊 SFX On',
      soundOff: '🔇 SFX Off',
      exactMode: '🔤 Word by Word',
      naturalMode: '🌊 Natural Flow',
      discardRec: '🗑️ Discard',
      confirmSave: '✅ Save',
      managerTitle: '🎙️ Recording Library',
      done: 'Done',
      back: '⬅️ Back',
      play: '▶️ Play',
      pause: '⏸️ Pause',
      record: '🎙️ Record',
      quiz: '📝 Quiz',
      settings: '⚙️ Settings',
      listenSentence: '🔊 Listen Sentence',
      stopListen: '⏹️ Stop',
      orderedQuizTitle: '🎯 Ordered Word Fill',
      titleChallenge: '🏷️ Title Challenge',
      storySentence: '📖 Story Sentence',
      autoMode: '⚡Auto',
      manualMode: '👆Manual',
      clearBtn: '↩️ Clear',
      submitBtn: '✅ Submit',
      retryBtn: '🔄 Retry Round',
      nextRoundBtn: '➡️ Next Round ({next}/{total})',
      completeQuizBtn: '🏆 Complete Story Quiz',
      closeBtn: 'Close'
    },
    ja: {
      appTitle: '📚 こども音声絵本',
      voiceAndScript: '🗣️ 音声と言語の切り替え',
      lblFontSize: '🔤 文字サイズ',
      soundOn: '🔊 効果音オン',
      soundOff: '🔇 効果音オフ',
      exactMode: '🔤 一語ずつゆっくり',
      naturalMode: '🌊 自然な朗読',
      discardRec: '🗑️ やり直す',
      confirmSave: '✅ 保存する',
      managerTitle: '🎙️ 録音ライブラリ',
      done: '完了',
      back: '⬅️ もどる',
      play: '▶️ 再生',
      pause: '⏸️ 一時停止',
      record: '🎙️ 録音',
      quiz: '📝 クイズ',
      settings: '⚙️ 設定',
      listenSentence: '🔊 この文を聞く',
      stopListen: '⏹️ 停止',
      orderedQuizTitle: '🎯 順番ことばチャレンジ',
      titleChallenge: '🏷️ タイトル順番チャレンジ',
      storySentence: '📖 お話の文',
      autoMode: '⚡自動',
      manualMode: '👆手動',
      clearBtn: '↩️ やり直す',
      submitBtn: '✅ 答え合わせ',
      retryBtn: '🔄 もう一度挑戦',
      nextRoundBtn: '➡️ 次のラウンドへ ({next}/{total})',
      completeQuizBtn: '🏆 全問クリア！次へ進む',
      closeBtn: '閉じる'
    }
  };

  function getActiveLangKey() {
    const vId = (typeof VOICE_PREFS !== 'undefined' && typeof voiceIdx !== 'undefined')
      ? (VOICE_PREFS.at(voiceIdx)?.id || 'hk')
      : (localStorage.getItem('reading_voiceId') || 'hk');
    const sId = (typeof SCRIPT_PREFS !== 'undefined' && typeof scriptIdx !== 'undefined')
      ? (SCRIPT_PREFS.at(scriptIdx)?.id || 'hk')
      : 'hk';
    return getUiLangKey(vId, sId);
  }

  function tUI(key, params) {
    const lk = getActiveLangKey();
    const pack = UI_STRINGS[lk] || UI_STRINGS.zh_hant;
    let str = pack[key] !== undefined ? pack[key] : (UI_STRINGS.en[key] !== undefined ? UI_STRINGS.en[key] : (UI_STRINGS.zh_hant[key] || key));
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) {
        str = str.split('{' + k + '}').join(String(v));
      }
    }
    return str;
  }

  window.UI_STRINGS = UI_STRINGS;
  window.tUI = tUI;
  window.tI18n = tUI;
  window.ReadingI18n = { UI_STRINGS, getUiLangKey, getActiveLang: getActiveLangKey, t: tUI };
})();
