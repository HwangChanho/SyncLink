/**
 * 그림(Android) — 상대가 보낸 가장 새 그림(시안 docs/design/couple-2.0/mock-draw.png ③).
 * 누르면 바로 그리기 화면이 열려 답장할 수 있다. 아직 받은 그림이 없으면 본보기 하트와 «그림 보내기».
 * headless 규칙: 화면 트리·내비게이션이 필요한 것을 import 하지 않는다.
 */
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import { drawingSvg, SAMPLE_DRAWING } from '@/lib/drawing';
import { drawingTime, type WidgetDrawing } from '@/lib/widgetDrawing';
import type { WidgetText } from '@/lib/widgetCouple';
import { DRAW_URI, FILL_COLUMN, FILL_ROW, PAPER_STYLE } from './shared/theme';

interface Props {
  /** 받은 그림. null = 아직 없음 */
  drawing: WidgetDrawing | null;
  /** 앱 언어의 고정 글. null = 앱을 아직 안 열어 봄 */
  text: WidgetText | null;
  width: number;
  height: number;
}

/** 아래 글 줄이 쓰는 높이 */
const CAPTION = 22;
/** 이 폭부터 오른쪽에 «답장 그리기»를 쓴다 */
const REPLY_MIN_WIDTH = 230;

export function DrawingWidget({ drawing, text, width, height }: Props) {
  const side = Math.max(40, Math.floor(Math.min(width - PAPER_STYLE.padding * 2, height - PAPER_STYLE.padding * 2 - CAPTION)));
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: DRAW_URI }} style={PAPER_STYLE}>
      <FlexWidget style={{ ...FILL_COLUMN, width: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
        <SvgWidget svg={drawingSvg(drawing?.strokes ?? SAMPLE_DRAWING)} style={{ width: side, height: side }} />
      </FlexWidget>
      {drawing ? (
        <FlexWidget style={{ width: 'match_parent', height: CAPTION, flexDirection: 'row', alignItems: 'center' }}>
          <TextWidget
            text={`${drawing.name} · ${drawingTime(drawing.at, new Date())}`}
            maxLines={1}
            truncate="END"
            style={{ ...FILL_ROW, fontSize: 12, color: CRAYON.inkSub }}
          />
          {width >= REPLY_MIN_WIDTH && text?.reply != null && (
            <TextWidget text={text.reply} maxLines={1} style={{ fontSize: 12, fontWeight: '700', color: CRAYON.coral, marginLeft: 8 }} />
          )}
        </FlexWidget>
      ) : (
        <FlexWidget style={{ width: 'match_parent', height: CAPTION, alignItems: 'center', justifyContent: 'center' }}>
          <TextWidget text={text?.draw ?? '그림 보내기'} maxLines={1} style={{ fontSize: 13, fontWeight: '700', color: CRAYON.coral }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
