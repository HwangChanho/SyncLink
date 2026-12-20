/**
 * MonthGrid — 둘의 캘린더 달력 한 장(2.0 · 시안 docs/design/couple-2.0 «둘의 캘린더»).
 *
 * 칸 하나 = 날짜 숫자(오늘 = 코랄 손그림 동그라미 · 고른 날 = 형광펜 동그라미 · 기념일 = 코랄 숫자)
 *          → 그날 사진 한 장(없으면 기념일 이름) → 누가 넣었는지 색 점(코랄 = 나 · 하늘 = 상대).
 * 칸을 누르면 그날을 고른다(아래 날짜 카드가 바뀐다). 그리기만 하고 데이터는 받는다.
 */
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import type { MonthCell } from '@/lib/coupleCalendar';

/** 칸 높이 — 숫자 + 사진(또는 기념일 이름) + 점이 들어간다. 모든 주가 같은 높이 */
const CELL_HEIGHT = 64;
/** 사진 칸 크기 */
const COVER = 26;
/** 사진 주소가 없는 칸(예시 화면)의 색 면 — 날짜 숫자로 돌려 쓴다 */
const TILE_COLORS = [CRAYON.coral, CRAYON.sky, CRAYON.butter] as const;

export interface MonthGridProps {
  /** 주들(monthWeeks) */
  weeks: MonthCell[][];
  /** 오늘 'YYYY-MM-DD' */
  todayKey: string;
  /** 고른 날 'YYYY-MM-DD' */
  selectedKey: string;
  /** 날짜 → 그날 일정·할 일을 누가 넣었나 */
  dots: Record<string, { me: boolean; partner: boolean }>;
  /** 날짜 → 그날 사진 주소. 값이 null 이면 «사진은 있는데 주소 없음»(예시) → 색 면 */
  covers: Record<string, string | null>;
  /** 날짜 → 기념일 이름(«300일»·«1주년»·직접 넣은 이름) */
  marks: Record<string, string>;
  /** 칸을 눌렀을 때(그날 'YYYY-MM-DD') */
  onSelect: (key: string) => void;
}

export function MonthGrid({ weeks, todayKey, selectedKey, dots, covers, marks, onSelect }: MonthGridProps) {
  const { i18n } = useTranslation();

  // 요일 머리 — 일요일부터(1970-01-04 가 일요일). 언어에 맞는 가장 짧은 이름
  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(1970, 0, 4 + i)));
  }, [i18n.language]);

  return (
    <View testID="couple-cal-grid">
      <View style={styles.weekRow}>
        {weekdays.map((w, i) => (
          <Text key={i} style={styles.weekday}>{w}</Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} style={styles.weekRow}>
          {Array.from({ length: 7 }, (_, ci) => {
            const key = week[ci] ?? null;
            if (key == null) return <View key={ci} style={styles.cell} />;
            const day = Number(key.slice(8, 10));
            const mark = marks[key];
            const hasCover = key in covers;
            const cover = covers[key] ?? null;
            const dot = dots[key];
            const isToday = key === todayKey;
            const isSelected = key === selectedKey;
            return (
              <Pressable
                key={ci}
                style={styles.cell}
                onPress={() => onSelect(key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={mark ? `${day} · ${mark}` : String(day)}
                testID={`couple-cal-day-${key}`}
              >
                <View style={[styles.num, isSelected && styles.numSelected, isToday && styles.numToday]}>
                  <Text style={[styles.numText, mark != null && styles.numMark]}>{day}</Text>
                </View>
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
                  {dot?.me && <View style={[styles.dot, { backgroundColor: CRAYON.coral }]} />}
                  {dot?.partner && <View style={[styles.dot, { backgroundColor: CRAYON.sky }]} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11, color: CRAYON.inkSub, paddingBottom: 6 },
  cell: { flex: 1, height: CELL_HEIGHT, alignItems: 'center', paddingTop: 2, gap: 2 },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  numSelected: { backgroundColor: CRAYON.highlight },
  numToday: { borderWidth: 2, borderColor: CRAYON.coral },
  numText: { fontSize: 13, color: CRAYON.ink, fontVariant: ['tabular-nums'] },
  numMark: { color: CRAYON.coral, fontWeight: '700' },
  cover: { width: COVER, height: COVER, borderRadius: 6, borderWidth: 2, borderColor: '#FFFFFF' },
  markText: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 11, lineHeight: 13, color: CRAYON.coral, maxWidth: '100%' },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
