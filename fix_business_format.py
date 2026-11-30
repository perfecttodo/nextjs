import json, os, re
from opencc import OpenCC

cc_t2s = OpenCC('t2s')
STORIES_DIR = os.path.abspath("public/reading/stories")
INDEX_PATH = os.path.join(STORIES_DIR, "index.json")

STORIES_DATA = [
    {
        "id": "story_031", "level": 1,
        "titles": {"hk": "小松鼠的檸檬汁小攤", "tw": "小松鼠的檸檬汁小攤", "cn": "小松鼠的柠檬汁小摊", "en": "Little Squirrel's Lemonade Stand"},
        "hk": [
            "炎熱的夏天到了，森林裡的小動物們跑完步都覺得好口渴。",
            "聰明的小松鼠發現了這個需求，決定在樹蔭下開一間檸檬汁小攤。",
            "一開始，大家只是路過看一看。小松鼠靈機一動，在杯子裡加了一片清香的薄荷葉，還插上彩色吸管。",
            "清涼又特別的薄荷檸檬汁立刻吸引了小兔子和小鹿來排隊購買。",
            "小松鼠很快賺到了第一桶金，他開心地明白：發現別人的需要，並做得比別人更用心，就是好生意！"
        ],
        "en": [
            "Hot summer arrived, and all the forest animals felt very thirsty after running.",
            "Clever Little Squirrel noticed this need and opened a lemonade stand under a shady tree.",
            "At first, animals just walked by. Squirrel had a bright idea: he added a fresh mint leaf and a colorful straw.",
            "The cool and special mint lemonade quickly attracted Little Rabbit and Little Deer to line up.",
            "Squirrel soon earned his first coins and learned: finding what others need and adding a thoughtful touch makes a great business!"
        ]
    },
    {
        "id": "story_032", "level": 2,
        "titles": {"hk": "小熊的蜂蜜麵包店", "tw": "小熊的蜂蜜麵包店", "cn": "小熊的蜂蜜面包店", "en": "Little Bear's Honey Bakery"},
        "hk": [
            "小熊開了一間蜂蜜麵包店，他先拿出小本子仔細計算成本：麵粉要三個硬幣，純天然蜂蜜要兩個硬幣。",
            "如果每個麵包賣四個硬幣就會虧本，賣十個硬幣大家又買不起。最後小熊定了一個公道的價格：七個硬幣。",
            "鄰居小狐狸建議他少放一點蜂蜜省成本，但小熊搖搖頭，堅持每天用最新鮮的純蜂蜜烘焙。",
            "香噴噴的麵包讓小動物們吃過一次就愛上了，每天都帶著朋友來光顧。",
            "小熊懂得了：算清楚成本與利潤，並用誠信守住品質，才能贏得長久的回頭客。"
        ],
        "en": [
            "Little Bear opened a honey bakery and carefully calculated his costs: three coins for flour and two coins for pure honey.",
            "Selling at four coins would lose money, while ten coins was too expensive. So Bear set a fair price of seven coins.",
            "Little Fox suggested using less honey to save money, but Bear refused and insisted on baking with fresh, pure honey.",
            "The delicious bread won everyone's heart, and animals returned every day with their friends.",
            "Bear learned that knowing your costs and keeping high quality with honesty builds lasting customer trust."
        ]
    },
    {
        "id": "story_033", "level": 2,
        "titles": {"hk": "小狐狸與小刺蝟的市集交換", "tw": "小狐狸與小刺蝟的市集交換", "cn": "小狐狸与小刺猬的市集交换", "en": "The Forest Market Swap"},
        "hk": [
            "森林週末舉辦了跳蚤市集，小狐狸帶著兩盒已經玩膩的木頭積木，卻非常想要一套彩色畫筆。",
            "不遠處，小刺蝟正抱著一盒全新的彩色畫筆發愁，因為他家裡已經有兩盒畫筆，反而很想玩積木。",
            "兩人在市集相遇，一聊才發現彼此正好擁有對方最需要的寶貝！",
            "於是他們高高興興地交換了禮物，沒有花費一個硬幣，兩個人都得到了夢寐以求的東西。",
            "這就是交易最神奇的地方：讓閒置的物品流動起來，就能創造出雙贏的新價值。"
        ],
        "en": [
            "At the weekend forest market, Little Fox brought two boxes of wooden blocks he no longer played with, wishing for colored pencils.",
            "Nearby, Little Hedgehog held an extra set of colored pencils, wishing he had wooden blocks to build a castle.",
            "When they met and talked, they realized each had exactly what the other needed most!",
            "They happily swapped their items without spending a single coin, and both walked away thrilled.",
            "That is the magic of trade: when unused items move to those who value them, everyone wins."
        ]
    },
    {
        "id": "story_034", "level": 3,
        "titles": {"hk": "小河狸的森林快遞公司", "tw": "小河狸的森林快遞公司", "cn": "小河狸的森林快递公司", "en": "Little Beaver's Forest Express"},
        "hk": [
            "小河狸創辦了森林快遞公司，可是他一個人既要打包又要跑步送貨，每天累得氣喘吁吁，包裹還是送不完。",
            "小河狸停下來思考：每個人都有不同的專長，為什麼不組建一支團隊呢？",
            "他邀請飛得最快的貓頭鷹負責山頂急件，跑得穩健的小鹿負責平原配送，自己則專心在倉庫分類打包。",
            "分工合作後，快遞速度比原來快了三倍，森林裡的訂單像雪片般飛來，大家的收入也都增加了。",
            "小河狸自豪地說：一個人走得快，但懂得發揮每個人的長處、合作共贏，才能走得更遠！"
        ],
        "en": [
            "Little Beaver started a forest delivery service, but packing and running alone left him exhausted with delayed parcels.",
            "Beaver paused and thought: everyone has unique strengths, so why not build a team?",
            "He invited fast-flying Owl for mountain express, steady Deer for valley routes, while he organized packages at the hub.",
            "With teamwork and division of labor, deliveries became three times faster, orders poured in, and everyone earned more.",
            "Beaver smiled proudly: working alone is tough, but combining strengths creates a winning team!"
        ]
    },
    {
        "id": "story_035", "level": 3,
        "titles": {"hk": "小豬存錢罐裡的金蘋果樹", "tw": "小豬存錢罐裡的金蘋果樹", "cn": "小猪存钱罐里的金苹果树", "en": "The Golden Apple Tree Investment"},
        "hk": [
            "小豬收到十個金幣的零用錢，如果立刻拿去買糖果，很快就會全部吃光光。",
            "小豬忍住了誘惑，把金幣放進小豬存錢罐裡，每週還幫媽媽打掃院子再存下兩個金幣。",
            "三個月後，他用存下來的金幣買了一棵優質蘋果樹苗，每天悉心澆水施肥。",
            "秋天到了，蘋果樹結滿了又大又甜的紅蘋果，小豬不僅自己吃不完，還把多餘的蘋果拿到市集換回更多金幣。",
            "小豬終於明白什麼是投資：把今天的零用錢變成會長大的資產，未來就會收穫源源不斷的果實！"
        ],
        "en": [
            "Little Pig received ten gold coins. If he spent them all on candy right away, they would vanish in a day.",
            "Pig resisted the temptation, saved the coins in his piggy bank, and added two more each week by helping with chores.",
            "Three months later, he used his savings to buy a young apple tree and watered it carefully every day.",
            "By autumn, the tree was full of sweet red apples. Pig enjoyed them and sold the extra apples at the market for even more coins.",
            "Pig discovered the secret of investing: turning today's savings into growing assets brings harvests year after year!"
        ]
    }
]
from PIL import Image, ImageDraw, ImageFont

