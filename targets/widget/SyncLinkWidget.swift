//
//  SyncLinkWidget.swift — 우리하루 아이폰·아이패드 위젯(2.0 크레용 다이어리)
//
//  홈 화면
//    - 우리 둘(SyncLinkWidget): 작게 = 함께한 날 · 중간 = + 오늘의 질문 · 크게 = 이번 달 + 할 일 두 줄
//    - 달력(SyncLinkCalendarWidget): 크게 = 한 달 + 디데이·오늘 일정 · 아이패드 초대형 = 한 달 + 둘·오늘
//    - 할 일(SyncLinkCheckWidget): 홈 화면에서 바로 체크
//  잠금 화면(SyncLinkLockScreenWidget): 동그라미 = 날수 · 네모 = 오늘의 질문 · 한 줄 = 날수
//
//  그림(SyncLinkDrawingWidget) — DrawingWidget.swift 에 따로 있다(자료도 따로).
//
//  🔴 kind 문자열은 바꾸지 말 것 — 이미 놓인 위젯이 모두 깨진다.
//  ⚠️ 뷰 안에서 Date() 를 쓰지 말 것 — WidgetKit 은 자정 뒤 모습을 미리 그려 두므로 entry.date 로 세야 한다.
//
//  자료는 앱의 src/services/widgetDataService.ts 가 App Group 에 써 둔다.
//  모양의 짝 = src/widgets/(Android) · 시안 = docs/design/couple-2.0/mock-widget.png
//

import WidgetKit
import SwiftUI
import AppIntents

// MARK: - Shared constants

// Wrapped in a caseless enum so the file contains no top-level bindings,
// which keeps `@main` happy under stricter Swift toolchains.
enum WidgetConfig {
  static let appGroupSuite = "group.io.synclink.app.widget"
  static let widgetDataKey = "synclink.widgetSnapshot.v1"
  /// v2 adds `done` on todos. Read first, with v1 as fallback so a widget that
  /// wakes up before the updated app has written v2 still renders.
  static let widgetDataKeyV2 = "synclink.widgetSnapshot.v2"
  /// Checkbox taps waiting for the app to push them to Supabase.
  /// The extension has no session, so queueing here is the only option.
  static let pendingTogglesKey = "synclink.widgetPendingToggles.v1"
  /// 상대가 보낸 그림(src/lib/widgetDrawing.ts 의 WIDGET_DRAWING_KEY)
  static let drawingKey = "synclink.widgetDrawing.v1"
  /// 그림 그리기 화면
  static let drawURL = URL(string: "synclink://couple/draw")
  /// 오늘의 질문 탭(app.json scheme)
  static let questionURL = URL(string: "synclink://question")
  /// 캘린더 탭 — 할 일도 여기 있다
  static let calendarURL = URL(string: "synclink://calendar")
}

// MARK: - Snapshot model (mirror of WidgetSnapshot in widgetDataService.ts)

private struct WidgetSnapshot: Decodable {
  let events: [WidgetEvent]
  let todos:  [WidgetTodo]
  let totals: Totals
  /// 옛 앱(1.5.x)이 써 둔 자료에는 없다 → 앱을 한 번 열 때까지 «시작하기»
  let couple: WidgetCouple?
  let text:   WidgetText?

  struct Totals: Decodable {
    let events: Int
    let todos:  Int
  }

  static let empty = WidgetSnapshot(events: [], todos: [], totals: Totals(events: 0, todos: 0), couple: nil, text: nil)

  /// 앱 언어의 고정 글(없으면 한국어)
  var labels: WidgetText { text ?? .korean }
}

/// 둘의 자료 — src/lib/widgetCouple.ts 의 WidgetCouple 과 1:1
private struct WidgetCouple: Decodable {
  let names:      String
  let startedOn:  String?
  let milestones: [Milestone]
  let question:   Question?

  struct Milestone: Decodable {
    let date:  String
    /// «1주년까지»
    let until: String
    /// «오늘은 1주년!»
    let today: String
  }

  struct Question: Decodable {
    let dateKey: String
    let today:   QuestionText
    /// dateKey 다음 날부터(자정이 지나면 새 질문이 열린다)
    let later:   QuestionText
  }
}

private struct QuestionText: Decodable {
  let title: String
  let line:  String
}

/// 위젯 고정 글 — src/lib/widgetCouple.ts 의 WidgetText 와 1:1
private struct WidgetText: Decodable {
  let locale:    String
  /// 날수 틀 «{n}일»
  let days:      String
  let todo:      String
  let todoEmpty: String
  let start:     String
  let pickDate:  String

  static let korean = WidgetText(
    locale: "ko", days: "{n}일", todo: "할 일", todoEmpty: "다 했어요", start: "시작하기", pickDate: "사귄 날 정하기"
  )
}

private struct WidgetEvent: Decodable, Identifiable {
  let id:        String
  let title:     String
  /// "HH:mm", 하루 종일이면 ""
  let startTime: String
  /// 코랄 = 나 · 하늘 = 상대(앱이 정해 보낸다)
  let color:     String
  let dateKey:   String?
  /// 이름표 글 — «나» 또는 상대 이름. 옛 자료에는 없다
  var who:       String? = nil
}

private struct WidgetTodo: Decodable, Identifiable {
  let id:      String
  let title:   String
  let overdue: Bool
  /// Optional because v1 payloads (and any build before the checkbox feature)
  /// don't carry it. Absent means "not done" — v1 only ever emitted pending todos.
  let done:    Bool?

