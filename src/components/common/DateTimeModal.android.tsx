/**
 * DateTimeModal(Android) — 날짜 창 → 시간 창을 하나씩 연다. 우리 시트는 띄우지 않는다.
 *
 * 🔴 iOS 처럼 시트 안에 <DateTimePicker> 를 두면 안 된다. Android 에서는 그 부품이 화면이 아니라 OS 창이라
 *    둘이 한꺼번에 뜨고, onChange 가 새 함수로 바뀔 때마다(=다시 그릴 때마다) 창이 또 열린다.
 *    그래서 명령형 DateTimePickerAndroid 로 한 번만 연다.
 *
 * 어느 창에서든 «취소»면 아무것도 바꾸지 않는다. props 는 DateTimeModal.tsx 와 같다.
 */
import { useEffect } from 'react';
import { Keyboard } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import type { DateTimeModalProps } from './DateTimeModal';

export function DateTimeModal({ visible, initialValue, allDay = false, minimumDate, onCancel, onConfirm }: DateTimeModalProps) {
  useEffect(() => {
    if (!visible) return undefined;
    // 화면을 떠난 뒤 늦게 온 답은 버린다
    let alive = true;
    // 글칸에 커서가 남아 있으면 창이 바뀌는 사이 자판이 다시 올라와 시간 창 아래쪽을 덮는다
    Keyboard.dismiss();
    /** 가장 이른 때보다 앞이면 그때로 맞춘다(끝 < 시작 막기) */
    const finish = (picked: Date) => onConfirm(minimumDate && picked < minimumDate ? minimumDate : picked);

    DateTimePickerAndroid.open({
      mode: 'date',
      value: initialValue,
      ...(minimumDate ? { minimumDate } : {}),
      onChange: (event, day) => {
        if (!alive) return;
        if (event.type !== 'set' || !day) { onCancel(); return; }
        const picked = new Date(day);
        picked.setHours(initialValue.getHours(), initialValue.getMinutes(), 0, 0);
        if (allDay) { finish(picked); return; }
        DateTimePickerAndroid.open({
          mode: 'time',
          value: picked,
          is24Hour: true, // 앱의 시각 표기(19:00)와 같게
          onChange: (timeEvent, time) => {
            if (!alive) return;
            if (timeEvent.type !== 'set' || !time) { onCancel(); return; }
            picked.setHours(time.getHours(), time.getMinutes(), 0, 0);
            finish(picked);
          },
        });
      },
    });

    return () => {
      alive = false;
      void DateTimePickerAndroid.dismiss('date');
      void DateTimePickerAndroid.dismiss('time');
    };
    // 열릴 때 한 번만 — 다른 값이 바뀌었다고 창을 다시 열면 안 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return null;
}
