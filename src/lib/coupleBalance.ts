/**
 * coupleBalance — «둘 중 하나»(102)의 문제 글과 «오늘 무엇을 보여 줄까» 판정. 서버·화면을 모르는 순수 계산만 둔다.
 */
import { toDateKey } from './calendarRange';
import type { SupportedLocale } from './i18n';

/** 고른 쪽 — 0 = 왼쪽, 1 = 오른쪽(DB couple_balance_picks.pick 과 같다) */
export type BalancePick = 0 | 1;

/** 한 문제의 두 칸 글(언어별) */
export type BalancePair = Record<SupportedLocale, readonly [string, string]>;

/** 한 줄 = 한 문제: [한국어 둘], [영어 둘], [일본어 둘], [중국어 둘] */
const p = (
  ko: readonly [string, string], en: readonly [string, string], ja: readonly [string, string], zh: readonly [string, string],
): BalancePair => ({ ko, en, ja, zh });

/**
 * 문제들. 순서 = 번호(1부터)다. 개수를 바꾸면 서버의 60(106 couple_balance_now)도 함께 바꾼다.
 * 🔴 뒤에만 더한다 — 가운데를 빼거나 순서를 바꾸면 이미 고른 문제의 글이 바뀐다.
 * 네 언어의 같은 칸은 같은 뜻이어야 한다 — 서로 다른 언어로 쓰는 커플도 «통했어요»가 맞아야 한다.
 * 뺀 주제는 오늘의 질문(094)과 같다: 지난 연인 · 결혼·아이 · 돈 사정 · 술 · 외모 · 정치·종교.
 */