  var isDone: Bool { done ?? false }

  /// Copy with a flipped completion state, used to paint a queued tap
  /// optimistically before the app has synced it.
  func withDone(_ value: Bool) -> WidgetTodo {
    WidgetTodo(id: id, title: title, overdue: overdue, done: value)
  }
}

// MARK: - Pending toggle queue (widget → app)

/// One checkbox tap recorded in the widget extension.
private struct PendingToggle: Codable {
  let todoId: String
  let done:   Bool
  /// ISO8601 timestamp — the app resolves duplicates by taking the latest.
  let at:     String
}

/// Read/append the queue the app drains on launch.
///
/// Why a queue at all: an App Intent runs inside the widget extension, which has
/// no JS runtime and no Supabase session. It cannot write to the server itself,
/// so it records intent here and the app replays it
/// (`drainWidgetPendingToggles` in widgetDataService.ts).
private enum PendingToggleStore {

  static func load() -> [PendingToggle] {
    guard
      let defaults = UserDefaults(suiteName: WidgetConfig.appGroupSuite),
      let raw = defaults.string(forKey: WidgetConfig.pendingTogglesKey),
      let data = raw.data(using: .utf8)
    else { return [] }
    return (try? JSONDecoder().decode([PendingToggle].self, from: data)) ?? []
  }

  static func append(todoId: String, done: Bool) {
    guard let defaults = UserDefaults(suiteName: WidgetConfig.appGroupSuite) else { return }
    var queue = load()
    let stamp = ISO8601DateFormatter().string(from: Date())
    queue.append(PendingToggle(todoId: todoId, done: done, at: stamp))
    guard
      let data = try? JSONEncoder().encode(queue),
      let json = String(data: data, encoding: .utf8)
    else { return }
    defaults.set(json, forKey: WidgetConfig.pendingTogglesKey)
    defaults.synchronize()
  }

  /// Latest desired state per todo. Several taps on one row collapse to the last.
  static func latestByTodo() -> [String: Bool] {
    var result: [String: Bool] = [:]
    var stamps: [String: String] = [:]
    for t in load() {
      if let prev = stamps[t.todoId], prev > t.at { continue }
      stamps[t.todoId] = t.at
      result[t.todoId] = t.done
    }
    return result
  }
}

// MARK: - 날짜 계산 — 앱(coupleDays.ts)과 같은 규칙: 사귄 날 = 1일, 기기 지역 날짜

private enum Day {
  /// 앱이 쓰는 날짜 글자는 늘 그레고리력이다(기기 달력이 불기·일본력이어도)
  static let calendar: Calendar = {
    var c = Calendar(identifier: .gregorian)
    c.timeZone = .current
    return c
  }()

  /// "yyyy-MM-dd"
  static func key(_ date: Date) -> String {
    let c = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
  }

  /// "yyyy-MM-dd" → 그날 0시. 형식이 다르면 nil
  static func parse(_ key: String) -> Date? {
    let p = key.split(separator: "-").compactMap { Int($0) }
    guard p.count == 3 else { return nil }
    return calendar.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
  }

  /// 두 날짜 사이 날 수(같은 날 0)
  static func between(_ from: Date, _ to: Date) -> Int {
    calendar.dateComponents([.day], from: calendar.startOfDay(for: from), to: calendar.startOfDay(for: to)).day ?? 0
  }

  /// 다음 0시
  static func nextMidnight(after date: Date) -> Date? {
    calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: date))
  }
}

/// 그리는 날의 «둘» — 날수 · 기념일 한 줄 · 질문. Android 의 readWidgetCouple 과 같은 규칙.
private struct CoupleToday {
  let names:     String
  /// 사귄 날이 없거나 미래면 nil
  let days:      Int?
  let milestone: String?
  /// 오늘이 기념일인가 — 위젯이 축하 모습으로 바뀐다
  let party:     Bool
  let question:  QuestionText?

  init?(_ couple: WidgetCouple?, at date: Date) {
    guard let couple else { return nil }
    let today = Day.key(date)
    names = couple.names
    days = couple.startedOn.flatMap(Day.parse).map { Day.between($0, date) + 1 }.flatMap { $0 >= 1 ? $0 : nil }
    // 오늘인 것이 고정한 것(맨 앞)보다 먼저다 — widgetCouple.ts 의 readWidgetCouple 과 같은 규칙
    if let next = couple.milestones.first(where: { $0.date == today }) ?? couple.milestones.first(where: { $0.date >= today }), let day = Day.parse(next.date) {
      let left = Day.between(date, day)
      milestone = left == 0 ? next.today : "\(next.until) D-\(left)"
      party = left == 0
    } else {
      milestone = nil
      party = false
    }
    question = couple.question.map { today > $0.dateKey ? $0.later : $0.today }
  }
}

// MARK: - 표본 — 위젯 고르기 화면에 보이는 본보기(실제 자료 아님)

/// Localizable.strings 에서 기기 언어의 글을 찾는다(열쇠 = 한국어)
func sampleText(_ key: String) -> String { NSLocalizedString(key, comment: "") }

