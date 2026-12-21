import ActivityKit

/**
 * 실시간 현황의 자료 모양.
 *
 * 🔴 같은 이름·같은 칸의 선언이 위젯 타깃(targets/widget/LiveDrawing.swift)에도 있다 — 시스템이 이름으로 짝을 맞춘다.
 *    한쪽만 고치면 현황이 아예 뜨지 않는다(시험 __tests__/lib/liveDrawing.test.ts 가 둘을 견준다).
 *    값은 서버(supabase/functions/live-drawing)가 푸시에 담아 보낸다.
 */
@available(iOS 16.1, *)
struct LiveDrawingAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// 획 글(src/lib/liveDrawing.ts 의 encodeLive)
    var s: String
    /// 다 그려 보냈나
    var done: Bool
  }
  /// 그리는 사람 이름
  var name: String
  /// «지우님이 그리는 중»(받는 사람 언어)
  var drawing: String
  /// «그림이 도착했어요»
  var done: String
}