COVER_DIR = os.path.abspath("public/reading/assets/covers")
os.makedirs(COVER_DIR, exist_ok=True)

def build_standard_track(sid, lang_key, lang_code, title_hk, paras_hk, title_en, paras_en):
    tokens = []
    t_cur = 0.15
    is_en = (lang_key == "en")
    all_lines = ([title_en] + paras_en) if is_en else ([title_hk] + paras_hk)

    for l_idx, line in enumerate(all_lines):
        units = re.findall(r"[A-Za-z0-9']+|[.,!?;:\"'()-]", line) if is_en else list(line)
        for u in units:
            if not u.strip():
                continue
            is_punct = u in "，。！？；：「」『』、,.!?;:\"'()-"
            dur = 0.12 if is_punct else (0.34 if is_en else 0.26)
            t_hk = u
            t_tw = u
            t_cn = u if is_en else cc_t2s.convert(u)
            disp = u if is_en else (t_cn if lang_key == "cn" else t_hk)
            tokens.append({
                "text": disp,
                "text_hk": t_hk,
                "text_tw": t_tw,
                "text_cn": t_cn,
                "isPunct": is_punct,
                "start": round(t_cur, 3),
                "end": round(t_cur + dur, 3),
                "exactStart": round(t_cur, 3),
                "exactEnd": round(t_cur + dur, 3)
            })
            t_cur += dur
        if l_idx < len(all_lines) - 1:
            tokens.append({"isBreak": True, "text": "\n"})
            t_cur += 0.35

    audio_rel = f"./assets/audio/{sid}_{lang_key}.mp3"
    return {"lang": lang_code, "audioUrl": audio_rel, "exactAudioUrl": audio_rel, "tokens": tokens}