private extension WidgetSnapshot {
  /// 앱을 아직 안 열었거나 커플 연결 전이어도 고르기 화면이 비어 보이지 않게 한다.
  /// - Parameter now: 날수·달력 점을 맞출 기준 시각
  static func sample(at now: Date) -> WidgetSnapshot {
    let calendar = Day.calendar
    /// 오늘에서 n 일 떨어진 날의 열쇠
    func key(_ n: Int) -> String { Day.key(calendar.date(byAdding: .day, value: n, to: now) ?? now) }
    // 사귄 날 = 1일이므로 311일 전이면 오늘이 312일
    let started = calendar.date(byAdding: .day, value: -311, to: now) ?? now
    let anniversary = calendar.date(byAdding: .year, value: 1, to: started) ?? now
    let mine = "#EE8577", partner = "#93C1E0"
    let movie = sampleText("영화 보기"), dinner = sampleText("저녁 약속")
    let question = QuestionText(title: sampleText("오늘의 질문") + " #12", line: sampleText("내 차례예요"))
    return WidgetSnapshot(
      events: [
        WidgetEvent(id: "s1", title: movie, startTime: "19:00", color: mine, dateKey: key(0), who: sampleText("나")),
        WidgetEvent(id: "s2", title: dinner, startTime: "18:30", color: partner, dateKey: key(0), who: sampleText("도윤")),
        WidgetEvent(id: "s3", title: dinner, startTime: "18:30", color: partner, dateKey: key(-9)),
        WidgetEvent(id: "s4", title: movie, startTime: "20:00", color: mine, dateKey: key(-4)),
        WidgetEvent(id: "s5", title: dinner, startTime: "19:00", color: partner, dateKey: key(3)),
        WidgetEvent(id: "s6", title: movie, startTime: "15:00", color: mine, dateKey: key(8)),
      ],
      todos: [
        WidgetTodo(id: "t1", title: sampleText("장보기"), overdue: false, done: true),
        WidgetTodo(id: "t2", title: sampleText("영화표 예매"), overdue: false, done: false),
      ],
      totals: Totals(events: 6, todos: 2),
      couple: WidgetCouple(
        names: sampleText("지우") + " ♥ " + sampleText("도윤"),
        startedOn: Day.key(started),
        milestones: [.init(date: Day.key(anniversary), until: sampleText("1주년까지"), today: sampleText("1주년까지"))],
        question: .init(dateKey: Day.key(now), today: question, later: question)
      ),
      text: WidgetText(
        locale: Bundle.main.preferredLocalizations.first ?? "ko",
        days: sampleText("{n}일"), todo: sampleText("할 일"), todoEmpty: "", start: "", pickDate: ""
      )
    )
  }
}

// MARK: - TimelineEntry

struct SnapshotEntry: TimelineEntry {
  let date:     Date
  fileprivate let snapshot: WidgetSnapshot
}

// MARK: - Provider

struct Provider: TimelineProvider {

  func placeholder(in context: Context) -> SnapshotEntry {
    let now = Date()
    return SnapshotEntry(date: now, snapshot: .sample(at: now))
  }

  func getSnapshot(in context: Context, completion: @escaping (SnapshotEntry) -> Void) {
    let now = Date()
    // 위젯 고르기 화면에서는 본보기를, 그 밖에는 실제 자료를 보인다
    completion(SnapshotEntry(date: now, snapshot: context.isPreview ? .sample(at: now) : loadSnapshot()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SnapshotEntry>) -> Void) {
    let now = Date()
    let snapshot = loadSnapshot()
    // 자정 모습을 미리 깔아 둔다 — 새로 부르기가 늦어도 날수·오늘 표시는 0시에 바뀐다.
    let dates = [now, Day.nextMidnight(after: now)].compactMap { $0 }
    // 30-minute reload as a baseline; the host app calls
    // WidgetCenter.reloadAllTimelines() on real changes for instant updates.
    completion(Timeline(
      entries: dates.map { SnapshotEntry(date: $0, snapshot: snapshot) },
      policy: .after(now.addingTimeInterval(1800))
    ))
  }

  private func loadSnapshot() -> WidgetSnapshot {
    guard let defaults = UserDefaults(suiteName: WidgetConfig.appGroupSuite) else { return .empty }

    // v2 first (has `done`), v1 as fallback for the window between an app
    // update and its first snapshot write.
    for key in [WidgetConfig.widgetDataKeyV2, WidgetConfig.widgetDataKey] {
      if
        let raw = defaults.string(forKey: key),
        let data = raw.data(using: .utf8),
        let snap = try? JSONDecoder().decode(WidgetSnapshot.self, from: data)
      {
        return applyPendingToggles(to: snap)
      }
    }
    return .empty
  }

  /// Paint queued taps on top of the stored snapshot.
  ///
  /// Without this the checkbox would spring back the moment WidgetKit redraws:
  /// the tap only lives in the queue until the app next runs, and the snapshot
  /// on disk still says the todo is pending.
  private func applyPendingToggles(to snapshot: WidgetSnapshot) -> WidgetSnapshot {
    let pending = PendingToggleStore.latestByTodo()
    guard !pending.isEmpty else { return snapshot }
    let todos = snapshot.todos.map { todo -> WidgetTodo in
      guard let want = pending[todo.id], want != todo.isDone else { return todo }
      return todo.withDone(want)
    }
    return WidgetSnapshot(events: snapshot.events, todos: todos, totals: snapshot.totals, couple: snapshot.couple, text: snapshot.text)
  }
}

// MARK: - App Intent (iOS 17+) — tapping a checkbox inside the widget

/// Records a checkbox tap and asks WidgetKit to redraw.
///
/// iOS 17 is the floor for interactive widgets (`Button(intent:)`); on iOS 16
/// the rows fall back to plain text and tapping opens the app instead. The
/// widget target's deployment target stays at 16.0 so those users keep the
/// widget — they just can't tick from it.
@available(iOS 17.0, *)
struct ToggleTodoIntent: AppIntent {
  static var title: LocalizedStringResource = "할 일 완료 표시"
  /// Keep the app closed — the whole point is ticking without launching.
  static var openAppWhenRun: Bool = false

