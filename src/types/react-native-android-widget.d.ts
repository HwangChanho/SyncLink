/**
 * Minimal ambient declarations for react-native-android-widget.
 *
 * The package ships its own types when installed via `npm install`, but
 * we keep this stub in the repo so:
 *   - TypeScript passes on iOS-only / web-only contributors who haven't
 *     run `npm install` since the package was added.
 *   - The exact symbols we use are documented here as the integration
 *     contract.
 *
 * Once the package is installed, these declarations are merged with the
 * package's own .d.ts (TS uses declaration merging for `declare module`).
 *
 * Sprint 19 TASK-1900.
 */

declare module 'react-native-android-widget' {
  import type { ReactElement, ReactNode } from 'react';

  // ─── Widget components ────────────────────────────────────────────────────

  interface FlexWidgetStyle {
    width?:           number | 'match_parent' | 'wrap_content';
    height?:          number | 'match_parent' | 'wrap_content';
    flex?:            number;
    flexDirection?:   'row' | 'column';
    justifyContent?:  'flex-start' | 'flex-end' | 'center' | 'space-between' | 'space-around';
    /** 라이브러리가 아는 값은 셋뿐이다. row 에서 비우면 글자끼리 밑줄이 맞는다(LinearLayout 기본) */
    alignItems?:      'flex-start' | 'flex-end' | 'center';
    backgroundColor?: string;
    padding?:         number;
    paddingTop?:      number;
    paddingBottom?:   number;
    paddingLeft?:     number;
    paddingRight?:    number;
    paddingVertical?:   number;
    paddingHorizontal?: number;
    margin?:          number;
    marginTop?:       number;
    marginBottom?:    number;
    marginVertical?:  number;
    marginHorizontal?: number;
    marginRight?:     number;
    marginLeft?:      number;
    borderRadius?:    number;
    borderWidth?:     number;
    borderColor?:     string;
  }

  /**
   * Tap handling, shared by every widget element.
   *
   * `OPEN_APP` and `OPEN_URI` are handled natively by the package and never
   * reach the task handler. Any other string is delivered to
   * registerWidgetTaskHandler as a `WIDGET_CLICK` carrying `clickActionData`.
   */
  interface ClickActionProps {
    clickAction?:     'OPEN_APP' | 'OPEN_URI' | string;
    clickActionData?: Record<string, unknown>;
  }

  interface TextWidgetStyle {
    fontSize?:   number;
    /** android assets/fonts 의 파일 이름(확장자 없이) — app.json 플러그인 fonts 로 넣는다 */
    fontFamily?: string;
    fontWeight?: '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900';
    color?:      string;
    textAlign?:  'left' | 'center' | 'right';
    // flex 는 없다 — 라이브러리가 FlexWidget 에서만 읽는다(12-21, 여기 적혀 있어 글자가 사라지는 결함을 놓쳤다)
    marginLeft?:   number;
    marginRight?:  number;
    marginTop?:    number;
    marginBottom?: number;
  }

  interface SvgWidgetStyle {
    width:         number;
    height:        number;
    marginLeft?:   number;
    marginRight?:  number;
    marginTop?:    number;
    marginBottom?: number;
  }

  export const FlexWidget: (
    props: ClickActionProps & { style?: FlexWidgetStyle; children?: ReactNode },
  ) => ReactElement;
  export const TextWidget: (
    props: ClickActionProps & {
      text: string;
      maxLines?: number;
      /** 없으면 넘친 글이 «…» 없이 잘린다 */
      truncate?: 'START' | 'MIDDLE' | 'END';
      /** false = 휴대폰 글자 크기 설정을 따르지 않음(자리가 정해진 숫자용) */
      allowFontScaling?: boolean;
      style?: TextWidgetStyle;
    },
  ) => ReactElement;
  /** svg = SVG 문서 문자열 */
  export const SvgWidget: (
    props: ClickActionProps & { svg: string; style: SvgWidgetStyle },
  ) => ReactElement;

  // ─── Headless task ────────────────────────────────────────────────────────

  export type WidgetAction =
    | 'WIDGET_ADDED'
    | 'WIDGET_UPDATE'
    | 'WIDGET_RESIZED'
    | 'WIDGET_DELETED'
    | 'WIDGET_CLICK';

  export interface WidgetInfo {
    widgetName: string;
    width:      number;
    height:     number;
  }

  export interface WidgetTaskHandlerProps {
    widgetInfo:   WidgetInfo;
    widgetAction: WidgetAction;
    renderWidget: (component: ReactElement) => void;
    /** Set only when widgetAction is 'WIDGET_CLICK'. */
    clickAction?:     string;
    /** Payload attached to the tapped element's clickActionData. */
    clickActionData?: Record<string, unknown>;
  }

  export function registerWidgetTaskHandler(
    handler: (props: WidgetTaskHandlerProps) => void | Promise<void>,
  ): void;

  /** 🔴 renderWidget 은 꼭 있어야 한다 — 빼면 실행 중에 조용히 실패한다 */
  export function requestWidgetUpdate(opts: {
    widgetName: string;
    renderWidget: (info: WidgetInfo) => Promise<ReactElement> | ReactElement;
    widgetNotFound?: () => void;
  }): Promise<void>;
}
