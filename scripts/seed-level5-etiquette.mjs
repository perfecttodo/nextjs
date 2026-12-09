import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const storiesDir = path.resolve('public/reading/stories');
const coversDir = path.resolve('public/reading/assets/covers');
fs.mkdirSync(storiesDir, { recursive: true });
fs.mkdirSync(coversDir, { recursive: true });

const md5Hash12 = (txt) => crypto.createHash('md5').update(txt).digest('hex').slice(0, 12);

const ETIQUETTE_STORIES = [
  {
    id: 'story_046',
    color: '#F59E0B',
    emoji: '🚪',
    titles: { hk: '敲門的小禮貌', tw: '敲門的小禮貌', cn: '敲门的小礼貌', en: 'The Polite Knock' },
    hk: ['敲門', '的', '小禮貌', '。', '進', '別人', '房間', '之前', '，', '要先', '輕輕', '敲門', '。', '聽到', '請進', '以後', '，', '才', '推門', '走進去', '。', '這樣', '做', '既', '尊重', '別人', '，', '又', '有禮貌', '。'],
    tw: ['敲門', '的', '小禮貌', '。', '進', '別人', '房間', '之前', '，', '要先', '輕輕', '敲門', '。', '聽到', '請進', '以後', '，', '才', '推門', '走進去', '。', '這樣', '做', '既', '尊重', '別人', '，', '又', '有禮貌', '。'],
    cn: ['敲门', '的', '小礼貌', '。', '进', '别人', '房间', '之前', '，', '要先', '轻轻', '敲门', '。', '听到', '请进', '以后', '，', '才', '推门', '走进去', '。', '这样', '做', '既', '尊重', '别人', '，', '又', '有礼貌', '。'],
    en: ['The', 'Polite', 'Knock', '.', 'Always', 'knock', 'softly', 'before', 'entering', 'a', 'room', '.', 'Wait', 'until', 'you', 'hear', 'come', 'in', '.', 'It', 'shows', 'kindness', 'and', 'respect', '.']
  },
  {
    id: 'story_047',
    color: '#10B981',
    emoji: '✨',
    titles: { hk: '神奇的魔法禮貌詞', tw: '神奇的魔法禮貌詞', cn: '神奇的魔法礼貌词', en: 'Magic Polite Words' },
    hk: ['神奇', '的', '魔法', '禮貌詞', '。', '請人', '幫忙', '時', '，', '記得', '說', '唔該', '和', '請', '。', '收到', '禮物', '時', '，', '要', '微笑', '說', '多謝', '。', '不小心', '撞到', '別人', '，', '馬上', '說聲', '對唔住', '。'],
    tw: ['神奇', '的', '魔法', '禮貌詞', '。', '請人', '幫忙', '時', '，', '記得', '說', '麻煩你', '和', '請', '。', '收到', '禮物', '時', '，', '要', '微笑', '說', '謝謝', '。', '不小心', '撞到', '別人', '，', '馬上', '說聲', '對不起', '。'],
    cn: ['神奇', '的', '魔法', '礼貌词', '。', '请人', '帮忙', '时', '，', '记得', '说', '麻烦你', '和', '请', '。', '收到', '礼物', '时', '，', '要', '微笑', '说', '谢谢', '。', '不小心', '撞到', '别人', '，', '马上', '说声', '对不起', '。'],
    en: ['Magic', 'Polite', 'Words', '.', 'Say', 'please', 'when', 'you', 'ask', 'for', 'help', '.', 'Say', 'thank', 'you', 'with', 'a', 'warm', 'smile', '.', 'Say', 'sorry', 'if', 'you', 'bump', 'someone', '.']
  },
  {
    id: 'story_048',
    color: '#3B82F6',
    emoji: '🥢',
    titles: { hk: '餐桌上的小紳士', tw: '餐桌上的小紳士', cn: '餐桌上的小绅士', en: 'Good Table Manners' },
    hk: ['餐桌上', '的', '小紳士', '。', '吃飯', '之前', '，', '先把', '雙手', '洗乾淨', '。', '等', '長輩', '動筷子', '以後', '，', '大家', '再', '一起', '開動', '。', '細嚼慢嚥', '不挑食', '，', '珍惜', '每一粒', '米飯', '。'],
    tw: ['餐桌上', '的', '小紳士', '。', '吃飯', '之前', '，', '先把', '雙手', '洗乾淨', '。', '等', '長輩', '動筷子', '以後', '，', '大家', '再', '一起', '開動', '。', '細嚼慢嚥', '不挑食', '，', '珍惜', '每一粒', '米飯', '。'],
    cn: ['餐桌上', '的', '小绅士', '。', '吃饭', '之前', '，', '先把', '双手', '洗干净', '。', '等', '长辈', '动筷子', '以后', '，', '大家', '再', '一起', '开动', '。', '细嚼慢咽', '不挑食', '，', '珍惜', '每一粒', '米饭', '。'],
    en: ['Good', 'Table', 'Manners', '.', 'Wash', 'your', 'hands', 'clean', 'before', 'every', 'meal', '.', 'Wait', 'for', 'elders', 'before', 'you', 'start', 'eating', '.', 'Chew', 'slowly', 'and', 'never', 'waste', 'food', '.']
  },
  {
    id: 'story_049',
    color: '#8B5CF6',
    emoji: '🚌',
    titles: { hk: '排隊與乘車禮儀', tw: '排隊與乘車禮儀', cn: '排队与乘车礼仪', en: 'Queuing and Bus Manners' },
    hk: ['排隊', '與', '乘車', '禮儀', '。', '等候', '巴士', '時', '，', '要', '排好隊', '不插隊', '。', '車門', '打開', '後', '，', '讓', '乘客', '先下後上', '。', '看到', '老人家', '上車', '，', '主動', '讓座', '最乖巧', '。'],
    tw: ['排隊', '與', '乘車', '禮儀', '。', '等候', '公車', '時', '，', '要', '排好隊', '不插隊', '。', '車門', '打開', '後', '，', '讓', '乘客', '先下後上', '。', '看到', '老人家', '上車', '，', '主動', '讓座', '最乖巧', '。'],
    cn: ['排队', '与', '乘车', '礼仪', '。', '等候', '公交', '时', '，', '要', '排好队', '不插队', '。', '车门', '打开', '后', '，', '让', '乘客', '先下后上', '。', '看到', '老人家', '上车', '，', '主动', '让座', '最乖巧', '。'],
    en: ['Queuing', 'and', 'Bus', 'Manners', '.', 'Stand', 'in', 'line', 'and', 'never', 'push', 'ahead', '.', 'Let', 'people', 'exit', 'the', 'bus', 'first', '.', 'Offer', 'your', 'seat', 'to', 'elderly', 'passengers', '.']
  }
];

