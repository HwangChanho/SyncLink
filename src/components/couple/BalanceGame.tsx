/**
 * BalanceGame — 질문 탭 아래 «둘 중 하나». 두 칸 중 하나를 한 번 누르면 끝이고, 둘 다 고르면 서로의 선택이 열린다.
 *
 *   - BalanceView : 그리기만(둘러보기 예시도 이것을 쓴다)
 *   - BalanceGame : 읽기·고르기. 못 읽었거나(서버 준비 전 포함) 문제를 다 풀었으면 아무것도 그리지 않는다
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { balanceToday, type BalancePick, type BalanceState, type BalanceToday } from '@/lib/coupleBalance';
import { toQuestionLocale } from '@/lib/coupleQuestionText';
import { getBalance, pickBalance } from '@/services/coupleBalanceService';

export interface BalanceViewProps {
  today: BalanceToday;
  partnerName: string;
  onPick: (pick: BalancePick) => void;
  /** 저장하지 못했을 때 한 줄 */
  notice?: string | null;
}

export function BalanceView({ today, partnerName, onPick, notice }: BalanceViewProps) {
  const { t, i18n } = useTranslation();
  const labels = today.pair[toQuestionLocale(i18n.language)];
  const { mine, partner } = today;
  // 열린 결과가 실패 문구보다 먼저다 — 바꾸려던 사이 상대가 골라 거절된 경우 결과를 보여 준다
  const line = partner != null ? t(mine === partner ? 'couple.bal_same' : 'couple.bal_diff')
    : notice ?? (mine != null ? t('couple.bal_hint')
        : today.partnerPicked ? t('couple.bal_picked', { name: partnerName }) : null);

  return (
    <View style={styles.wrap} testID="couple-balance">
      <Text style={styles.title} accessibilityRole="header">{t('couple.bal_title')}</Text>
      <View style={styles.row}>
        {([0, 1] as const).map((side) => {
          // 누가 이 칸을 골랐나 — 색만으로 알리지 않고 이름표를 붙인다
          const who = [mine === side ? t('couple.me') : null, partner === side ? partnerName : null].filter((n) => n != null);
          return (
            <Pressable
              key={side}
              onPress={() => onPick(side)}
              disabled={partner != null}
              style={({ pressed }) => [styles.side, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: mine === side, disabled: partner != null }}
              accessibilityLabel={[labels[side], ...who].join(', ')}
              testID={`couple-balance-${side}`}
            >
              <CrayonBox seed={31 + side} fill={mine === side ? CRAYON.highlight : CRAYON.card} style={styles.box}>
                <Text style={styles.label}>{labels[side]}</Text>
              </CrayonBox>
              <Text style={styles.who} numberOfLines={1}>{who.join(' · ')}</Text>
            </Pressable>
          );
        })}
      </View>
      {line != null && <Text style={styles.line} testID="couple-balance-line">{line}</Text>}
    </View>
  );
}

/** 상대를 기다리는 동안 다시 읽는 간격 — 표를 앱이 못 읽어 실시간 신호를 받을 수 없다(102) */
const WAIT_MS = 10_000;

export interface BalanceGameProps {
  spaceId: string;
  partnerName: string;
}

export function BalanceGame({ spaceId, partnerName }: BalanceGameProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<BalanceState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const saving = useRef(false);
  // 고를 때마다 늘어난다 — 고르기 전에 떠난 읽기가 늦게 와서 방금 고른 것을 덮지 않게 한다
  const picks = useRef(0);

  const load = useCallback(async () => {
    const at = picks.current;
    try {
      const next = await getBalance(spaceId);
      if (at === picks.current) setState(next);
    } catch {
      // 처음이면 숨은 채로, 이미 보이고 있으면 보이던 대로 둔다
    }
  }, [spaceId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void load(); });
    return () => sub.remove();
  }, [load]);

  const today = state && balanceToday(state, new Date());
  // 나는 골랐고 상대를 기다린다 — 이 화면을 보고 있을 때만 다시 읽어, 상대가 고르면 저절로 열린다
  const waiting = today != null && today.mine != null && today.partner == null;
  useFocusEffect(useCallback(() => {
    if (!waiting) return undefined;
    // 저장 중에 읽으면 옛 선택이 잠깐 돌아오고, 앱이 뒤에 있으면 볼 사람이 없다 → 그 차례는 쉰다
    const timer = setInterval(() => {
      if (!saving.current && AppState.currentState !== 'background') void load();
    }, WAIT_MS);
    return () => clearInterval(timer);
  }, [waiting, load]));
  if (!state || !today) return null;

  /** 누르는 즉시 칠하고 저장한다. 실패하면 되돌리고 한 줄로 알린다 */
  const pick = async (side: BalancePick) => {
    if (saving.current || side === today.mine) return;
    saving.current = true;
    picks.current += 1;
    setNotice(null);
    setState({ ...state, mine: side });
    try {
      await pickBalance(spaceId, today.round, side);
    } catch {
      setState(state);
      setNotice(t('couple.err_unknown'));
    }
    saving.current = false;
    await load(); // 상대가 먼저 골랐으면 바로 열린다. 그사이 문제가 끝났어도 새 상태가 온다
  };

  return <BalanceView today={today} partnerName={partnerName} onPick={(side) => { void pick(side); }} notice={notice} />;
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginTop: 10 },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  row: { flexDirection: 'row', gap: 12 },
  side: { flex: 1, gap: 6 },
  pressed: { opacity: 0.6 },
  box: { flexGrow: 1, minHeight: 84, paddingHorizontal: 12, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 18, lineHeight: 25, color: CRAYON.ink, textAlign: 'center' },
  who: { fontSize: 13, lineHeight: 18, minHeight: 18, color: CRAYON.inkSub, textAlign: 'center' },
  line: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
});