  @Parameter(title: "todoId") var todoId: String
  @Parameter(title: "done")   var done: Bool

  init() {}

  init(todoId: String, done: Bool) {
    self.todoId = todoId
    self.done = done
  }

  func perform() async throws -> some IntentResult {
    PendingToggleStore.append(todoId: todoId, done: done)
    // Redraw so applyPendingToggles picks the tap up immediately.
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}

// MARK: - 크레용 색·글꼴 — src/constants/coupleTheme.ts 의 CRAYON 과 같은 값

extension Color {
  static let paper    = Color(hex: "#FBF4E8")
  static let card     = Color(hex: "#FFFDF8")
  static let ink      = Color(hex: "#3E3631")
  static let inkSub   = Color(hex: "#8A7F76")
  static let coral    = Color(hex: "#EE8577")
  static let envelope = Color(hex: "#FFF6E3")
  static let flap     = Color(hex: "#F4DDB4")
  static let danger   = Color(hex: "#D9534F")
  static let divider  = Color(hex: "#D9CDBE")
  /// 기념일 당일 바탕(버터)
  static let party    = Color(hex: "#F9DC86")
  /// 버터 바탕 위 보조 글자 — inkSub 는 명암이 2.9 라 흐려서 진하게(4.8)
  static let partySub = Color(hex: "#665C54")

  init(hex: String) {
    var s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.hasPrefix("#") { s.removeFirst() }
    guard s.count == 6, let v = UInt32(s, radix: 16) else {
      self = .gray
      return
    }
    self = Color(
      red:   Double((v >> 16) & 0xff) / 255,
      green: Double((v >> 8) & 0xff) / 255,
      blue:  Double(v & 0xff) / 255
    )
  }
}

/// 손글씨(Gaegu Bold) — UriharuWidget.ttf(숫자·영문·날수 한글만 담은 작은 파일, Info.plist UIAppFonts).
/// 없는 글자(日·天 등)는 시스템 글꼴로 나온다.
private func hand(_ size: CGFloat) -> Font { .custom("Gaegu-Bold", fixedSize: size) }

// MARK: - 그림 조각

struct HeartShape: Shape {
  func path(in r: CGRect) -> Path {
    // 앱의 HeartMark(24×22 격자)와 같은 모양
    func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x / 24 * r.width, y: r.minY + y / 22 * r.height) }
    var path = Path()
    path.move(to: p(12, 20))
    path.addCurve(to: p(3, 8), control1: p(12, 20), control2: p(3, 14))
    path.addCurve(to: p(12, 7), control1: p(3, 2.5), control2: p(10.5, 1.8))
    path.addCurve(to: p(21, 8), control1: p(13.5, 1.8), control2: p(21, 2.5))
    path.addCurve(to: p(12, 20), control1: p(21, 14), control2: p(12, 20))
    path.closeSubpath()
    return path
  }
}

/// 오늘의 질문 봉투(앱의 Envelope 와 같은 그림).
/// 틴티드·클리어 모양에서는 모든 색이 한 색이 되어 면끼리 뭉친다 → 그때는 선만 그린다.
private struct EnvelopeArt: View {
  let width: CGFloat
  @Environment(\.widgetRenderingMode) private var mode

  var body: some View {
    let u = width / 64
    let filled = mode == .fullColor
    ZStack {
      RoundedRectangle(cornerRadius: 6 * u).fill(filled ? Color.envelope : .clear)
      Path { p in
        p.move(to: CGPoint(x: 2 * u, y: 2 * u))
        p.addLine(to: CGPoint(x: 62 * u, y: 2 * u))
        p.addLine(to: CGPoint(x: 32 * u, y: 26 * u))
        p.closeSubpath()
      }
      .fill(filled ? Color.flap : .clear)
      Path { p in
        p.move(to: CGPoint(x: 3 * u, y: 3 * u))
        p.addLine(to: CGPoint(x: 32 * u, y: 26 * u))
        p.addLine(to: CGPoint(x: 61 * u, y: 3 * u))
      }
      .stroke(Color.ink, style: StrokeStyle(lineWidth: 2 * u, lineJoin: .round))
      RoundedRectangle(cornerRadius: 6 * u).strokeBorder(Color.ink, lineWidth: 2 * u)
      Circle().fill(Color.coral).frame(width: 16 * u, height: 16 * u).offset(y: 3 * u)
    }
    .frame(width: width, height: width * 44 / 64)
    .accessibilityHidden(true)
  }
}

// MARK: - 글 조각

/// 날수 — 틀(«{n}일»·«Day {n}»)의 숫자만 크게.
private struct DaysNumber: View {
  let n: Int
  let template: String
  let size: CGFloat

