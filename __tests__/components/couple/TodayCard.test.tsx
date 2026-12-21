/** 홈 «오늘» 카드 — 아직 못 읽었을 때 «비었다»고 말하지 않는다(켠 직후 «+ 일정 넣기»가 번쩍였다) */
import React from 'react';
import { render } from '@testing-library/react-native';
import { TodayCard } from '@/components/couple/home/TodayCard';

const card = (loading: boolean) => <TodayCard items={[]} loading={loading} onCompleteTodo={jest.fn()} onOpen={jest.fn()} />;

it('읽는 동안은 빈 자리만, 다 읽었는데 없으면 일정 넣기를 보인다', () => {
  const view = render(card(true));
  expect(view.queryByText(/h_today_empty|일정 넣기/)).toBeNull();
  view.rerender(card(false));
  expect(view.getByText(/h_today_empty|일정 넣기/)).toBeTruthy();
});
