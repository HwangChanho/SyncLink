//
//  DrawingWidget.swift — 상대가 보낸 그림(시안 docs/design/couple-2.0/mock-draw.png ②③)
//
//  홈 화면 = 색 그대로 · 잠금 화면 = 한 색으로, 그리기 화면의 점선 띠 안만. 누르면 바로 그리기 화면(답장).
//  자료는 앱의 src/services/widgetDrawingService.ts 가 App Group 에 써 둔다(앱이 꺼져 있어도 조용한 푸시로 깨어나 쓴다).
//

import WidgetKit
import SwiftUI

/// 받은 그림 — src/lib/widgetDrawing.ts 의 WidgetDrawing 과 1:1
private struct ReceivedDrawing: Decodable {
  let strokes: [DrawStroke]
  let name:    String
  /// 보낸 시각 ISO8601(밀리초가 있을 수 있다)
  let at:      String

  /// 오늘이면 «15:44», 아니면 «12/20» — 위젯은 자주 다시 그려지지 않아 «2분 전»은 틀린 채 남는다
  func time(at now: Date) -> String {
    let parser = ISO8601DateFormatter()
    parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    guard let date = parser.date(from: at) ?? ISO8601DateFormatter().date(from: at) else { return "" }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    let c = calendar.dateComponents([.month, .day, .hour, .minute], from: date)
    return calendar.isDate(date, inSameDayAs: now)
      ? String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
      : "\(c.month ?? 0)/\(c.day ?? 0)"
  }
}

/// 위젯 스냅숏에서 이 위젯이 쓰는 글만(앱 언어)
private struct DrawingLabels: Decodable {
  struct Text: Decodable {
    /// 받은 그림이 없을 때 «그림 보내기»
    let draw:  String?
    /// «답장 그리기»
    let reply: String?
  }
  let text: Text?
}

struct DrawingEntry: TimelineEntry {
  let date: Date
  fileprivate let drawing: ReceivedDrawing?
  fileprivate let labels:  DrawingLabels.Text?
}

struct DrawingProvider: TimelineProvider {
  func placeholder(in context: Context) -> DrawingEntry { sample(at: Date()) }

  func getSnapshot(in context: Context, completion: @escaping (DrawingEntry) -> Void) {
    // 위젯 고르기 화면에서는 본보기를, 그 밖에는 실제 자료를 보인다
    completion(context.isPreview ? sample(at: Date()) : load(at: Date()))
  }

  /// 고르기 화면용 본보기 — 상대가 방금 보낸 하트
  private func sample(at date: Date) -> DrawingEntry {
    DrawingEntry(
      date: date,
      drawing: ReceivedDrawing(strokes: Drawing.sample, name: sampleText("도윤"), at: ISO8601DateFormatter().string(from: date)),
      labels: DrawingLabels.Text(draw: nil, reply: sampleText("답장 그리기"))
    )
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<DrawingEntry>) -> Void) {
    let now = Date()
    let entry = load(at: now)
    // 자정이 지나면 «15:44» → «12/21». 새 그림은 앱이 쓰면서 위젯을 다시 그리게 하므로 따로 부르지 않는다.
    let midnight = Calendar.current.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0), matchingPolicy: .nextTime)
    let later = midnight.map { DrawingEntry(date: $0, drawing: entry.drawing, labels: entry.labels) }
    completion(Timeline(entries: [entry, later].compactMap { $0 }, policy: .never))
  }

  private func load(at date: Date) -> DrawingEntry {
    DrawingEntry(
      date: date,
      drawing: decode(ReceivedDrawing.self, WidgetConfig.drawingKey),
      labels: decode(DrawingLabels.self, WidgetConfig.widgetDataKeyV2)?.text
    )
  }

  private func decode<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
    UserDefaults(suiteName: WidgetConfig.appGroupSuite)?.string(forKey: key)
      .flatMap { $0.data(using: .utf8) }
      .flatMap { try? JSONDecoder().decode(type, from: $0) }
  }
}

struct DrawingEntryView: View {
  let entry: DrawingEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let strokes = entry.drawing?.strokes ?? Drawing.sample
    if family == .accessoryRectangular {
      DrawingView(strokes: strokes, band: Drawing.touchesLockBand(strokes) ? Drawing.lockBand : nil, tint: .primary)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else {
      VStack(spacing: 6) {
        DrawingView(strokes: strokes).frame(maxWidth: .infinity, maxHeight: .infinity)
        if let drawing = entry.drawing {
          HStack(spacing: 8) {
            Text("\(drawing.name) · \(drawing.time(at: entry.date))").foregroundColor(.inkSub)
            // 작은 위젯에는 이름·시각만 — 누르면 어차피 답장이다
            if family == .systemLarge {
              Spacer(minLength: 0)
              Text(entry.labels?.reply ?? "답장 그리기").fontWeight(.bold).foregroundColor(.coral)
            }
          }
          .font(.system(size: family == .systemLarge ? 13 : 11))
          .lineLimit(1)
        } else {
          Text(entry.labels?.draw ?? "그림 보내기").font(.system(size: 13, weight: .bold)).foregroundColor(.coral)
        }
      }
    }
  }
}

struct SyncLinkDrawingWidget: Widget {
  let kind = "SyncLinkDrawingWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: DrawingProvider()) { entry in
      DrawingContainer(entry: entry).widgetURL(WidgetConfig.drawURL)
    }
    .configurationDisplayName("그림")
    .description("상대가 보낸 그림이 여기 떠요. 누르면 바로 답장.")
    .supportedFamilies([.systemSmall, .systemLarge, .accessoryRectangular])
    .contentMarginsDisabled()
  }
}

/// 홈 화면은 종이 바탕, 잠금 화면은 바탕 없음
private struct DrawingContainer: View {
  let entry: DrawingEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    if family == .accessoryRectangular {
      DrawingEntryView(entry: entry).clearBackground()
    } else {
      DrawingEntryView(entry: entry).paperBackground()
    }
  }
}