export const BALANCE_PAIRS: readonly BalancePair[] = [
  p(['바다', '산'], ['Sea', 'Mountains'], ['海', '山'], ['海边', '山里']),
  p(['국수', '만두'], ['Noodles', 'Dumplings'], ['麺', '餃子'], ['面条', '饺子']),
  p(['아침형', '밤형'], ['Early bird', 'Night owl'], ['朝型', '夜型'], ['早起', '熬夜']),
  p(['전화', '문자'], ['Call', 'Text'], ['電話', 'メッセージ'], ['打电话', '发消息']),
  p(['여름', '겨울'], ['Summer', 'Winter'], ['夏', '冬'], ['夏天', '冬天']),
  p(['집 데이트', '밖 데이트'], ['Date at home', 'Date out'], ['おうちデート', 'おでかけデート'], ['在家约会', '出门约会']),
  p(['영화관', '놀이공원'], ['Movies', 'Theme park'], ['映画館', '遊園地'], ['电影院', '游乐园']),
  p(['단맛', '짠맛'], ['Sweet', 'Salty'], ['甘いもの', 'しょっぱいもの'], ['甜的', '咸的']),
  p(['계획 여행', '즉흥 여행'], ['Planned trip', 'Spontaneous trip'], ['計画した旅', '気ままな旅'], ['计划旅行', '说走就走']),
  p(['강아지', '고양이'], ['Dog', 'Cat'], ['犬', '猫'], ['小狗', '小猫']),
  p(['손 편지', '깜짝 선물'], ['Handwritten letter', 'Surprise gift'], ['手紙', 'サプライズ'], ['手写信', '惊喜礼物']),
  p(['비 오는 날', '눈 오는 날'], ['Rainy day', 'Snowy day'], ['雨の日', '雪の日'], ['下雨天', '下雪天']),
  p(['기차', '비행기'], ['Train', 'Plane'], ['電車', '飛行機'], ['火车', '飞机']),
  p(['커피', '차'], ['Coffee', 'Tea'], ['コーヒー', 'お茶'], ['咖啡', '茶']),
  p(['매일 짧게 보기', '주말에 길게 보기'], ['See you a bit daily', 'All weekend together'], ['毎日少しだけ', '週末にたっぷり'], ['每天见一会儿', '周末见很久']),
  p(['일출', '일몰'], ['Sunrise', 'Sunset'], ['朝日', '夕日'], ['日出', '日落']),
  p(['요리하기', '설거지하기'], ['Cook', 'Do the dishes'], ['料理する', '皿洗いする'], ['做饭', '洗碗']),
  p(['과거로 가기', '미래로 가기'], ['Visit the past', 'Visit the future'], ['過去へ行く', '未来へ行く'], ['回到过去', '去往未来']),
  p(['커플 옷', '커플 신발'], ['Matching shirts', 'Matching shoes'], ['おそろいの服', 'おそろいの靴'], ['情侣装', '情侣鞋']),
  p(['매운맛', '순한맛'], ['Spicy', 'Mild'], ['辛口', '甘口'], ['辣的', '不辣的']),
  p(['캠핑', '호텔'], ['Camping', 'Hotel'], ['キャンプ', 'ホテル'], ['露营', '酒店']),
  p(['사랑해', '보고 싶어'], ['I love you', 'I miss you'], ['大好き', '会いたい'], ['我爱你', '我想你']),
  p(['하늘 날기', '투명해지기'], ['Fly', 'Be invisible'], ['空を飛ぶ', '透明になる'], ['会飞', '会隐身']),
  p(['창가 자리', '통로 자리'], ['Window seat', 'Aisle seat'], ['窓側', '通路側'], ['靠窗', '靠过道']),
  p(['사진 찍기', '눈에 담기'], ['Take photos', 'Just enjoy it'], ['写真に残す', '目に焼きつける'], ['拍照留念', '用眼睛记住']),
  p(['빵', '밥'], ['Bread', 'Rice'], ['パン', 'ごはん'], ['面包', '米饭']),
  p(['먼저 사과하기', '시간 두고 말하기'], ['Say sorry first', 'Talk it out later'], ['先にあやまる', '少し置いて話す'], ['先道歉', '冷静后再谈']),
  p(['산책', '드라이브'], ['Walk', 'Drive'], ['散歩', 'ドライブ'], ['散步', '兜风']),
  p(['맛집 줄 서기', '바로 되는 집'], ['Wait for the best', 'Eat right now'], ['名店に並ぶ', 'すぐ入れる店'], ['排队吃名店', '马上能吃的店']),
  p(['로맨스 영화', '무서운 영화'], ['Romance movie', 'Scary movie'], ['恋愛映画', 'ホラー映画'], ['爱情片', '恐怖片']),
  p(['꽃 받기', '간식 받기'], ['Get flowers', 'Get snacks'], ['花をもらう', 'おやつをもらう'], ['收到花', '收到零食']),
  p(['늦잠', '낮잠'], ['Sleep in', 'Take a nap'], ['朝寝坊', '昼寝'], ['睡懒觉', '睡午觉']),
  p(['도시', '시골'], ['City', 'Countryside'], ['都会', '田舎'], ['城市', '乡村']),
  p(['노래방', '보드게임'], ['Karaoke', 'Board games'], ['カラオケ', 'ボードゲーム'], ['唱歌', '桌游']),
  p(['겉바속촉', '쫀득쫀득'], ['Crispy', 'Chewy'], ['カリカリ', 'もちもち'], ['酥脆', '软糯']),
  p(['함께 운동', '함께 게임'], ['Work out together', 'Play games together'], ['一緒に運動', '一緒にゲーム'], ['一起运动', '一起打游戏']),
  p(['팔짱', '손깍지'], ['Link arms', 'Hold hands'], ['腕を組む', '手をつなぐ'], ['挽胳膊', '十指相扣']),
  p(['치킨', '피자'], ['Fried chicken', 'Pizza'], ['から揚げ', 'ピザ'], ['炸鸡', '披萨']),
  p(['책', '영화'], ['Book', 'Movie'], ['本', '映画'], ['看书', '看电影']),
  p(['미리 준비', '닥치면 하기'], ['Plan ahead', 'Last minute'], ['早めに準備', 'ぎりぎりで'], ['提前准备', '临时抱佛脚']),
  p(['봄 소풍', '가을 산책'], ['Spring picnic', 'Autumn walk'], ['春のピクニック', '秋の散歩'], ['春天野餐', '秋天散步']),
  p(['아이스크림', '케이크'], ['Ice cream', 'Cake'], ['アイス', 'ケーキ'], ['冰淇淋', '蛋糕']),
  p(['칭찬 한마디', '꼭 안아 주기'], ['A kind word', 'A big hug'], ['ほめことば', 'ぎゅっとハグ'], ['一句夸奖', '一个拥抱']),
  p(['같은 메뉴', '다른 메뉴 나누기'], ['Order the same', 'Order different & share'], ['同じメニュー', '別々でシェア'], ['点一样的', '点不同的分着吃']),
  p(['온천', '워터파크'], ['Hot spring', 'Water park'], ['温泉', 'ウォーターパーク'], ['温泉', '水上乐园']),
  p(['조용한 카페', '북적이는 시장'], ['Quiet café', 'Busy market'], ['静かなカフェ', 'にぎやかな市場'], ['安静的咖啡馆', '热闹的集市']),
  p(['해마다 큰 선물', '달마다 작은 선물'], ['One big gift a year', 'A small gift monthly'], ['年に一度の大きな贈り物', '毎月の小さな贈り物'], ['每年一份大礼', '每月一份小礼']),
  p(['햄버거', '샌드위치'], ['Burger', 'Sandwich'], ['ハンバーガー', 'サンドイッチ'], ['汉堡', '三明治']),
  p(['첫날 다시 보기', '십 년 뒤 보기'], ['Rewatch our first day', 'Peek ten years ahead'], ['出会いをもう一度', '十年後をのぞく'], ['重看初次见面', '偷看十年以后']),
  p(['버스', '지하철'], ['Bus', 'Subway'], ['バス', '地下鉄'], ['公交', '地铁']),
  p(['불꽃놀이', '별 보기'], ['Fireworks', 'Stargazing'], ['花火', '星空'], ['看烟花', '看星星']),
  p(['말로 표현', '행동으로 표현'], ['Say it', 'Show it'], ['言葉で伝える', '行動で伝える'], ['用语言表达', '用行动表达']),
  p(['따뜻한 음료', '차가운 음료'], ['Hot drink', 'Iced drink'], ['ホット', 'アイス'], ['热饮', '冷饮']),
  p(['함께 요리', '배달 시키기'], ['Cook together', 'Order in'], ['一緒に料理', '出前をとる'], ['一起做饭', '点外卖']),
  p(['미술관', '수족관'], ['Art museum', 'Aquarium'], ['美術館', '水族館'], ['美术馆', '水族馆']),
  p(['비밀 이벤트', '함께 정하기'], ['Keep it a surprise', 'Decide together'], ['ひみつで準備', '一緒に決める'], ['偷偷准备', '一起决定']),
  p(['딸기', '수박'], ['Strawberry', 'Watermelon'], ['いちご', 'すいか'], ['草莓', '西瓜']),
  p(['자전거', '보트'], ['Bike ride', 'Boat ride'], ['サイクリング', 'ボート'], ['骑车', '划船']),
  p(['음악 듣기', '수다 떨기'], ['Listen to music', 'Chat away'], ['音楽を聴く', 'おしゃべり'], ['听音乐', '聊天']),
  p(['한 달 휴가', '세계 여행 일주일'], ['A month off', 'A week abroad'], ['一か月の休み', '一週間の海外旅行'], ['休假一个月', '出国玩一周']),
];

