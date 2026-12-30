/**
 * ChipGame — 칩 테이블(12-30 LEAD «칩이 없으면 대용할수 있게»). 카드는 진짜 카드로 치고, 휴대폰 하나를 탁자 가운데 두고 칩만 센다.
 *   - 서버·돈·상품과 아무 상관이 없다. 표는 이 기기에만 남아 나갔다 와도 이어진다
 *   - 규칙은 lib/chipTable, 탁자 그림은 ChipBoard, 여기는 저장·되돌리기·버튼만 맡는다
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { usePairNames } from '@/hooks/usePairNames';
import {
  act, award, canRaiseTo, chipPots, chipValues, deal, newChipTable, playersWithChips, refill, toCall, turnOf, type ChipTable,
} from '@/lib/chipTable';
import '@/lib/chipText';
import { showAlert } from '@/lib/webAlert';
import { Chip, chipLabel, ChipStack } from './Chip';
import { ChipBoard } from './ChipBoard';
import { ChipSetup } from './ChipSetup';

/** 이어하기 저장 키 · 되돌릴 수 있는 횟수 */
const SAVE_KEY = '@uriharu/chip-table';
const UNDO_MAX = 60;

interface Saved { table: ChipTable; startStack: number }

export function ChipGame() {
  const { t } = useTranslation();
  const pair = usePairNames();
  /** undefined = 저장된 것을 읽는 중, null = 아직 시작 전 */
  const [game, setGame] = useState<Saved | null | undefined>(undefined);

  useEffect(() => {
    void AsyncStorage.getItem(SAVE_KEY)
      .then((raw) => setGame(raw ? JSON.parse(raw) as Saved : null))
      .catch(() => setGame(null));
  }, []);

  const save = (next: Saved | null) => {
    setGame(next);
    void (next ? AsyncStorage.setItem(SAVE_KEY, JSON.stringify(next)) : AsyncStorage.removeItem(SAVE_KEY)).catch(() => undefined);
  };

  if (game === undefined) return <CrayonScreen title={t('couple.pl_chips')}>{null}</CrayonScreen>;
  if (!game) {
    return (
      <CrayonScreen title={t('couple.pl_chips')} testID="chip-setup">
        <ChipSetup pair={pair} onStart={(names, startStack, bigBlind) => save({ table: newChipTable(names, startStack, bigBlind), startStack })} />
      </CrayonScreen>
    );
  }
  return (
    <CrayonScreen title={t('couple.pl_chips')} scroll={false} testID="chip-game">
      <Playing table={game.table} startStack={game.startStack} onChange={(table) => save({ ...game, table })} onEnd={() => save(null)} />
    </CrayonScreen>
  );
}

