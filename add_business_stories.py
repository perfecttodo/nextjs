import json, os

STORIES_DIR = os.path.abspath("public/reading/stories")
INDEX_PATH = os.path.join(STORIES_DIR, "index.json")

NEW_STORIES = [
    {
        "id": "story_031", "level": 1,
        "titles": {"hk": "小松鼠的檸檬汁小攤", "tw": "小松鼠的檸檬汁小攤", "cn": "小松鼠的柠檬汁小摊", "en": "Little Squirrel's Lemonade Stand"},
        "paragraphs": {
            "hk": ["炎熱的夏天到了，森林裡的小動物們跑完步都覺得好口渴。", "聰明的小松鼠發現了這個需求，決定在樹蔭下開一間檸檬汁小攤。", "一開始，大家只是路過看一看。小松鼠靈機一動，在杯子裡加了一片清香的薄荷葉，還插上彩色吸管。", "清涼又特別的薄荷檸檬汁立刻吸引了小兔子和小鹿來排隊購買。", "小松鼠很快賺到了第一桶金，他開心地明白：發現別人的需要，並做得比別人更用心，就是好生意！"],
            "cn": ["炎热的夏天到了，森林里的小动物们跑完步都觉得好口渴。", "聪明的小松鼠发现了这个需求，决定在树荫下开一间柠檬汁小摊。", "一开始，大家只是路过看一看。小松鼠灵机一动，在杯子里加了一片清香的薄荷叶，还插上彩色吸管。", "清凉又特别的薄荷柠檬汁立刻吸引了小兔子和小鹿来排队购买。", "小松鼠很快赚到了第一桶金，他开心地明白：发现别人的需要，并做得比别人更用心，就是好生意！"],
            "en": ["Hot summer arrived, and all the forest animals felt very thirsty after running.", "Clever Little Squirrel noticed this need and opened a lemonade stand under a shady tree.", "At first, animals just walked by. Squirrel had a bright idea: he added a fresh mint leaf and a colorful straw.", "The cool and special mint lemonade quickly attracted Little Rabbit and Little Deer to line up.", "Squirrel soon earned his first coins and learned: finding what others need and adding a thoughtful touch makes a great business!"]
        }
    },
    {
        "id": "story_032", "level": 2,
        "titles": {"hk": "小熊的蜂蜜麵包店", "tw": "小熊的蜂蜜麵包店", "cn": "小熊的蜂蜜面包店", "en": "Little Bear's Honey Bakery"},
        "paragraphs": {
            "hk": ["小熊開了一間蜂蜜麵包店，他先拿出小本子仔細計算成本：麵粉要三個硬幣，純天然蜂蜜要兩個硬幣。", "如果每個麵包賣四個硬幣就會虧本，賣十個硬幣大家又買不起。最後小熊定了一個公道的價格：七個硬幣。", "鄰居小狐狸建議他少放一點蜂蜜省成本，但小熊搖搖頭，堅持每天用最新鮮的純蜂蜜烘焙。", "香噴噴的麵包讓小動物們吃過一次就愛上了，每天都帶著朋友來光顧。", "小熊懂得了：算清楚成本與利潤，並用誠信守住品質，才能贏得長久的回頭客。"],
            "cn": ["小熊开了一间蜂蜜面包店，他先拿出小本子仔细计算成本：面粉要三个硬币，纯天然蜂蜜要两个硬币。", "如果每个面包卖四个硬币就会亏本，卖十个硬币大家又买不起。最后小熊定了一个公道的价格：七个硬币。", "邻居小狐狸建议他少放一点蜂蜜省成本，但小熊摇摇头，坚持每天用最新鲜的纯蜂蜜烘焙。", "香喷喷的面包让小动物们吃过一次就爱上了，每天都带着朋友来光顾。", "小熊懂得了：算清楚成本与利润，并用诚信守住品质，才能赢得长久的回头客。"],
            "en": ["Little Bear opened a honey bakery and carefully calculated his costs: three coins for flour and two coins for pure honey.", "Selling at four coins would lose money, while ten coins was too expensive. So Bear set a fair price of seven coins.", "Little Fox suggested using less honey to save money, but Bear refused and insisted on baking with fresh, pure honey.", "The delicious bread won everyone's heart, and animals returned every day with their friends.", "Bear learned that knowing your costs and keeping high quality with honesty builds lasting customer trust."]
        }
    }
]
NEW_STORIES.extend([
    {
        "id": "story_033", "level": 2,
        "titles": {"hk": "小狐狸與小刺蝟的市集交換", "tw": "小狐狸與小刺蝟的市集交換", "cn": "小狐狸与小刺猬的市集交换", "en": "The Forest Market Swap"},
        "paragraphs": {
            "hk": ["森林週末舉辦了跳蚤市集，小狐狸帶著兩盒已經玩膩的木頭積木，卻非常想要一套彩色畫筆。", "不遠處，小刺蝟正抱著一盒全新的彩色畫筆發愁，因為他家裡已經有兩盒畫筆，反而很想玩積木。", "兩人在市集相遇，一聊才發現彼此正好擁有對方最需要的寶貝！", "於是他們高高興興地交換了禮物，沒有花費一個硬幣，兩個人都得到了夢寐以求的東西。", "這就是交易最神奇的地方：讓閒置的物品流動起來，就能創造出雙贏的新價值。"],
            "cn": ["森林周末举办了跳蚤市集，小狐狸带着两盒已经玩腻的木头积木，却非常想要一套彩色画笔。", "不远处，小刺猬正抱着一盒全新的彩色画笔发愁，因为他家里已经有两盒画笔，反而很想玩积木。", "两人在市集相遇，一聊才发现彼此正好拥有对方最需要的宝贝！", "于是他们高高兴兴地交换了礼物，没有花费一个硬币，两个人都得到了梦寐以求的东西。", "这就是交易最神奇的地方：让闲置的物品流动起来，就能创造出双赢的新价值。"],
            "en": ["At the weekend forest market, Little Fox brought two boxes of wooden blocks he no longer played with, wishing for colored pencils.", "Nearby, Little Hedgehog held an extra set of colored pencils, wishing he had wooden blocks to build a castle.", "When they met and talked, they realized each had exactly what the other needed most!", "They happily swapped their items without spending a single coin, and both walked away thrilled.", "That is the magic of trade: when unused items move to those who value them, everyone wins."]
        }
    },
    {
        "id": "story_034", "level": 3,
        "titles": {"hk": "小河狸的森林快遞公司", "tw": "小河狸的森林快遞公司", "cn": "小河狸的森林快递公司", "en": "Little Beaver's Forest Express"},
        "paragraphs": {
            "hk": ["小河狸創辦了森林快遞公司，可是他一個人既要打包又要跑步送貨，每天累得氣喘吁吁，包裹還是送不完。", "小河狸停下來思考：每個人都有不同的專長，為什麼不組建一支團隊呢？", "他邀請飛得最快的貓頭鷹負責山頂急件，跑得穩健的小鹿負責平原配送，自己則專心在倉庫分類打包。", "分工合作後，快遞速度比原來快了三倍，森林裡的訂單像雪片般飛來，大家的收入也都增加了。", "小河狸自豪地說：一個人走得快，但懂得發揮每個人的長處、合作共贏，才能走得更遠！"],
            "cn": ["小河狸创办了森林快递公司，可是他一个人既要打包又要跑步送货，每天累得气喘吁吁，包裹还是送不完。", "小河狸停下来思考：每个人都有不同的专长，为什么不组建一支团队呢？", "他邀请飞得最快的猫头鹰负责山顶急件，跑得稳健的小鹿负责平原配送，自己则专心在仓库分类打包。", "分工合作后，快递速度比原来快了三倍，森林里的订单像雪片般飞来，大家的收入也都增加了。", "小河狸自豪地说：一个人走得快，但懂得发挥每个人的长处、合作共赢，才能走得更远！"],
            "en": ["Little Beaver started a forest delivery service, but packing and running alone left him exhausted with delayed parcels.", "Beaver paused and thought: everyone has unique strengths, so why not build a team?", "He invited fast-flying Owl for mountain express, steady Deer for valley routes, while he organized packages at the hub.", "With teamwork and division of labor, deliveries became three times faster, orders poured in, and everyone earned more.", "Beaver smiled proudly: working alone is tough, but combining strengths creates a winning team!"]
        }
    },
    {
        "id": "story_035", "level": 3,
        "titles": {"hk": "小豬存錢罐裡的金蘋果樹", "tw": "小豬存錢罐裡的金蘋果樹", "cn": "小猪存钱罐里的金苹果树", "en": "The Golden Apple Tree Investment"},
        "paragraphs": {
            "hk": ["小豬收到十個金幣的零用錢，如果立刻拿去買糖果，很快就會全部吃光光。", "小豬忍住了誘惑，把金幣放進小豬存錢罐裡，每週還幫媽媽打掃院子再存下兩個金幣。", "三個月後，他用存下來的金幣買了一棵優質蘋果樹苗，每天悉心澆水施肥。", "秋天到了，蘋果樹結滿了又大又甜的紅蘋果，小豬不僅自己吃不完，還把多餘的蘋果拿到市集換回更多金幣。", "小豬終於明白什麼是投資：把今天的零用錢變成會長大的資產，未來就會收穫源源不斷的果實！"],
            "cn": ["小猪收到十个金币的零用钱，如果立刻拿去买糖果，很快就会全部吃光光。", "小猪忍住了诱惑，把金币放进小猪存钱罐里，每周还帮妈妈打扫院子再存下两个金币。", "三个月后，他用存下来的金币买了一棵优质苹果树苗，每天悉心浇水施肥。", "秋天到了，苹果树结满了又大又甜的红苹果，小猪不仅自己吃不完，还把多余的苹果拿到市集换回更多金币。", "小猪终于明白什么是投资：把今天的零用钱变成会长大的资产，未来就会收获源源不断的果实！"],
            "en": ["Little Pig received ten gold coins. If he spent them all on candy right away, they would vanish in a day.", "Pig resisted the temptation, saved the coins in his piggy bank, and added two more each week by helping with chores.", "Three months later, he used his savings to buy a young apple tree and watered it carefully every day.", "By autumn, the tree was full of sweet red apples. Pig enjoyed them and sold the extra apples at the market for even more coins.", "Pig discovered the secret of investing: turning today's savings into growing assets brings harvests year after year!"]
        }
    }
])
def build_track(paras, lang, audio_url):
    tokens, idx, t_cursor = [], 0, 0.0
    for p_idx, line in enumerate(paras):
        units = line.split(" ") if lang == "en" else list(line)
        for u in units:
            if not u: continue
            is_punct = u in "，。！？；：「」『』、,.!?;:\"'()"
            dur = 0.12 if is_punct else (0.34 if lang == "en" else 0.26)
            tokens.append({"idx": idx, "text": u, "start": round(t_cursor, 3), "end": round(t_cursor + dur, 3), "isPunct": is_punct, "isBreak": False})
            idx += 1; t_cursor += dur
        if p_idx < len(paras) - 1:
            tokens.append({"idx": idx, "text": "\n", "start": round(t_cursor, 3), "end": round(t_cursor + 0.35, 3), "isPunct": False, "isBreak": True})
            idx += 1; t_cursor += 0.35
    return {"audioUrl": audio_url, "tokens": tokens}

index_list = json.load(open(INDEX_PATH, encoding="utf-8"))
existing_ids = {item["id"] for item in index_list}

for st in NEW_STORIES:
    sid, cover_url = st["id"], f"/reading/assets/covers/{st['id']}.png?v=1"
    if sid not in existing_ids:
        index_list.append({"id": sid, "level": st["level"], "titles": st["titles"], "cover": cover_url})
    story_doc = {
        "id": sid, "level": st["level"], "titles": st["titles"], "cover": cover_url,
        "tracks": {k: build_track((st["paragraphs"].get(k) or st["paragraphs"]["hk"]), k, f"/reading/assets/audio/{sid}_{k}.mp3") for k in ("hk", "tw", "cn", "en")}
    }
    json.dump(story_doc, open(os.path.join(STORIES_DIR, f"{sid}.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

json.dump(index_list, open(INDEX_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"✅ 已成功新增 5 篇商業頭腦啟蒙故事（story_031 ~ story_035），目前故事總數：{len(index_list)} 篇！")
