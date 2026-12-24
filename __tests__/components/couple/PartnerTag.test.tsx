/**
 * 상대 이름표 — 상대가 둘 이상일 때만 보인다(하나면 늘 같은 이름이라 글만 늘어난다).
 */
import { render, screen } from '@testing-library/react-native';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { useCoupleStore } from '@/stores/coupleStore';
import type { CoupleSummary } from '@/services/coupleService';

jest.mock('@/components/couple/SwitchPartnerSheet', () => ({ SwitchPartnerSheet: () => null }));

/** 상대 한 명과의 연결 */
const link = (id: string, nickname: string) => ({
  spaceId: id, inviteCode: null, startedOn: null, partner: { id: `u-${id}`, nickname },
}) as unknown as CoupleSummary;

const one = link('a', '도윤');
const two = link('b', '지우');

afterEach(() => useCoupleStore.setState({ couple: null, couples: [] }));

it('상대가 하나면 그리지 않는다', () => {
  useCoupleStore.setState({ couple: one, couples: [one] });
  render(<PartnerTag />);
  expect(screen.queryByTestId('couple-partner-tag')).toBeNull();
});

it('상대가 둘이면 지금 보고 있는 상대 이름을 보인다', () => {
  useCoupleStore.setState({ couple: two, couples: [one, two] });
  render(<PartnerTag />);
  expect(screen.getByText('지우')).toBeTruthy();
  expect(screen.queryByText('도윤')).toBeNull();
});