function Playing({ table, startStack, onChange, onEnd }: {
  table: ChipTable; startStack: number; onChange: (table: ChipTable) => void; onEnd: () => void;
}) {
  const { t } = useTranslation();
  const [past, setPast] = useState<readonly ChipTable[]>([]);
  /** 마지막 바뀜이 되돌리기였나 — 칩을 날리지 않는다 */
  const [quiet, setQuiet] = useState(false);
  /** 올리려고 쌓은 칩(콜보다 더 낼 금액) */
  const [pile, setPile] = useState(0);
  /** 이긴 사람 — 팟마다. 앞 팟부터 하나씩 고른다 */
  const [winners, setWinners] = useState<readonly (readonly number[])[]>([]);
  const [picked, setPicked] = useState<readonly number[]>([]);

  const reset = () => { setPile(0); setWinners([]); setPicked([]); };
  const go = (next: ChipTable) => {
    if (next === table) return;
    setPast([...past.slice(1 - UNDO_MAX), table]);
    setQuiet(false);
    reset();
    onChange(next);
  };
  const undo = () => {
    // 고르던 것이 있으면 그것부터 비운다
    if (pile > 0 || winners.length > 0 || picked.length > 0) { reset(); return; }
    const before = past[past.length - 1];
    if (!before) return;
    setPast(past.slice(0, -1));
    setQuiet(true);
    onChange(before);
  };
  const end = () => showAlert(t('couple.pl_c_end'), t('couple.pl_c_end_ask'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('couple.pl_c_end'), style: 'destructive', onPress: onEnd },
  ]);

  // 혼자만 가질 수 있는 팟은 묻지 않는다(award 가 돌려준다)
  const pots = table.phase === 'show' ? chipPots(table) : [];
  const potAt = pots.findIndex((pot, i) => i >= winners.length && pot.eligible.length > 1);
  const pot = pots[potAt];
  const settlePot = () => {
    // 건너뛴 «혼자만의 팟» 자리는 빈 칸으로 채운다
    const filled = [...winners, ...Array.from({ length: potAt - winners.length }, () => []), picked];
    if (pots.some((p, i) => i >= filled.length && p.eligible.length > 1)) { setWinners(filled); setPicked([]); } else go(award(table, filled));
  };

  const seat = turnOf(table);
  const player = seat === null ? undefined : table.players[seat];
  const most = player ? player.bet + player.stack : 0;
  const call = toCall(table);
  const to = Math.min(most, table.currentBet + pile);
  const champion = table.phase === 'over' && playersWithChips(table) < 2 ? table.players.find((p) => p.stack > 0) : undefined;

  let title = t(`couple.pl_c_street_${table.street}`);
  if (champion) title = t('couple.pl_c_champion', { name: champion.name });
  else if (table.phase === 'show') title = t(pots.length > 1 ? 'couple.pl_c_who_won_n' : 'couple.pl_c_who_won', { n: potAt + 1, amount: pot?.amount.toLocaleString() });
  else if (table.phase === 'over') title = t(table.won.some((n) => n > 0) ? 'couple.pl_c_won' : 'couple.pl_c_none', { name: table.players.filter((_, i) => (table.won[i] ?? 0) > 0).map((p) => p.name).join(' · ') });

  return (
    <View style={styles.fill}>
      <Text style={styles.street} testID="chip-title" accessibilityLiveRegion="polite">{title}</Text>
      <ChipBoard
        table={table}
        startStack={startStack}
        quiet={quiet}
        choose={pot ? {
          eligible: pot.eligible, picked,
          onToggle: (i) => setPicked(picked.includes(i) ? picked.filter((s) => s !== i) : [...picked, i]),
        } : null}
        onRefill={(i) => go(refill(table, i, startStack))}
      />
      <View style={styles.panel}>
        {player && (
          <>
            <View style={styles.turnRow}>
              <Text style={styles.turn} numberOfLines={1} testID="chip-turn">{t('couple.pl_turn', { name: player.name })}</Text>
              <ChipStack amount={pile} values={chipValues(startStack)} size={24} max={6} />
              {pile > 0 && <Text style={styles.turn}>+{(to - table.currentBet).toLocaleString()}</Text>}
            </View>
            <View style={styles.tray}>
              {chipValues(startStack).map((value, kind) => (
                <Pressable
                  key={value}
                  onPress={() => setPile(Math.min(pile + value, most - table.currentBet))}
                  disabled={table.currentBet + pile >= most}
                  style={({ pressed }) => [pressed && styles.pressed, table.currentBet + pile >= most && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel={`+${value}`}
                  testID={`chip-add-${kind}`}
                >
                  <Chip kind={kind} label={chipLabel(value)} size={52} />
                </Pressable>
              ))}
              <Pressable onPress={() => setPile(most - table.currentBet)} disabled={most <= table.currentBet} style={({ pressed }) => [styles.allIn, (pressed || most <= table.currentBet) && styles.dim]} accessibilityRole="button" testID="chip-all-in">
                <Text style={styles.allInText}>{t('couple.pl_c_all_in')}</Text>
              </Pressable>
            </View>
            <View style={styles.row}>
              <View style={styles.fold}>
                <CrayonButton label={t('couple.pl_c_fold')} variant="secondary" onPress={() => go(act(table, { kind: 'fold' }))} testID="chip-fold" />
              </View>
              <View style={styles.main}>
                {pile > 0 ? (
                  <CrayonButton
                    label={t(to === most ? 'couple.pl_c_all_in_n' : table.currentBet > 0 ? 'couple.pl_c_raise' : 'couple.pl_c_bet', { n: to.toLocaleString() })}
                    onPress={() => go(act(table, { kind: 'raise', to }))}
                    disabled={!canRaiseTo(table, to)}
                    testID="chip-raise"
                  />
                ) : (
                  <CrayonButton
                    label={call > 0 ? t(call === player.stack ? 'couple.pl_c_all_in_n' : 'couple.pl_c_call', { n: call.toLocaleString() }) : t('couple.pl_c_check')}
                    onPress={() => go(act(table, { kind: 'call' }))}
                    testID="chip-call"
                  />
                )}
              </View>
            </View>
          </>
        )}
        {pot && <CrayonButton label={t(picked.length > 1 ? 'couple.pl_c_split' : 'couple.pl_c_take')} onPress={settlePot} disabled={picked.length === 0} testID="chip-award" />}
        {table.phase === 'over' && (champion
          ? <CrayonButton label={t('couple.pl_c_new')} onPress={onEnd} testID="chip-new" />
          : <CrayonButton label={t('couple.pl_c_next')} onPress={() => go(deal(table))} testID="chip-next" />)}
        <View style={styles.links}>
          <Link label={t('couple.pl_c_undo')} onPress={undo} disabled={past.length === 0 && pile === 0 && picked.length === 0 && winners.length === 0} testID="chip-undo" />
          <Link label={t('couple.pl_c_end')} onPress={end} testID="chip-end" />
        </View>
      </View>
    </View>
  );
}

/** 아래 작은 글 버튼 */
function Link({ label, onPress, disabled = false, testID }: { label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.link, disabled && styles.dim]} accessibilityRole="button" testID={testID}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, paddingHorizontal: 12 },
  street: { textAlign: 'center', fontSize: 16, fontWeight: '700', color: CRAYON.ink, paddingBottom: 6, minHeight: 28 },
  panel: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 8, paddingTop: 10, gap: 10 },
  turnRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8, height: 38 },
  turn: { flexShrink: 1, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink },
  tray: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  allIn: { height: 48, minWidth: 64, borderRadius: 24, borderWidth: 2, borderColor: CRAYON.ink, backgroundColor: CRAYON.butter, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  allInText: { fontSize: 15, fontWeight: '800', color: CRAYON.ink },
  row: { flexDirection: 'row', gap: 10 },
  fold: { flex: 1 },
  main: { flex: 2 },
  pressed: { transform: [{ scale: 0.92 }] },
  dim: { opacity: 0.4 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 28 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  linkText: { fontSize: 15, color: CRAYON.inkSub, textDecorationLine: 'underline' },
});
