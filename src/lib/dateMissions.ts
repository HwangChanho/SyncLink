/**
 * dateMissions — «미션 카드»의 글. 만났을 때 바로 할 수 있고, 돈·술·외모·신체 접촉 강요가 없는 가벼운 것만.
 */
import type { SupportedLocale } from './i18n';

const m = (ko: string, en: string, ja: string, zh: string): Record<SupportedLocale, string> => ({ ko, en, ja, zh });

export const DATE_MISSIONS: readonly Record<SupportedLocale, string>[] = [
  m('지금 이 자리에서 둘이 셀카 한 장', 'Take a selfie together right here', '今ここでふたりの自撮りを1枚', '就在这里拍一张合照'),
  m('서로 고마웠던 일 하나씩 말하기', 'Tell each other one thing you’re thankful for', 'ありがとうと思ったことをひとつずつ話す', '各说一件感谢对方的事'),
  m('손잡고 10분 걷기', 'Walk hand in hand for 10 minutes', '手をつないで10分歩く', '牵手散步10分钟'),
  m('상대가 좋아하는 노래 한 곡 끝까지 같이 듣기', 'Listen to your partner’s favorite song to the end', '相手の好きな曲を最後まで一緒に聴く', '一起听完对方喜欢的一首歌'),
  m('1분 동안 서로의 얼굴 그리기', 'Draw each other’s face in one minute', '1分でお互いの顔を描く', '用1分钟画对方的脸'),
  m('처음 만난 날 기억나는 것 세 가지 말하기', 'Name three things you remember from the day you met', '初めて会った日の思い出を3つ話す', '说出第一次见面时记得的三件事'),
  m('다음에 같이 갈 곳 하나 정하고 일정에 넣기', 'Pick your next outing and put it on the calendar', '次に行く場所を決めて予定に入れる', '定下下次要去的地方并加进日程'),
  m('30초 동안 웃지 않고 눈 마주치기', 'Hold eye contact for 30 seconds without laughing', '30秒笑わずに見つめ合う', '对视30秒不许笑'),
  m('상대 말투 흉내 내기', 'Imitate the way your partner talks', '相手の話し方をまねする', '模仿对方说话的语气'),
  m('휴대폰 20분 내려놓기', 'Put your phones away for 20 minutes', 'スマホを20分置いておく', '放下手机20分钟'),
  m('서로에게 별명 새로 지어 주기', 'Give each other a new nickname', 'お互いに新しいあだ名をつける', '给对方起一个新昵称'),
  m('가위바위보, 진 사람이 마실 것 가져오기', 'Rock-paper-scissors: loser gets the drinks', 'じゃんけんで負けた人が飲み物を持ってくる', '猜拳，输的人去拿喝的'),
  m('가장 웃겼던 추억 하나씩 꺼내기', 'Share your funniest memory together', 'いちばん笑った思い出をひとつずつ', '各讲一个最好笑的回忆'),
  m('상대 장점 다섯 가지를 쉬지 않고 말하기', 'Say five things you like about your partner without pausing', '相手のいいところを5つ続けて言う', '一口气说出对方的五个优点'),
  m('같은 하늘 사진 한 장씩 찍어 비교하기', 'Each take a photo of the sky and compare', '同じ空を1枚ずつ撮って見くらべる', '各拍一张天空的照片比一比'),
  m('상대가 고른 메뉴 그대로 먹기', 'Eat exactly what your partner picks', '相手が選んだメニューをそのまま食べる', '吃对方点的菜'),
  m('어릴 때 꿈 이야기하기', 'Talk about your childhood dreams', '子どものころの夢を話す', '聊聊小时候的梦想'),
  m('둘만의 악수 만들기', 'Invent a secret handshake', 'ふたりだけの握手を作る', '发明一个只属于你们的握手方式'),
  m('어깨 1분씩 주물러 주기', 'Give each other a one-minute shoulder rub', '1分ずつ肩をもむ', '互相揉肩1分钟'),
  m('처음 보는 길로 돌아가기', 'Take a street you’ve never walked before', '通ったことのない道を歩いてみる', '走一条没走过的路'),
  m('올해 같이 하고 싶은 것 세 가지 정하기', 'Pick three things to do together this year', '今年一緒にしたいことを3つ決める', '定下今年想一起做的三件事'),
  m('끝말잇기, 진 사람이 노래 한 소절', 'Play a word game: loser sings a line', 'しりとりで負けた人がワンフレーズ歌う', '玩词语接龙，输的人唱一句'),
  m('상대에게 나중에 열릴 편지 한 통 쓰기', 'Write a letter that opens later', 'あとで開く手紙を1通書く', '写一封以后才能打开的信'),
  m('눈 감고 상대가 주는 간식 맞히기', 'Close your eyes and guess the snack', '目を閉じて相手がくれるおやつを当てる', '闭上眼猜对方喂的零食'),
];

/** 0..count-1 을 섞은 순서 — 한 바퀴 도는 동안 같은 것이 다시 나오지 않는다 */
export function shuffled(count: number, random: () => number = Math.random): number[] {
  const list = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j] as number, list[i] as number];
  }
  return list;
}
