import json, os

RAW_PATH = "raw_stories/bilingual/stories.json"
os.makedirs(os.path.dirname(RAW_PATH), exist_ok=True)
raw_list = json.load(open(RAW_PATH, encoding="utf-8")) if os.path.exists(RAW_PATH) else []

BIZ_ITEMS = [
    {
        "id": "story_031",
        "level": 1,
        "title_zh": "小松鼠|的|檸檬汁|小攤",
        "title_en": "Little Squirrel's Lemonade Stand",
        "zh": "\n".join([
            "炎熱|的|夏天|到了|，|森林裡|的|小動物們|跑完步|都|覺得|好|口渴|。",
            "聰明|的|小松鼠|發現了|這個|需求|，|決定|在|樹蔭下|開|一間|檸檬汁|小攤|。",
            "一開始|，|大家|只是|路過|看一看|。|小松鼠|靈機一動|，|在|杯子裡|加了|一片|清香|的|薄荷葉|，|還|插上|彩色|吸管|。",
            "清涼|又|特別|的|薄荷|檸檬汁|立刻|吸引了|小兔子|和|小鹿|來|排隊|購買|。",
            "小松鼠|很快|賺到了|第一桶金|，|他|開心地|明白|：|發現|別人|的|需要|，|並|做得|比|別人|更|用心|，|就是|好|生意|！"
        ]),
        "en": "\n".join([
            "Hot summer arrived, and all the forest animals felt very thirsty after running.",
            "Clever Little Squirrel noticed this need and opened a lemonade stand under a shady tree.",
            "At first, animals just walked by. Squirrel had a bright idea: he added a fresh mint leaf and a colorful straw.",
            "The cool and special mint lemonade quickly attracted Little Rabbit and Little Deer to line up.",
            "Squirrel soon earned his first coins and learned: finding what others need and adding a thoughtful touch makes a great business!"
        ])
    },
    {
        "id": "story_032",
        "level": 2,
        "title_zh": "小熊|的|蜂蜜|麵包店",
        "title_en": "Little Bear's Honey Bakery",
        "zh": "\n".join([
            "小熊|開了|一間|蜂蜜|麵包店|，|他|先|拿出|小本子|仔細|計算|成本|：|麵粉|要|三個|硬幣|，|純天然|蜂蜜|要|兩個|硬幣|。",
            "如果|每個|麵包|賣|四個|硬幣|就|會|虧本|，|賣|十個|硬幣|大家|又|買不起|。|最後|小熊|定了|一個|公道|的|價格|：|七個|硬幣|。",
            "鄰居|小狐狸|建議|他|少放|一點|蜂蜜|省|成本|，|但|小熊|搖搖頭|，|堅持|每天|用|最新鮮|的|純蜂蜜|烘焙|。",
            "香噴噴|的|麵包|讓|小動物們|吃過|一次|就|愛上了|，|每天|都|帶著|朋友|來|光顧|。",
            "小熊|懂得了|：|算清楚|成本|與|利潤|，|並|用|誠信|守住|品質|，|才能|贏得|長久|的|回頭客|。"
        ]),
        "en": "\n".join([
            "Little Bear opened a honey bakery and carefully calculated his costs: three coins for flour and two coins for pure honey.",
            "Selling at four coins would lose money, while ten coins was too expensive. So Bear set a fair price of seven coins.",
            "Little Fox suggested using less honey to save money, but Bear refused and insisted on baking with fresh, pure honey.",
            "The delicious bread won everyone's heart, and animals returned every day with their friends.",
            "Bear learned that knowing your costs and keeping high quality with honesty builds lasting customer trust."
        ])
    },
    {
        "id": "story_033",
        "level": 2,
        "title_zh": "小狐狸|與|小刺蝟|的|市集|交換",
        "title_en": "The Forest Market Swap",
        "zh": "\n".join([
            "森林|週末|舉辦了|跳蚤|市集|，|小狐狸|帶著|兩盒|已經|玩膩|的|木頭|積木|，|卻|非常|想要|一套|彩色|畫筆|。",
            "不遠處|，|小刺蝟|正|抱著|一盒|全新|的|彩色|畫筆|發愁|，|因為|他|家裡|已經|有|兩盒|畫筆|，|反而|很|想玩|積木|。",
            "兩人|在|市集|相遇|，|一聊|才|發現|彼此|正好|擁有|對方|最|需要|的|寶貝|！",
            "於是|他們|高高興興地|交換了|禮物|，|沒有|花費|一個|硬幣|，|兩個人|都|得到了|夢寐以求|的|東西|。",
            "這|就是|交易|最|神奇|的|地方|：|讓|閒置|的|物品|流動|起來|，|就|能|創造出|雙贏|的|新價值|。"
        ]),
        "en": "\n".join([
            "At the weekend forest market, Little Fox brought two boxes of wooden blocks he no longer played with, wishing for colored pencils.",
            "Nearby, Little Hedgehog held an extra set of colored pencils, wishing he had wooden blocks to build a castle.",
            "When they met and talked, they realized each had exactly what the other needed most!",
            "They happily swapped their items without spending a single coin, and both walked away thrilled.",
            "That is the magic of trade: when unused items move to those who value them, everyone wins."
        ])
    },
    {
        "id": "story_034",
        "level": 3,
        "title_zh": "小河狸|的|森林|快遞|公司",
        "title_en": "Little Beaver's Forest Express",
        "zh": "\n".join([
            "小河狸|創辦了|森林|快遞|公司|，|可是|他|一個人|既要|打包|又要|跑步|送貨|，|每天|累得|氣喘吁吁|，|包裹|還是|送不完|。",
            "小河狸|停下來|思考|：|每個人|都|有|不同|的|專長|，|為什麼|不|組建|一支|團隊|呢|？",
            "他|邀請|飛得|最快|的|貓頭鷹|負責|山頂|急件|，|跑得|穩健|的|小鹿|負責|平原|配送|，|自己|則|專心|在|倉庫|分類|打包|。",
            "分工|合作|後|，|快遞|速度|比|原來|快了|三倍|，|森林裡|的|訂單|像|雪片般|飛來|，|大家|的|收入|也|都|增加了|。",
            "小河狸|自豪地|說|：|一個人|走得快|，|但|懂得|發揮|每個人|的|長處|、|合作|共贏|，|才能|走得|更遠|！"
        ]),
        "en": "\n".join([
            "Little Beaver started a forest delivery service, but packing and running alone left him exhausted with delayed parcels.",
            "Beaver paused and thought: everyone has unique strengths, so why not build a team?",
            "He invited fast-flying Owl for mountain express, steady Deer for valley routes, while he organized packages at the hub.",
            "With teamwork and division of labor, deliveries became three times faster, orders poured in, and everyone earned more.",
            "Beaver smiled proudly: working alone is tough, but combining strengths creates a winning team!"
        ])
    },
    {
        "id": "story_035",
        "level": 3,
        "title_zh": "小豬|存錢罐裡|的|金蘋果樹",
        "title_en": "The Golden Apple Tree Investment",
        "zh": "\n".join([
            "小豬|收到|十個|金幣|的|零用錢|，|如果|立刻|拿去|買|糖果|，|很快|就|會|全部|吃光光|。",
            "小豬|忍住了|誘惑|，|把|金幣|放進|小豬|存錢罐裡|，|每週|還|幫|媽媽|打掃|院子|再|存下|兩個|金幣|。",
            "三個月|後|，|他|用|存下來|的|金幣|買了|一棵|優質|蘋果|樹苗|，|每天|悉心|澆水|施肥|。",
            "秋天|到了|，|蘋果樹|結滿了|又大又甜|的|紅蘋果|，|小豬|不僅|自己|吃不完|，|還|把|多餘|的|蘋果|拿到|市集|換回|更多|金幣|。",
            "小豬|終於|明白|什麼|是|投資|：|把|今天|的|零用錢|變成|會|長大|的|資產|，|未來|就|會|收穫|源源不斷|的|果實|！"
        ]),
        "en": "\n".join([
            "Little Pig received ten gold coins. If he spent them all on candy right away, they would vanish in a day.",
            "Pig resisted the temptation, saved the coins in his piggy bank, and added two more each week by helping with chores.",
            "Three months later, he used his savings to buy a young apple tree and watered it carefully every day.",
            "By autumn, the tree was full of sweet red apples. Pig enjoyed them and sold the extra apples at the market for even more coins.",
            "Pig discovered the secret of investing: turning today's savings into growing assets brings harvests year after year!"
        ])
    }
]

existing = {x["id"] for x in raw_list}
for b in BIZ_ITEMS:
    if b["id"] not in existing:
        raw_list.append(b)

json.dump(raw_list, open(RAW_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"✅ 已將 5 篇帶 '|' 人工分詞標記的商業故事寫入 {RAW_PATH}（目前共 {len(raw_list)} 篇）！")
