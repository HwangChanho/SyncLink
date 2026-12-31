/**
 * MonthGrid — 둘의 캘린더 달력 한 장(2.0 · 시안 docs/design/couple-2.0 «둘의 캘린더»).
 *
 * 칸 하나 = 날짜 숫자(오늘 = 코랄 손그림 동그라미 · 고른 날 = 형광펜 동그라미 · 기념일 = 코랄 숫자)
 *          → 일정·할 일의 줄(제목이 적힌 띠 · 여러 날이면 이어진다 · 할 일은 속 빈 띠) → 그날 사진 한 장(없으면 기념일 이름)
 *          → 줄이 모자란 것의 색 점(색을 안 골랐으면 코랄 = 나 · 하늘 = 상대).
 * 앞뒤 달의 날짜도 채우고 흐리게 그린다 — 달이 바뀌는 주의 일정이 끊기지 않게(12-30 LEAD).
 * 칸을 누르면 그날을 고른다(아래 날짜 카드가 바뀐다). 그리기만 하고 데이터는 받는다.
 */
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { parseLocalDate } from '@/lib/coupleDays';
import type { WeekBar } from '@/lib/coupleCalendar';

/** 칸 높이 — 사진·기념일 이름이 있는 주 / 숫자와 점뿐인 주(낮게 그려 아래 «이 달 일정»이 올라오게). 일정의 줄은 여기에 더해진다 */
const TALL = 64;
const SHORT = 48;
/** 줄(일정) 하나의 자리 높이 · 줄이 시작하는 높이(숫자 바로 아래) */
const LANE = 18;
const LANES_TOP = 30;
/** 사진 칸 크기 */
const COVER = 26;
/** 사진 주소가 없는 칸(예시 화면)의 색 면 — 날짜 숫자로 돌려 쓴다 */
const TILE_COLORS = [CRAYON.coral, CRAYON.sky, CRAYON.butter] as const;

export interface MonthGridProps {
  /** 주들(gridWeeks) — 앞뒤 달 날짜까지 7칸씩 */
  weeks: string[][];
  /** 보는 달 'YYYY-MM' — 이 달이 아닌 칸은 흐리게 */
  month: string;
  /** 오늘 'YYYY-MM-DD' */
  todayKey: string;
  /** 고른 날 'YYYY-MM-DD' */
  selectedKey: string;
  /** 날짜 → 점 색들(dayDots) */
  dots: Record<string, string[]>;
  /** 주마다 일정의 줄(weekBars) — weeks 와 같은 순서 */
  bars: WeekBar[][];
  /** 날짜 → 그날 사진 주소. 값이 null 이면 «사진은 있는데 주소 없음»(예시) → 색 면 */
  covers: Record<string, string | null>;
  /** 날짜 → 기념일 이름(«300일»·«1주년»·직접 넣은 이름) */
  marks: Record<string, string>;
  /** 칸을 눌렀을 때(그날 'YYYY-MM-DD') */
  onSelect: (key: string) => void;
}

