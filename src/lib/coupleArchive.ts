/**
 * coupleArchive — 커플 기록 내보내기의 «글 파일»과 보관 기한 계산(2.0 · 연결 끊기, LEAD 12-21).
 *
 * 내보내기 = 사진은 폰 앨범에, 답·그림·일정은 이 HTML 파일 하나에. HTML 로 만드는 까닭: 어느 폰·컴퓨터에서나
 * 바로 열리고, 글자 깨짐이 없고(문자표를 파일 안에 적는다), 앱을 지운 뒤에도 읽을 수 있다.
 */
import type { TFunction } from 'i18next';
import { CRAYON } from '@/constants/coupleTheme';
import { formatDay, formatLocalDate } from './coupleDays';
import { drawingSvg, type Stroke } from './drawing';
import type { SupportedLocale } from './i18n';

/** 끊긴 뒤 보관하는 날수 — 서버(090 my_ended_couples · purge-ended-couples)와 같은 값 */
export const COUPLE_KEEP_DAYS = 90;

/** 서버 couple_archive(090)가 주는 묶음 */
export interface CoupleArchive {
  /** 상대 별명 — 탈퇴했으면 null */
  partner: string | null;
  /** 사귄 날 'YYYY-MM-DD' */
  started_on: string | null;
  photos: { path: string; taken_on: string }[];
  answers: {
    question: { ko: string; en: string | null; ja: string | null; zh: string | null };
    mine: string;
    /** 상대가 아직 답하지 않았으면 null */
    partner: string | null;
  }[];
  drawings: { strokes: Stroke[]; at: string; mine: boolean }[];
  /** 편지(104) — 아직 안 열린 상대 편지는 서버가 뺀다 */
  letters: { body: string; open_on: string; mine: boolean }[];
  events: {
    title: string;
    start_at: string;
    all_day: boolean;
    location: string | null;
    memo: string | null;
    /** true = 내가 넣은 일정 */
    mine: boolean;
  }[];
}

/**
 * 보관이 끝나는 날.
 * @param endedAt - 끊긴 시각(ISO)
 * @param locale  - 화면 언어
 * @returns 그 언어의 날짜 표기(기기 지역 날짜)
 */
export function keepUntil(endedAt: string, locale: string): string {
  const d = new Date(endedAt);
  d.setDate(d.getDate() + COUPLE_KEEP_DAYS);
  return formatDay(formatLocalDate(d), locale);
}

/** 회원이 쓴 글이 태그로 읽히지 않게 바꾼다(줄바꿈은 <br>) */
function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/\n/g, '<br>');
}

/**
 * 답·그림·일정을 한 장짜리 HTML 로 만든다.
 *
 * @param archive - 서버가 준 묶음
 * @param myName  - 내 이름
 * @param locale  - 화면 언어(질문 번역이 없으면 한국어)
 * @param t       - 번역 함수
 * @returns 바깥 파일(글꼴·그림)을 부르지 않는 완성된 HTML
 */
export function buildArchiveHtml(archive: CoupleArchive, myName: string, locale: SupportedLocale, t: TFunction): string {
  const me = esc(myName || t('couple.me'));
  const partner = esc(archive.partner ?? t('couple.q_partner_default'));
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });

  const answers = archive.answers.map((a) => `
    <section class="card">
      <h3>${esc(a.question[locale] ?? a.question.ko)}</h3>
      <p><b class="me">${me}</b>${esc(a.mine)}</p>
      ${a.partner != null ? `<p><b class="you">${partner}</b>${esc(a.partner)}</p>` : ''}
    </section>`).join('');

  const drawings = archive.drawings.map((d) => `
    <figure class="card">${drawingSvg(d.strokes)}<figcaption><b class="${d.mine ? 'me' : 'you'}">${d.mine ? me : partner}</b>${formatDay(formatLocalDate(new Date(d.at)), locale)}</figcaption></figure>`).join('');

  const letters = archive.letters.map((l) => `
    <section class="card"><p><b class="${l.mine ? 'me' : 'you'}">${l.mine ? me : partner}</b>${formatDay(l.open_on, locale)}</p><p>${esc(l.body)}</p></section>`).join('');

  const events = archive.events.map((e) => {
    const start = new Date(e.start_at);
    const when = `${formatDay(formatLocalDate(start), locale)}${e.all_day ? '' : ` ${time.format(start)}`}`;
    const extra = [e.location, e.memo].filter((s): s is string => !!s).map(esc).join('<br>');
    return `<li><span>${when}</span><b class="${e.mine ? 'me' : 'you'}">${e.mine ? me : partner}</b>${esc(e.title)}${extra ? `<small>${extra}</small>` : ''}</li>`;
  }).join('');

  return `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${me} ♥ ${partner}</title>
<style>
body{margin:0;background:${CRAYON.paper};color:${CRAYON.ink};font:16px/1.6 system-ui,sans-serif}
main{max-width:640px;margin:0 auto;padding:32px 20px}
h1{text-align:center;font-size:28px;margin:0}h1 i{color:${CRAYON.coral};font-style:normal}
.since{text-align:center;color:${CRAYON.inkSub};margin:4px 0 0}
h2{font-size:20px;margin:36px 0 12px}h3{font-size:17px;margin:0 0 8px}
.card{background:${CRAYON.card};border:2px solid ${CRAYON.ink};border-radius:18px;padding:16px 18px;margin:0 0 12px;break-inside:avoid}
p{margin:6px 0}b{display:inline-block;margin-right:8px;padding:0 8px;border-radius:9px;font-size:13px}
.me{background:${CRAYON.butter}}.you{background:${CRAYON.sky}}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}figure{margin:0!important}figcaption{font-size:13px;color:${CRAYON.inkSub}}
ul{list-style:none;margin:0;padding:0}li{padding:10px 0;border-bottom:1px dashed ${CRAYON.divider}}
li span{display:block;font-size:13px;color:${CRAYON.inkSub}}small{display:block;color:${CRAYON.inkSub}}
</style></head><body><main>
<h1>${me} <i>♥</i> ${partner}</h1>
${archive.started_on ? `<p class="since">${esc(t('couple.h_since', { date: formatDay(archive.started_on, locale) }))}</p>` : ''}
${answers ? `<h2>${esc(t('couple.x_answers'))}</h2>${answers}` : ''}
${letters ? `<h2>${esc(t('couple.let_title'))}</h2>${letters}` : ''}
${drawings ? `<h2>${esc(t('couple.d_album'))}</h2><div class="grid">${drawings}</div>` : ''}
${events ? `<h2>${esc(t('couple.x_events'))}</h2><ul>${events}</ul>` : ''}
</main></body></html>
`;
}