/** 매운맛 번호의 시작 — 1001 이 매운맛 1번이다(106 과 같은 값) */
const SPICY_BASE = 1000;

/**
 * 매운맛(성인) 문제들. 두 사람이 모두 켰을 때만 서버가 1001~1030 번을 준다(106).
 * 수위(LEAD 12-28): 야릇한 정도까지 — 성행위를 직접 묻거나 노골적인 말은 넣지 않는다(스토어 등급·광고 정책).
 * 🔴 뒤에만 더한다. 개수를 늘리면 106 의 1030 도 함께 늘려야 나온다.
 */
export const SPICY_PAIRS: readonly BalancePair[] = [
  p(['불 끄고', '불 켜고'], ['Lights off', 'Lights on'], ['明かりを消して', '明かりをつけて'], ['关灯', '开灯']),
  p(['목에 키스', '귓가에 속삭임'], ['Kiss on the neck', 'Whisper in the ear'], ['首すじにキス', '耳もとでささやく'], ['吻脖子', '耳边低语']),
  p(['같이 샤워', '같이 늦잠'], ['Shower together', 'Sleep in together'], ['一緒にシャワー', '一緒に朝寝坊'], ['一起洗澡', '一起睡懒觉']),
  p(['천천히 오래', '갑자기 뜨겁게'], ['Slow and long', 'Sudden and hot'], ['ゆっくり長く', '急に熱く'], ['慢慢来', '突然热烈']),
  p(['먼저 유혹하기', '유혹당하기'], ['Seduce', 'Be seduced'], ['誘惑する', '誘惑される'], ['主动诱惑', '被诱惑']),
  p(['뜨거운 밤', '뜨거운 아침'], ['Steamy night', 'Steamy morning'], ['熱い夜', '熱い朝'], ['火热的夜晚', '火热的早晨']),
  p(['눈 뜨고 키스', '눈 감고 키스'], ['Eyes-open kiss', 'Eyes-closed kiss'], ['目を開けてキス', '目を閉じてキス'], ['睁眼接吻', '闭眼接吻']),
  p(['커플 잠옷', '셔츠 한 장만'], ['Matching pajamas', 'Just a shirt'], ['おそろいのパジャマ', 'シャツ一枚だけ'], ['情侣睡衣', '只穿一件衬衫']),
  p(['마사지 해 주기', '마사지 받기'], ['Give a massage', 'Get a massage'], ['マッサージする', 'マッサージされる'], ['给对方按摩', '让对方按摩']),
  p(['야한 농담', '진한 눈빛'], ['Naughty joke', 'Intense gaze'], ['きわどい冗談', '熱い視線'], ['撩人的玩笑', '炽热的眼神']),
  p(['호텔에서 하룻밤', '집에서 하룻밤'], ['A night at a hotel', 'A night at home'], ['ホテルで一夜', 'おうちで一夜'], ['在酒店过夜', '在家过夜']),
  p(['부드러운 키스', '진한 키스'], ['Soft kiss', 'Deep kiss'], ['やさしいキス', '濃いキス'], ['温柔的吻', '深深的吻']),
  p(['뒤에서 안기', '마주 보고 안기'], ['Hug from behind', 'Hug face to face'], ['後ろからハグ', '向き合ってハグ'], ['从背后抱', '面对面抱']),
  p(['영화 보다 키스', '영화 끝나고 키스'], ['Kiss mid-movie', 'Kiss after the movie'], ['映画の途中でキス', '映画のあとでキス'], ['看电影时接吻', '看完电影接吻']),
  p(['향초 켜기', '잔잔한 음악'], ['Light candles', 'Play soft music'], ['キャンドルを灯す', '静かな音楽を流す'], ['点香薰蜡烛', '放轻柔音乐']),
  p(['허리 감싸기', '허벅지에 손 올리기'], ['Arm around the waist', 'Hand on the thigh'], ['腰に手を回す', '太ももに手を置く'], ['搂住腰', '手放在大腿上']),
  p(['살짝 깨물기', '간지럽히기'], ['Gentle bite', 'Tickle'], ['軽くかむ', 'くすぐる'], ['轻轻咬', '挠痒痒']),
  p(['야한 문자 받기', '달콤한 전화 받기'], ['Get a naughty text', 'Get a sweet call'], ['きわどいメッセージをもらう', '甘い電話をもらう'], ['收到撩人短信', '接到甜蜜电话']),
  p(['눈 가리고 키스', '손깍지 끼고 키스'], ['Blindfolded kiss', 'Kiss holding hands'], ['目隠しでキス', '手をつないでキス'], ['蒙着眼接吻', '十指相扣接吻']),
  p(['소파 위', '침대 위'], ['On the sofa', 'In bed'], ['ソファの上', 'ベッドの上'], ['沙发上', '床上']),
  p(['애태우는 쪽', '애타는 쪽'], ['Tease', 'Be teased'], ['じらす', 'じらされる'], ['撩拨对方', '被撩拨']),
  p(['옷 벗겨 주기', '옷 벗는 모습 보기'], ['Undress you', 'Watch you undress'], ['服を脱がせる', '服を脱ぐのを見る'], ['帮对方脱衣', '看对方脱衣']),
  p(['짧게 자주', '길게 가끔'], ['Short and often', 'Long but rare'], ['短くこまめに', '長くたまに'], ['短暂但常常', '长久但偶尔']),
  p(['이불 속 수다', '이불 속 스킨십'], ['Pillow talk', 'Under-the-covers cuddles'], ['布団の中でおしゃべり', '布団の中でスキンシップ'], ['被窝里聊天', '被窝里亲热']),
  p(['욕조에 함께', '수영장에 함께'], ['Bath together', 'Pool together'], ['一緒にお風呂', '一緒にプール'], ['一起泡澡', '一起游泳']),
  p(['쇄골에 키스', '어깨에 키스'], ['Kiss on the collarbone', 'Kiss on the shoulder'], ['鎖骨にキス', '肩にキス'], ['吻锁骨', '吻肩膀']),
  p(['내 판타지 말하기', '네 판타지 듣기'], ['Share my fantasy', 'Hear your fantasy'], ['自分の妄想を話す', '相手の妄想を聞く'], ['说我的幻想', '听你的幻想']),
  p(['아무 말 없이', '계속 속삭이며'], ['Without a word', 'Whispering all along'], ['何も言わずに', 'ずっとささやきながら'], ['一言不发', '不停低语']),
  p(['깜짝 키스', '물어보고 키스'], ['Surprise kiss', 'Ask-first kiss'], ['不意打ちのキス', '聞いてからキス'], ['突然的吻', '问过再吻']),
  p(['새 속옷', '좋은 향수'], ['New lingerie', 'Nice perfume'], ['新しい下着', 'いい香水'], ['新内衣', '好闻的香水']),
];

