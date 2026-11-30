import re

# 兒童故事高頻多音字強制發音詞典（鍵：詞語正則，值：對應的 SAPI 拼音帶聲調 1~5）
POLYPHONE_MAP = {
    r"背(?=着|著|包|起|上)": ("背", "bei1"),       # 背着、背包 -> bēi
    r"(?<=后|後)背": ("背", "bei4"),              # 后背 -> bèi
    r"(?<=睡|着)着": ("着", "zhao2"),             # 睡着 -> zháo
    r"着(?=急|火|凉|涼|迷)": ("着", "zhao2"),     # 着急、着凉 -> zháo
    r"(?<=带|跟|笑|看|拿|抱|飞|飛|跑|游)着": ("着", "zhe5"),  # 带着、笑着 -> zhe
    r"长(?=大|高|出|满|滿)": ("长", "zhang3"),    # 长大、长出 -> zhǎng
    r"长(?=长|長|度|短|颈|頸)": ("长", "chang2"), # 长长、长颈鹿 -> cháng
    r"音(?=乐|樂)": ("乐", "yue4"),               # 音乐 -> yuè（需匹配整詞替換）
    r"(?<=快|欢|歡)乐": ("乐", "le4"),            # 快乐、欢乐 -> lè
    r"觉(?=得|悟)": ("觉", "jue2"),               # 觉得 -> jué
    r"(?<=睡)觉": ("觉", "jiao4"),                # 睡觉 -> jiào
    r"(?<=银|銀|银)行": ("行", "hang2"),          # 银行 -> háng
    r"(?<=不|可|走|前)行": ("行", "xing2"),       # 不行、行走 -> xíng
    r"只(?=有|要|是|能|剩)": ("只", "zhi3"),      # 只有、只要 -> zhǐ
    r"(?<=[一两兩三四五六七八九十百千万萬几幾每这這那])只": ("只", "zhi1"), # 一只小鸭子 -> zhī
}

def apply_ssml_polyphones(text: str) -> str:
    """將容易誤讀的多音字自動轉為 Microsoft SAPI 精準發音標記（僅影響發音，不影響畫面文字）"""
    result = text
    # 特殊整詞優先處理
    result = result.replace("音乐", '<phoneme alphabet="sapi" ph="yin1 yue4">音乐</phoneme>')
    result = result.replace("音樂", '<phoneme alphabet="sapi" ph="yin1 yue4">音樂</phoneme>')

    for pattern, (char, pinyin) in POLYPHONE_MAP.items():
        if "音乐" in pattern:
            continue
        replacement = f'<phoneme alphabet="sapi" ph="{pinyin}">{char}</phoneme>'
        result = re.sub(pattern, replacement, result)
    return result

if __name__ == "__main__":
    sample = "小鸭子背着小书包，在音乐声中快乐地长大了，一点也不着急。"
    print("原句：", sample)
    print("SSML：", apply_ssml_polyphones(sample))
