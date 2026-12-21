//
//  DrawingShared.swift — 손글씨 그림을 그리는 공용 조각(그림 위젯 · 실시간 현황)
//
//  그림 = 획 배열, 좌표 0~1000 정사각형. 앱의 src/lib/drawing.ts 와 같은 규칙이다.
//  🔴 색·굵기 순서는 서버에 저장된 그림의 뜻이다 — drawing.ts 와 함께, 뒤에만 더한다.
//

import SwiftUI

/// 획 하나 — { c: 색 번호, w: 굵기 번호, p: [x,y,x,y…] }
struct DrawStroke: Decodable {
  let c: Int
  let w: Int
  let p: [Double]
}

enum Drawing {
  /// 좌표 칸 크기
  static let size: CGFloat = 1000
  /// 잠금 화면에 보이는 띠(위에서 y 부터 높이 h) — drawing.ts 의 LOCK_BAND
  static let lockBand = (y: CGFloat(280), h: CGFloat(440))
  static let colors: [Color] = [.ink, .coral, Color(hex: "#93C1E0"), Color(hex: "#F6D36B"), Color(hex: "#B7D7AE")]
  static let widths: [CGFloat] = [10, 20, 38]

  /// 아직 받은 그림이 없을 때의 본보기 하트 — drawing.ts 의 SAMPLE_DRAWING
  static let sample: [DrawStroke] = [
    DrawStroke(c: 1, w: 2, p: [500, 780, 330, 610, 250, 470, 270, 340, 380, 290, 470, 330, 500, 400, 530, 330, 620, 290, 730, 340, 750, 470, 670, 610, 500, 780]),
    DrawStroke(c: 2, w: 1, p: [170, 300, 110, 270]),
    DrawStroke(c: 2, w: 1, p: [160, 420, 90, 430]),
    DrawStroke(c: 2, w: 1, p: [830, 300, 890, 270]),
    DrawStroke(c: 2, w: 1, p: [840, 420, 910, 430]),
  ]

  /// 획 → 매끄러운 선(좌표 칸 기준). 이웃한 두 점의 가운데를 잇고 점을 조절점으로 쓴다(drawing.ts 의 strokePath).
  static func path(_ p: [Double]) -> Path {
    var path = Path()
    let points = stride(from: 0, to: p.count - 1, by: 2).map { CGPoint(x: p[$0], y: p[$0 + 1]) }
    guard let first = points.first, let last = points.last else { return path }
    path.move(to: first)
    if points.count == 1 {
      path.addLine(to: CGPoint(x: first.x + 0.1, y: first.y))   // 톡 찍은 점
      return path
    }
    for (a, b) in zip(points.dropFirst(), points.dropFirst(2)) {
      path.addQuadCurve(to: CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2), control: a)
    }
    path.addLine(to: last)
    return path
  }

  /// 실시간 현황의 획 글을 푼다 — src/lib/liveDrawing.ts 의 encodeLive 와 짝.
  /// 획들을 «.» 로 잇고, 획 = 색 한 글자 + 굵기 한 글자 + 좌표마다 36진 두 글자.
  static func decode(_ text: String) -> [DrawStroke] {
    text.split(separator: ".").compactMap { part in
      let chars = Array(part)
      guard chars.count >= 6, let c = chars[0].wholeNumberValue, let w = chars[1].wholeNumberValue else { return nil }
      let points = stride(from: 2, to: chars.count - 1, by: 2).compactMap { Int(String(chars[$0...($0 + 1)]), radix: 36).map(Double.init) }
      return DrawStroke(c: c, w: w, p: points)
    }
  }

  /// 잠금 화면 띠 안에 그은 것이 있나 — 하나도 없으면 띠 대신 그림 전체를 작게 보인다(빈 칸이 뜨지 않게)
  static func touchesLockBand(_ strokes: [DrawStroke]) -> Bool {
    strokes.contains { s in
      stride(from: 1, to: s.p.count, by: 2).contains { s.p[$0] >= lockBand.y && s.p[$0] <= lockBand.y + lockBand.h }
    }
  }
}

/// 그림 한 장
struct DrawingView: View {
  let strokes: [DrawStroke]
  /// 보이는 세로 띠 — nil 이면 정사각형 전체
  var band: (y: CGFloat, h: CGFloat)? = nil
  /// 한 색으로(잠금 화면은 시스템이 색을 정한다) — nil 이면 제 색
  var tint: Color? = nil
  /// 잉크색 대신 쓸 색 — 검은 바탕(Dynamic Island)에서는 흰색
  var ink: Color = .ink

  var body: some View {
    let top = band?.y ?? 0
    let height = band?.h ?? Drawing.size
    Canvas { context, size in
      let scale = min(size.width / Drawing.size, size.height / height)
      context.translateBy(x: (size.width - Drawing.size * scale) / 2, y: (size.height - height * scale) / 2 - top * scale)
      context.scaleBy(x: scale, y: scale)
      for s in strokes {
        let own = s.c == 0 ? ink : Drawing.colors.indices.contains(s.c) ? Drawing.colors[s.c] : ink
        let width = Drawing.widths.indices.contains(s.w) ? Drawing.widths[s.w] : Drawing.widths[1]
        context.stroke(Drawing.path(s.p), with: .color(tint ?? own), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
      }
    }
    .aspectRatio(Drawing.size / height, contentMode: .fit)
    .accessibilityHidden(true)
  }
}