/** 이 번호가 매운맛인가 */
export const isSpicyRound = (round: number): boolean => round > SPICY_BASE;

/** 서버 상태(106 couple_balance_now 한 행) */
export interface BalanceState {
  /** 지금 문제 번호(1부터) */
  round: number;
  mine: BalancePick | null;
  /** 상대가 지금 문제를 골랐나(무엇인지는 둘 다 고른 뒤에만 온다) */
  partnerPicked: boolean;
  /** 마지막으로 둘 다 고른 문제 */
  last: { round: number; mine: BalancePick; partner: BalancePick; doneAt: string } | null;
  /** 내가 매운맛을 켰나 */
  spicyMine: boolean;
  /** 둘 다 켜서 매운맛이 나오는 중인가 */
  spicyOn: boolean;
}

/** 오늘 보여 줄 문제 */
export interface BalanceToday {
  round: number;
  pair: BalancePair;
  mine: BalancePick | null;
  /** 상대 선택 — 둘 다 고른 뒤에만 */
  partner: BalancePick | null;
  partnerPicked: boolean;
}

/**
 * 오늘 보여 줄 문제를 고른다. 오늘(기기 날짜) 둘 다 끝냈으면 그 결과를 하루 동안 보여 준다(오늘의 질문과 같은 규칙).
 * @param state - 서버 상태
 * @param now   - 지금
 * @returns 이 앱에 글이 없는 번호면 null(다 풀었거나, 새 판에서 늘어난 문제)
 */
export function balanceToday(state: BalanceState, now: Date): BalanceToday | null {
  const { last } = state;
  const done = last && toDateKey(new Date(last.doneAt)) === toDateKey(now) ? last : null;
  const round = done?.round ?? state.round;
  const pair = isSpicyRound(round) ? SPICY_PAIRS[round - SPICY_BASE - 1] : BALANCE_PAIRS[round - 1];
  if (!pair) return null;
  return {
    round, pair,
    mine: done ? done.mine : state.mine,
    partner: done?.partner ?? null,
    partnerPicked: done != null || state.partnerPicked,
  };
}