  var body: some View {
    let parts = template.components(separatedBy: "{n}")
    HStack(alignment: .firstTextBaseline, spacing: 0) {
      Text(parts.first ?? "").font(hand(size * 0.45))
      Text(String(n)).font(hand(size))
      Text(parts.count > 1 ? parts[1] : "").font(hand(size * 0.45))
    }
    .foregroundColor(.ink)
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .widgetAccentable()
  }
}

/// «지우 ♥ 도윤» — 하트만 코랄로(앱의 홈과 같게). 하트가 없으면 글 그대로
private func coupleNames(_ names: String) -> Text {
  let parts = names.components(separatedBy: "♥")
  guard parts.count == 2 else { return Text(names) }
  return Text(parts[0]) + Text("♥").foregroundColor(.coral) + Text(parts[1])
}

/// 이름 · 큰 날수 · 다음 기념일. 사귄 날이 없으면 숫자 자리에 «사귄 날 정하기».
private struct DaysBlock: View {
  let couple: CoupleToday
  let labels: WidgetText

  var body: some View {
    if couple.party, let milestone = couple.milestone {
      partyBody(milestone)
    } else {
      plainBody
    }
  }

  /// 기념일 당일 — 하트와 «오늘은 ○○!»을 크게, 날수는 작게
  private func partyBody(_ milestone: String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .center, spacing: 4) {
        Image(systemName: "heart.fill").font(.system(size: 15))
        Image(systemName: "heart.fill").font(.system(size: 24))
        Image(systemName: "heart.fill").font(.system(size: 15))
      }
      .foregroundColor(.coral)
      .accessibilityHidden(true)
      Text(milestone)
        .font(.system(size: 20, weight: .bold))
        .foregroundColor(.ink)
        .lineLimit(3)
        .minimumScaleFactor(0.7)
      if let days = couple.days {
        DaysNumber(n: days, template: labels.days, size: 28)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var plainBody: some View {
    VStack(alignment: .leading, spacing: 2) {
      coupleNames(couple.names)
        .font(.system(size: 13))
        .foregroundColor(.inkSub)
        .lineLimit(1)
      if let days = couple.days {
        DaysNumber(n: days, template: labels.days, size: 54)
      } else {
        Text(labels.pickDate)
          .font(.system(size: 16, weight: .bold))
          .foregroundColor(.coral)
          .padding(.vertical, 8)
      }
      if let milestone = couple.milestone {
        Text(milestone)
          .font(.system(size: 12))
          .foregroundColor(.inkSub)
          .lineLimit(2)
          .minimumScaleFactor(0.85)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// 봉투 + 질문 상태 두 줄. 누르면 질문 탭으로 바로 간다.
private struct QuestionBlock: View {
  let question: QuestionText
  /// 기념일 당일(버터 바탕) 위에 놓이는가
  var onParty = false

  var body: some View {
    let content = VStack(alignment: .leading, spacing: 2) {
      EnvelopeArt(width: 52).padding(.bottom, 6)
      Text(question.title)
        .font(.system(size: 13, weight: .bold))
        .foregroundColor(.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
      Text(question.line)
        .font(.system(size: 12))
        .foregroundColor(onParty ? .partySub : .inkSub)
        .lineLimit(2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    if let url = WidgetConfig.questionURL {
      Link(destination: url) { content }
    } else {
      content
    }
  }
}

/// 커플이 아직 없을 때(로그아웃 포함) — 봉투와 «시작하기».
private struct StartBlock: View {
  let label: String

  var body: some View {
    VStack(spacing: 8) {
      EnvelopeArt(width: 64)
      Text(label)
        .font(.system(size: 14, weight: .bold))
        .foregroundColor(.coral)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

/// 세로 점선(시안의 중간 위젯 가운데 줄)
private struct DashedDivider: View {
  var body: some View {
    Path { p in
      p.move(to: CGPoint(x: 0.75, y: 0))
      p.addLine(to: CGPoint(x: 0.75, y: 400))
    }
    .stroke(Color.divider, style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
    .frame(width: 1.5)
    .clipped()
  }
}

private struct EventRow: View {
  let event: WidgetEvent

  var body: some View {
    HStack(spacing: 8) {
      // 이름표 — 달력의 점과 같은 색. 이름을 모르는 옛 자료는 색 점만
      if let who = event.who, !who.isEmpty {
        Text(who)
          .font(.system(size: 11, weight: .bold))
          .foregroundColor(.ink)
          .lineLimit(1)
          .fixedSize()
          .padding(.horizontal, 6)
          .padding(.vertical, 1)
          .background(Color(hex: event.color), in: Capsule())
      } else {
        Circle().fill(Color(hex: event.color)).frame(width: 8, height: 8).padding(.leading, 4)
      }
      if !event.startTime.isEmpty {
        Text(event.startTime)
          .font(.system(size: 12).monospacedDigit())
          .foregroundColor(.inkSub)
      }
      Text(event.title)
        .font(.system(size: 13))
        .foregroundColor(.ink)
        .lineLimit(1)
    }
  }
}

/// 할 일 한 줄 — iOS 17 부터는 줄 전체가 체크 단추다. 16 에서는 보이기만 하고 누르면 앱이 열린다.
private struct TodoRow: View {
  let todo: WidgetTodo
  /// 할 일 위젯처럼 크게
  var large = false

  var body: some View {
    if #available(iOS 17.0, *) {
      Button(intent: ToggleTodoIntent(todoId: todo.id, done: !todo.isDone)) { row }
        .buttonStyle(.plain)
    } else {
      row
    }
  }

  private var row: some View {
    HStack(spacing: 8) {
      Image(systemName: todo.isDone ? "checkmark.square.fill" : "square")
        .font(.system(size: large ? 21 : 16))
        .foregroundColor(todo.isDone ? .coral : todo.overdue ? .danger : .ink)
      Text(todo.title)
        .font(.system(size: large ? 15 : 13))
        .strikethrough(todo.isDone, color: .inkSub)
        .foregroundColor(todo.isDone ? .inkSub : .ink)
        .lineLimit(1)
      Spacer(minLength: 0)
    }
    .padding(.vertical, large ? 5 : 1)
    .contentShape(Rectangle())
  }
}

// MARK: - 달력 한 장 — 앱의 둘의 캘린더와 같은 규칙(일요일부터, 앞뒤 달은 비움)

private struct MonthGrid: View {
  let snapshot: WidgetSnapshot
  let date: Date
  /// 기념일 당일(버터 바탕) 위에 놓이는가
  var onParty = false

  var body: some View {
    let today = Day.key(date)
    let dots = Dictionary(grouping: snapshot.events) { $0.dateKey ?? "" }
      .mapValues { Array(Set($0.map(\.color))).sorted() }
    let marks = Set(snapshot.couple?.milestones.map(\.date) ?? [])

    VStack(spacing: 2) {
      HStack(spacing: 0) {
        ForEach(Array(weekdays.enumerated()), id: \.offset) { _, name in
          Text(name)
            .font(.system(size: 10))
            .foregroundColor(onParty ? .partySub : .inkSub)
            .frame(maxWidth: .infinity)
        }
      }
      ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
        HStack(spacing: 0) {
          ForEach(0..<7, id: \.self) { i in
            DayCell(
              key: week[i],
              isToday: week[i] == today,
              isMilestone: week[i].map(marks.contains) ?? false,
              onParty: onParty,
              dots: week[i].flatMap { dots[$0] } ?? []
            )
          }
        }
      }
    }
  }

  /// 앱 언어의 가장 짧은 요일 이름(일요일부터)
  private var weekdays: [String] {
    var c = Day.calendar
    c.locale = Locale(identifier: snapshot.labels.locale)
    return c.veryShortStandaloneWeekdaySymbols
  }

  /// 이번 달의 주들 — 칸 = "yyyy-MM-dd", 이번 달이 아니면 nil
  private var weeks: [[String?]] {
    let c = Day.calendar
    guard
      let first = c.date(from: c.dateComponents([.year, .month], from: date)),
      let count = c.range(of: .day, in: .month, for: first)?.count
    else { return [] }
    let lead = c.component(.weekday, from: first) - 1
    var cells: [String?] = Array(repeating: nil, count: lead)
    cells += (0..<count).map { c.date(byAdding: .day, value: $0, to: first).map(Day.key) }
    while cells.count % 7 != 0 { cells.append(nil) }
    return stride(from: 0, to: cells.count, by: 7).map { Array(cells[$0..<$0 + 7]) }
  }
}

private struct DayCell: View {
  /// "yyyy-MM-dd" — nil 이면 빈칸
  let key: String?
  let isToday: Bool
  let isMilestone: Bool
  /// 버터 바탕에서는 코랄 숫자가 안 읽혀(1.9) 굵은 먹색으로 쓴다
  let onParty: Bool
  let dots: [String]

  var body: some View {
    VStack(spacing: 1) {
      Text(key.flatMap { Int($0.suffix(2)) }.map(String.init) ?? "")
        .font(.system(size: 12, weight: isMilestone ? .bold : .regular).monospacedDigit())
        .foregroundColor(isMilestone && !onParty ? .coral : .ink)
        .frame(width: 22, height: 22)
        .overlay(Circle().strokeBorder(Color.coral, lineWidth: 2).opacity(isToday ? 1 : 0))
      HStack(spacing: 2) {
        ForEach(dots, id: \.self) { Circle().fill(Color(hex: $0)).frame(width: 5, height: 5) }
      }
      .frame(height: 5)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
  }
}

/// 달 이름(손글씨) + 오른쪽 «♥ 312일»
private struct MonthHeader: View {
  let snapshot: WidgetSnapshot
  let date: Date
  var showDays = true

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text(monthName).font(hand(24)).foregroundColor(.ink)
      Spacer(minLength: 0)
      if showDays, let days = CoupleToday(snapshot.couple, at: date)?.days {
        HeartShape().fill(Color.coral).frame(width: 13, height: 12).accessibilityHidden(true)
        DaysNumber(n: days, template: snapshot.labels.days, size: 24)
      }
    }
  }

  private var monthName: String {
    let f = DateFormatter()
    f.calendar = Day.calendar
    f.locale = Locale(identifier: snapshot.labels.locale)
    f.setLocalizedDateFormatFromTemplate("MMMM")
    return f.string(from: date)
  }
}

// MARK: - 홈 화면 위젯

/// 우리 둘 — 작게·중간·크게
private struct CoupleEntryView: View {
  let entry: SnapshotEntry
  @Environment(\.widgetFamily) private var family

  /// 큰 위젯의 할 일 줄 수(LEAD 2026-08-11 «달력은 유지하면서 할 일도») — 더 늘리면 달력이 뭉개진다.
  private static let largeTodoLimit = 2

  var body: some View {
    let snapshot = entry.snapshot
    if let couple = CoupleToday(snapshot.couple, at: entry.date) {
      switch family {
      case .systemLarge:
        VStack(alignment: .leading, spacing: 6) {
          MonthHeader(snapshot: snapshot, date: entry.date)
          MonthGrid(snapshot: snapshot, date: entry.date, onParty: couple.party)
          // 기념일 당일은 할 일 자리에 축하 한 줄(달력이 뭉개지지 않게 자리를 바꿔 쓴다)
          if couple.party, let milestone = couple.milestone {
            HStack(spacing: 6) {
              Image(systemName: "heart.fill").font(.system(size: 18)).foregroundColor(.coral).accessibilityHidden(true)
              Text(milestone).font(.system(size: 18, weight: .bold)).foregroundColor(.ink).lineLimit(1).minimumScaleFactor(0.6)
            }
          } else if !snapshot.todos.isEmpty {
            Rectangle().fill(Color.divider).frame(height: 1)
            ForEach(snapshot.todos.prefix(Self.largeTodoLimit)) { TodoRow(todo: $0) }
          }
        }
      case .systemMedium:
        HStack(spacing: 16) {
          DaysBlock(couple: couple, labels: snapshot.labels)
          if let question = couple.question {
            DashedDivider().padding(.vertical, 6)
            QuestionBlock(question: question, onParty: couple.party)
          }
        }
        .frame(maxHeight: .infinity)
      default:
        DaysBlock(couple: couple, labels: snapshot.labels).frame(maxHeight: .infinity)
      }
    } else {
      StartBlock(label: snapshot.labels.start)
    }
  }
}

/// 달력 — 크게 한 달 + 아래에 디데이·오늘 · 아이패드 초대형은 왼쪽 한 달 + 오른쪽 둘·오늘
private struct CalendarEntryView: View {
  let entry: SnapshotEntry
  @Environment(\.widgetFamily) private var family

  /// 달력 아래 오늘 줄 수 — 많은 것부터 재 보고 들어가는 것을 쓴다(작은 화면·6주인 달은 줄어든다)
  private static let todayRowChoices = [3, 2, 1, 0]

  var body: some View {
    if family == .systemExtraLarge {
      HStack(spacing: 20) {
        month(showDays: false).frame(maxWidth: .infinity)
        DashedDivider()
        TodayPanel(entry: entry).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
    } else {
      ViewThatFits(in: .vertical) {
        ForEach(Self.todayRowChoices, id: \.self) { rows in
          VStack(alignment: .leading, spacing: 6) {
            month(showDays: true)
            TodayFooter(entry: entry, rows: rows)
          }
        }
        // 디데이 한 줄도 안 들어가면 달력만
        month(showDays: true)
      }
    }
  }

  private func month(showDays: Bool) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      MonthHeader(snapshot: entry.snapshot, date: entry.date, showDays: showDays)
      MonthGrid(snapshot: entry.snapshot, date: entry.date)
    }
  }
}

/// 달력 아래 — 다음 디데이 한 줄, 그 밑에 오늘 일정(남는 줄에 할 일). 보일 것이 없으면 구분선도 없다.
private struct TodayFooter: View {
  let entry: SnapshotEntry
  /// 디데이를 뺀 줄 수
  let rows: Int

  var body: some View {
    let snapshot = entry.snapshot
    let today = Day.key(entry.date)
    let milestone = CoupleToday(snapshot.couple, at: entry.date)?.milestone
    let events = Array(snapshot.events.filter { $0.dateKey == today }.prefix(rows))
    let todos = Array(snapshot.todos.prefix(rows - events.count))

    if milestone != nil || !events.isEmpty || !todos.isEmpty {
      VStack(alignment: .leading, spacing: 4) {
        Rectangle().fill(Color.divider).frame(height: 1).padding(.bottom, 2)
        if let milestone {
          HStack(spacing: 6) {
            HeartShape().fill(Color.coral).frame(width: 13, height: 12).accessibilityHidden(true)
            Text(milestone).font(.system(size: 13, weight: .bold)).foregroundColor(.ink).lineLimit(1)
          }
        }
        ForEach(events) { EventRow(event: $0) }
        ForEach(todos) { TodoRow(todo: $0) }
      }
    }
  }
}

/// 초대형 오른쪽 — 날수·질문, 그 아래 오늘 일정과 할 일
private struct TodayPanel: View {
  let entry: SnapshotEntry

  /// 위젯 높이 안에 함께 들어가는 줄 수
  private static let eventLimit = 3
  private static let todoLimit = 3

  var body: some View {
    let snapshot = entry.snapshot
    let today = Day.key(entry.date)
    let events = snapshot.events.filter { $0.dateKey == today }.prefix(Self.eventLimit)
    let todos = snapshot.todos.prefix(Self.todoLimit)

    VStack(alignment: .leading, spacing: 6) {
      if let couple = CoupleToday(snapshot.couple, at: entry.date) {
        HStack(spacing: 16) {
          DaysBlock(couple: couple, labels: snapshot.labels)
          if let question = couple.question { QuestionBlock(question: question) }
        }
        if !events.isEmpty || !todos.isEmpty {
          Rectangle().fill(Color.divider).frame(height: 1).padding(.vertical, 4)
        }
        ForEach(events) { EventRow(event: $0) }
        ForEach(todos) { TodoRow(todo: $0) }
        Spacer(minLength: 0)
      } else {
        StartBlock(label: snapshot.labels.start)
      }
    }
  }
}

/// 할 일 — 작게 2줄·중간 3줄. 줄이 커야 누르기 쉽다.
private struct CheckEntryView: View {
  let entry: SnapshotEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let snapshot = entry.snapshot
    let todos = Array(snapshot.todos.prefix(family == .systemMedium ? 3 : 2))
    let remaining = max(0, snapshot.totals.todos - todos.count)

    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(snapshot.labels.todo).font(.system(size: 14, weight: .bold)).foregroundColor(.ink)
        Spacer(minLength: 0)
        if remaining > 0 {
          Text("+\(remaining)").font(.system(size: 12)).foregroundColor(.inkSub)
        }
      }
      if todos.isEmpty {
        Text(snapshot.labels.todoEmpty)
          .font(.system(size: 14))
          .foregroundColor(.inkSub)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        ForEach(todos) { TodoRow(todo: $0, large: true) }
        Spacer(minLength: 0)
      }
    }
  }
}

// MARK: - 잠금 화면 — 시스템이 색을 정하므로 모양과 글만 준다

private struct LockScreenEntryView: View {
  let entry: SnapshotEntry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let labels = entry.snapshot.labels
    let couple = CoupleToday(entry.snapshot.couple, at: entry.date)

    switch family {
    case .accessoryCircular:
      ZStack {
        AccessoryWidgetBackground()
        VStack(spacing: 1) {
          HeartShape().frame(width: 13, height: 12).widgetAccentable()
          if let days = couple?.days {
            Text(String(days)).font(hand(22)).minimumScaleFactor(0.6).lineLimit(1)
          }
        }
        .padding(4)
      }
    case .accessoryInline:
      Label(couple?.days.map { labels.days.replacingOccurrences(of: "{n}", with: String($0)) } ?? labels.start, systemImage: "heart.fill")
    default:
      VStack(alignment: .leading, spacing: 1) {
        Label(couple?.question?.title ?? "우리하루", systemImage: "envelope.fill")
          .font(.caption2.weight(.semibold))
          .widgetAccentable()
        Text(couple?.question?.line ?? couple?.names ?? labels.start)
          .font(.headline)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .widgetURL(WidgetConfig.questionURL)
    }
  }
}

// MARK: - 바탕

extension View {
  /// 홈 위젯 바탕 = 크림 종이 한 장. iOS 17 부터는 containerBackground 로 넘겨야
  /// 틴티드·클리어·스탠바이에서 시스템이 바탕을 걷어낼 수 있다.
  @ViewBuilder
  /// - Parameter fill: 바탕색(기념일 당일만 버터색)
  func paperBackground(_ fill: Color = .paper) -> some View {
    let page = padding(16)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .environment(\.colorScheme, .light)
    if #available(iOS 17.0, *) {
      page.containerBackground(for: .widget) { fill }
    } else {
      page.background(fill)
    }
  }

  /// 잠금 화면은 바탕이 없다(원형의 회색 원은 AccessoryWidgetBackground 가 그린다).
  @ViewBuilder
  func clearBackground() -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(for: .widget) { Color.clear }
    } else {
      self
    }
  }
}

// MARK: - Widget definitions — 🔴 kind 는 절대 바꾸지 말 것(이름·설명은 바꿔도 된다)

struct SyncLinkWidget: Widget {
  let kind = "SyncLinkWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      CoupleEntryView(entry: entry)
        .paperBackground(CoupleToday(entry.snapshot.couple, at: entry.date)?.party == true ? .party : .paper)
    }
    .configurationDisplayName("우리 둘")
    .description("함께한 날과 오늘의 질문. 크게 놓으면 달력과 할 일까지.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    .contentMarginsDisabled()
  }
}

struct SyncLinkCalendarWidget: Widget {
  let kind = "SyncLinkCalendarWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      CalendarEntryView(entry: entry).paperBackground().widgetURL(WidgetConfig.calendarURL)
    }
    .configurationDisplayName("달력")
    .description("이번 달 둘의 일정을 한눈에.")
    // 작은 크기는 한 달을 읽을 수 없어 두지 않는다. 초대형은 iPad 갤러리에만 나온다.
    .supportedFamilies([.systemLarge, .systemExtraLarge])
    .contentMarginsDisabled()
  }
}

struct SyncLinkCheckWidget: Widget {
  let kind = "SyncLinkCheckWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      CheckEntryView(entry: entry).paperBackground().widgetURL(WidgetConfig.calendarURL)
    }
    .configurationDisplayName("할 일")
    .description("홈 화면에서 바로 체크해요.")
    .supportedFamilies([.systemSmall, .systemMedium])
    .contentMarginsDisabled()
  }
}

struct SyncLinkLockScreenWidget: Widget {
  let kind = "SyncLinkLockScreenWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      LockScreenEntryView(entry: entry).clearBackground()
    }
    .configurationDisplayName("우리 둘")
    .description("함께한 날과 오늘의 질문을 잠금 화면에서.")
    .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}

@main
struct SyncLinkWidgetBundle: WidgetBundle {
  var body: some Widget {
    SyncLinkWidget()
    SyncLinkCalendarWidget()
    SyncLinkCheckWidget()
    SyncLinkLockScreenWidget()
    SyncLinkDrawingWidget()
    if #available(iOS 16.2, *) { LiveDrawing() }
  }
}
