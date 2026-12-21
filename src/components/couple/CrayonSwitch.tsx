/**
 * CrayonSwitch — 크레용 색 스위치. 켜짐 = 코랄, 꺼짐 = 옅은 선 색, 손잡이 = 카드색.
 * react-native-web 은 켜졌을 때 손잡이 색을 thumbColor 가 아니라 activeThumbColor(웹 전용)로 받는다 —
 * 안 주면 기본 초록이 나온다.
 */
import { Platform, Switch } from 'react-native';
import { CRAYON } from '@/constants/coupleTheme';

export interface CrayonSwitchProps {
  value: boolean;
  onChange: (value: boolean) => void;
  /** 화면 읽기 이름(줄 이름과 같게) */
  label: string;
  disabled?: boolean | undefined;
  testID?: string | undefined;
}

export function CrayonSwitch({ value, onChange, label, disabled, testID }: CrayonSwitchProps) {
  return (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ false: CRAYON.divider, true: CRAYON.coral }}
      thumbColor={CRAYON.card}
      ios_backgroundColor={CRAYON.divider}
      accessibilityLabel={label}
      testID={testID}
      {...(Platform.OS === 'web' ? { activeThumbColor: CRAYON.card } : {})}
    />
  );
}