function buildTokens(wordList, langCode) {
  let t1 = 150, t2 = 100;
  const out = [];
  wordList.forEach((w, i) => {
    const isPunct = /^[，。！？、；：.,!?]$/.test(w);
    if (isPunct) {
      out.push([w, t1, t1 + 50, t2, t2 + 250, '']);
      t1 += 50; t2 += 260;
      if (w === '。' || w === '.') { out.push([0]); t1 += 150; t2 += 300; }
    } else {
      const dur = Math.max(420, w.length * 260);
      const exactDur = Math.max(580, w.length * 360);
      const hash = md5Hash12(`${langCode}:${w}`);
      out.push([w, t1, t1 + dur, t2, t2 + exactDur, hash]);
      t1 += dur + 40;
      t2 += exactDur + 60;
    }
  });
  return out;
}

const levelMeta = [];
for (const st of ETIQUETTE_STORIES) {
  const svg = `<svg xmlns="http://w3.org" viewBox="0 0 320 200"><rect width="320" height="200" rx="24" fill="${st.color}"/><circle cx="160" cy="84" r="46" fill="rgba(255,255,255,0.25)"/><text x="160" y="102" font-size="54" text-anchor="middle">${st.emoji}</text><text x="160" y="166" font-size="20" font-weight="bold" fill="#FFF" text-anchor="middle" font-family="sans-serif">${st.titles.hk}</text></svg>`;
  fs.writeFileSync(path.join(coversDir, `${st.id}.svg`), svg);

  levelMeta.push({
    id: st.id,
    level: 5,
    titles: st.titles,
    cover: `/reading/assets/covers/${st.id}.svg`
  });

  const langs = [
    { key: 'hk', code: 'zh-HK', list: st.hk },
    { key: 'tw', code: 'zh-TW', list: st.tw },
    { key: 'cn', code: 'zh-CN', list: st.cn },
    { key: 'en', code: 'en-US', list: st.en }
  ];
  for (const lg of langs) {
    const trackObj = {
      _v: 3,
      lang: lg.code,
      audioUrl: `${st.id}_${lg.key}.mp3`,
      exactAudioUrl: `${st.id}_${lg.key}_exact.mp3`,
      tokens: buildTokens(lg.list, lg.code)
    };
    fs.writeFileSync(path.join(storiesDir, `${st.id}_${lg.key}.json`), JSON.stringify(trackObj));
  }
}

fs.writeFileSync(path.join(storiesDir, 'level_5.json'), JSON.stringify(levelMeta, null, 2));
console.log('✅ 已成功寫入 Level 5（禮貌禮儀與生活常識）共 ' + levelMeta.length + ' 篇四語故事與字詞軌道！');