export function MonthGrid({ weeks, month, todayKey, selectedKey, dots, bars, covers, marks, onSelect }: MonthGridProps) {
  const { i18n } = useTranslation();

  // 요일 머리 — 일요일부터(1970-01-04 가 일요일). 언어에 맞는 가장 짧은 이름
  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(1970, 0, 4 + i)));
  }, [i18n.language]);
  /** 앞뒤 달 칸을 읽어 줄 이름(«11월 30일») — 숫자만으로는 이 달 날짜와 헷갈린다 */
  const otherDay = useMemo(() => new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric' }), [i18n.language]);

  return (
    <View testID="couple-cal-grid">
      <View style={styles.weekRow}>
        {weekdays.map((w, i) => (
          <Text key={i} style={styles.weekday}>{w}</Text>
        ))}
      </View>
      {weeks.map((week, wi) => {
        const lines = bars[wi] ?? [];
        const lanes = Math.max(0, ...lines.map((b) => b.lane + 1));
        const tall = week.some((key) => key in covers || marks[key] != null);
        // 앞뒤 달 칸은 첫 주의 앞쪽이거나 마지막 주의 뒤쪽 — 한 덩어리로 이어져 있다
        const others = week.flatMap((key, i) => (key.startsWith(month) ? [] : [i]));
        const height = { height: (tall ? TALL : SHORT) + lanes * LANE };
        return (
        <View key={wi} style={styles.weekRow}>
          {week.map((key) => {
            const day = Number(key.slice(8, 10));
            const name = key.startsWith(month) ? String(day) : otherDay.format(parseLocalDate(key) ?? undefined);
            const mark = marks[key];
            const hasCover = key in covers;
            const cover = covers[key] ?? null;
            const dot = dots[key];
            const isToday = key === todayKey;
            const isSelected = key === selectedKey;
            return (
              <Pressable
                key={key}
                style={[styles.cell, height]}
                onPress={() => onSelect(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={mark ? `${name} · ${mark}` : name}
                testID={`couple-cal-day-${key}`}
              >
                <View style={[styles.num, isSelected && styles.numSelected, isToday && styles.numToday]}>
                  <Text style={[styles.numText, mark != null && styles.numMark]}>{day}</Text>
                </View>
                {lanes > 0 && <View style={{ height: lanes * LANE - 2 }} />}
                {/* 사진이 먼저, 없으면 기념일 이름(사진이 있는 날의 기념일은 숫자 색과 날짜 카드로 보인다) */}
                {hasCover ? (
                  cover ? (
                    <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" cachePolicy="memory-disk" />
                  ) : (
                    <View style={[styles.cover, { backgroundColor: TILE_COLORS[day % TILE_COLORS.length], opacity: 0.75 }]} />
                  )
                ) : mark != null ? (
                  <Text style={styles.markText} numberOfLines={1}>{mark}</Text>
                ) : null}
                <View style={styles.dots}>
                  {dot?.map((color) => <View key={color} style={[styles.dot, { backgroundColor: color }]} />)}
                </View>
              </Pressable>
            );
          })}
          {/* 줄은 칸 위에 얹기만 한다 — 누름은 아래 칸이 받는다 */}
          {lines.map((b) => (
            <View
              key={b.id}
              style={[styles.bar, {
                top: LANES_TOP + b.lane * LANE,
                left: `${(b.from / 7) * 100}%`,
                width: `${((b.to - b.from + 1) / 7) * 100}%`,
              }]}
              testID="couple-cal-bar"
            >
              {/* 글씨가 읽히게 색을 옅게 깐다 */}
              <View style={[styles.barFill, b.todo ? [styles.barTodo, { borderColor: b.tint }] : { backgroundColor: `${b.tint}99` }, b.starts && styles.barStart, b.ends && styles.barEnd]}>
                <Text style={styles.barText} numberOfLines={1} ellipsizeMode="clip">{b.title}</Text>
              </View>
            </View>
          ))}
          {/* 앞뒤 달 칸 위에 종이색을 얇게 덮어 숫자·줄·점·사진을 함께 흐리게 */}
          {others[0] !== undefined && (
            <View
              style={[styles.veil, { left: `${(others[0] / 7) * 100}%`, width: `${(others.length / 7) * 100}%` }]}
              testID="couple-cal-other-month"
            />
          )}
        </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, color: CRAYON.inkSub, paddingBottom: 6 },
  cell: { flex: 1, alignItems: 'center', paddingTop: 2, gap: 2 },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  numSelected: { backgroundColor: CRAYON.highlight },
  numToday: { borderWidth: 2, borderColor: CRAYON.coral },
  numText: { fontSize: 13, color: CRAYON.ink, fontVariant: ['tabular-nums'] },
  numMark: { color: CRAYON.coral, fontWeight: '700' },
  cover: { width: COVER, height: COVER, borderRadius: 6, borderWidth: 2, borderColor: '#FFFFFF' },
  markText: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 11, lineHeight: 13, color: CRAYON.coral, maxWidth: '100%' },
  bar: { position: 'absolute', height: LANE - 2, pointerEvents: 'none' },
  barFill: { flex: 1, justifyContent: 'center', paddingHorizontal: 3, overflow: 'hidden' },
  barTodo: { borderWidth: 1.5, paddingHorizontal: 2, backgroundColor: CRAYON.card },
  barStart: { marginLeft: 2, borderTopLeftRadius: 5, borderBottomLeftRadius: 5 },
  barEnd: { marginRight: 2, borderTopRightRadius: 5, borderBottomRightRadius: 5 },
  barText: { fontSize: 11, lineHeight: 14, color: CRAYON.ink },
  veil: { position: 'absolute', top: 0, bottom: 0, backgroundColor: CRAYON.paper, opacity: 0.6, pointerEvents: 'none' },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
