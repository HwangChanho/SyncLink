/** PlayArt — «같이 놀기»의 작은 그림들(36 격자). 크레용 색과 굵은 잉크 선만 쓴다 */
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';

const LINE = { stroke: CRAYON.ink, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** 말풍선 둘 — 텔레파시 */
export const TelepathyArt = ({ size = 36 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 36 36">
    <Path d="M3 7h17v12H10l-4 4v-4H3z" fill={CRAYON.butter} {...LINE} />
    <Path d="M16 16h17v12h-3v4l-4-4H16z" fill={CRAYON.sky} {...LINE} />
  </Svg>
);

/** 도는 화살 — 누가 할까 */
export const SpinArt = ({ size = 36 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 36 36">
    <Circle cx={18} cy={18} r={15} fill={CRAYON.card} {...LINE} />
    <Path d="M18 6l6 12h-3.5v11h-5V18H12z" fill={CRAYON.coral} {...LINE} />
  </Svg>
);

/** 카드 두 장 — 미션 카드 */
export const CardsArt = ({ size = 36 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 36 36">
    <G rotation={-12} origin="14, 19"><Rect x={5} y={7} width={17} height={24} rx={3} fill={CRAYON.sky} {...LINE} /></G>
    <G rotation={10} origin="22, 18"><Rect x={14} y={6} width={17} height={24} rx={3} fill={CRAYON.card} {...LINE} /></G>
    <Path d="M22 21c-6-4-3-8 0-5 3-3 6 1 0 5z" fill={CRAYON.coral} />
  </Svg>
);