def draw_clean_cover(sid, idx):
    # 標準 400x320 RGB 繪本封面，純幾何矢量插畫，無任何 Emoji 亂碼
    palettes = [
        ((254, 249, 195), (250, 204, 21), (22, 163, 74), "LEMONADE"),   # 檸檬黃 + 翠綠薄荷葉
        ((255, 237, 213), (245, 158, 11), (180, 83, 9), "HONEY BAKERY"), # 蜂蜜金 + 暖棕麵包
        ((224, 242, 254), (56, 189, 248), (239, 68, 68), "MARKET SWAP"), # 天空藍 + 紅白市集帳篷
        ((220, 252, 231), (34, 197, 94), (234, 88, 12), "EXPRESS"),      # 森林綠 + 活力橙快遞車
        ((254, 226, 226), (239, 68, 68), (217, 119, 6), "APPLE TREE")    # 蘋果紅 + 金幣樹
    ]
    bg, main_c, sub_c, badge = palettes[idx % len(palettes)]
    img = Image.new("RGB", (400, 320), bg)
    d = ImageDraw.Draw(img)

    # 柔和背景裝飾圓與白色畫框
    d.ellipse((-40, -40, 140, 140), fill=(255, 255, 255))
    d.ellipse((280, 200, 440, 360), fill=(255, 255, 255))
    d.rounded_rectangle((28, 24, 372, 296), radius=28, fill=(255, 255, 255), outline=main_c, width=4)

    # 中央繪本主題矢量圖標
    cx, cy = 200, 145
    if idx == 0:   # 檸檬汁杯 + 吸管 + 薄荷葉
        d.polygon([(165, 105), (235, 105), (223, 195), (177, 195)], fill=main_c, outline=sub_c, width=3)
        d.line([(212, 105), (228, 72)], fill=(239, 68, 68), width=5)
        d.ellipse((175, 85, 205, 105), fill=sub_c)
    elif idx == 1: # 金黃蜂蜜麵包 + 皇冠頂紋
        d.pieslice((145, 105, 255, 205), start=180, end=360, fill=main_c, outline=sub_c, width=3)
        d.rounded_rectangle((145, 150, 255, 185), radius=12, fill=sub_c)
        d.ellipse((188, 120, 212, 136), fill=(254, 240, 138))
    elif idx == 2: # 雙向交換星芒徽章
        d.ellipse((150, 100, 210, 160), fill=main_c)
        d.ellipse((190, 125, 250, 185), fill=sub_c)
    elif idx == 3: # 森林快遞小貨車
        d.rounded_rectangle((140, 110, 225, 170), radius=10, fill=main_c)
        d.rounded_rectangle((222, 128, 260, 170), radius=8, fill=sub_c)
        d.ellipse((155, 160, 183, 188), fill=(30, 41, 59))
        d.ellipse((225, 160, 253, 188), fill=(30, 41, 59))
    else:          # 金蘋果樹 + 金幣果實
        d.rectangle((190, 145, 210, 195), fill=(146, 64, 14))
        d.ellipse((150, 82, 250, 162), fill=(34, 197, 94))
        d.ellipse((172, 105, 192, 125), fill=main_c)
        d.ellipse((208, 112, 228, 132), fill=sub_c)

    # 底部精緻徽章標籤
    font_path = "/System/Library/Fonts/PingFang.ttc"
    f_badge = ImageFont.truetype(font_path, 16) if os.path.exists(font_path) else ImageFont.load_default()
    d.rounded_rectangle((115, 225, 285, 258), radius=16, fill=main_c)
    d.text((200, 241), f"BIZ STORY · {sid.split('_')[-1]}", fill=(255, 255, 255), font=f_badge, anchor="mm")

    img.save(os.path.join(COVER_DIR, f"{sid}.png"), "PNG")

index_list = [item for item in json.load(open(INDEX_PATH, encoding="utf-8")) if item["id"] not in {s["id"] for s in STORIES_DATA}]

for i, st in enumerate(STORIES_DATA):
    sid = st["id"]
    cover_url = f"/reading/assets/covers/{sid}.png?v=2"
    index_list.append({"id": sid, "level": st["level"], "titles": st["titles"], "cover": cover_url})
    doc = {
        "id": sid,
        "titles": st["titles"],
        "tracks": {
            "hk": build_standard_track(sid, "hk", "zh-HK", st["titles"]["hk"], st["hk"], st["titles"]["en"], st["en"]),
            "tw": build_standard_track(sid, "tw", "zh-TW", st["titles"]["tw"], st["hk"], st["titles"]["en"], st["en"]),
            "cn": build_standard_track(sid, "cn", "zh-CN", st["titles"]["cn"], st["hk"], st["titles"]["en"], st["en"]),
            "en": build_standard_track(sid, "en", "en-US", st["titles"]["hk"], st["hk"], st["titles"]["en"], st["en"]),
        }
    }
    json.dump(doc, open(os.path.join(STORIES_DIR, f"{sid}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    draw_clean_cover(sid, i)

json.dump(index_list, open(INDEX_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("✅ 已按照 story_001 標準結構重構 story_031 ~ story_035 並重新繪製 400x320 矢量繪本封面！")
