/**
 * QuickTodoSheet — 날짜 카드 «+ 할 일»이 여는 작은 시트(2.0).
 *
 * 제목 한 줄만 적고 저장 — 날짜는 고른 날로 정해져 있다. 옛 플래너의 할 일 시트(메모·중요도·분류·첨부)는
 * 커플 화면 원칙(«글은 적게 · 한 번 누름»)에 비해 무거워 쓰지 않는다.
 * 모양·저장 흐름은 공용 CrayonInputSheet(마이 «내 이름»과 같은 시트)에 맡긴다.
 */
import { useTranslation } from 'react-i18next';
import { CrayonInputSheet } from '@/components/couple/CrayonInputSheet';

export interface QuickTodoSheetProps {
  visible: boolean;
  /** 머리 날짜(«12월 20일 (일)») */
  dateLabel: string;
  onClose: () => void;
  /**
   * 저장. 성공하면 true(시트를 닫는다), 실패하면 false.
   * @param title - 다듬은 제목(빈 글자는 오지 않는다)
   */
  onSave: (title: string) => Promise<boolean>;
}

export function QuickTodoSheet({ visible, dateLabel, onClose, onSave }: QuickTodoSheetProps) {
  const { t } = useTranslation();
  return (
    <CrayonInputSheet
      visible={visible}
      title={`${dateLabel} · ${t('couple.c_todo')}`}
      placeholder={t('couple.c_todo_placeholder')}
      onClose={onClose}
      onSave={onSave}
      testID="couple-cal-todo-sheet"
      inputTestID="couple-cal-todo-input"
      saveTestID="couple-cal-todo-save"
    />
  );
}
