/**
 * CardHold — 아직 못 읽은 카드의 자리만 잡아 둔다(보이지 않고 눌리지 않고 읽히지 않는다).
 *
 * 앱을 켤 때 카드가 하나씩 끼어들며 아래 카드를 밀어 내리는 튐을 막는다. 높이를 숫자로 적지 않고
 * 실제 카드를 투명하게 그려, 글자 크기·언어가 달라도 자리가 맞는다.
 *
 * @param children - 자리를 잡을 카드(빈 값으로 그린 것)
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

export function CardHold({ children }: { children: ReactNode }) {
  return (
    <View style={styles.hold} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  hold: { opacity: 0, pointerEvents: 'none' },
});
