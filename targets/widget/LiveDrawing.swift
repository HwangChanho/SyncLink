//
//  LiveDrawing.swift — 상대가 그리는 동안 Dynamic Island·잠금 화면에 획이 더해진다(시안 mock-island.png ②③④)
//
//  서버(supabase/functions/live-drawing)가 푸시로 띄우고 고치고 끝낸다. 앱 쪽 짝 = modules/live-drawing.
//  Dynamic Island 는 iPhone 14 Pro 이후, 그 밖의 iPhone 은 잠금 화면 카드만. 누르면 우리 낙서장이 열린다.
//

import ActivityKit
import WidgetKit
import SwiftUI

/// 🔴 modules/live-drawing/ios/LiveDrawingAttributes.swift 와 이름·칸이 같아야 한다(시스템이 이름으로 짝을 맞춘다).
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

/// 잠금 화면 카드 — 왼쪽 그림, 오른쪽 한 줄
struct LiveDrawingCard: View {
  let strokes: [DrawStroke]
  let title: String
  /// 지금 그리는 중(코랄 점)
  let live: Bool

  var body: some View {
    HStack(spacing: 16) {
      DrawingView(strokes: strokes)
        .frame(width: 104, height: 104)
        .background(RoundedRectangle(cornerRadius: 14).fill(Color.card))
      HStack(spacing: 7) {
        if live { Circle().fill(Color.coral).frame(width: 9, height: 9) }
        Text(title).font(.system(size: 17, weight: .bold)).foregroundColor(.ink).lineLimit(3).minimumScaleFactor(0.8)
      }
      Spacer(minLength: 0)
    }
    .padding(14)
    .environment(\.colorScheme, .light)
  }
}

/// 펼친 Dynamic Island — 검은 바탕이라 잉크색 획은 흰색으로
struct LiveDrawingIsland: View {
  let strokes: [DrawStroke]
  let title: String
  let live: Bool

  var body: some View {
    HStack(spacing: 18) {
      DrawingView(strokes: strokes, ink: .white).frame(width: 110, height: 110)
      HStack(spacing: 7) {
        if live { Circle().fill(Color.coral).frame(width: 9, height: 9) }
        Text(title).font(.system(size: 17, weight: .bold)).foregroundColor(.white).lineLimit(3).minimumScaleFactor(0.8)
      }
      Spacer(minLength: 0)
    }
  }
}

@available(iOS 16.2, *)
struct LiveDrawing: Widget {
  /// 누르면 여는 곳 — 사진 탭의 «그림» 칸
  private static let album = URL(string: "synclink://photos?tab=drawings")

  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LiveDrawingAttributes.self) { context in
      LiveDrawingCard(strokes: Drawing.decode(context.state.s), title: Self.title(context), live: Self.live(context))
        .activityBackgroundTint(.paper)
        .activitySystemActionForegroundColor(.ink)
        .widgetURL(Self.album)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          LiveDrawingIsland(strokes: Drawing.decode(context.state.s), title: Self.title(context), live: Self.live(context))
        }
      } compactLeading: {
        HeartShape().fill(Color.coral).frame(width: 17, height: 16)
      } compactTrailing: {
        HStack(spacing: 3) {
          Text(context.attributes.name).lineLimit(1).frame(maxWidth: 56, alignment: .trailing)
          Image(systemName: context.state.done ? "checkmark" : "pencil")
        }
        .font(.system(size: 13, weight: .semibold))
      } minimal: {
        HeartShape().fill(Color.coral).frame(width: 15, height: 14)
      }
      .widgetURL(Self.album)
      .keylineTint(.coral)
    }
  }

  private static func title(_ context: ActivityViewContext<LiveDrawingAttributes>) -> String {
    context.state.done ? context.attributes.done : context.attributes.drawing
  }

  /// 3분 동안 새 획이 없으면(서버의 stale-date) 점을 내린다 — 상대가 앱을 그냥 꺼 버린 경우
  private static func live(_ context: ActivityViewContext<LiveDrawingAttributes>) -> Bool {
    !context.state.done && !context.isStale
  }
}
