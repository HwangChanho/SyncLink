import ActivityKit
import ExpoModulesCore

/**
 * LiveDrawingModule — «상대가 그리는 중» 실시간 현황의 푸시 토큰을 JS 에 넘긴다.
 *
 * 흐름: 앱이 «띄우는 토큰»을 서버에 맡겨 둔다 → 상대가 그리기 시작하면 서버가 그 토큰으로 현황을 띄운다(앱이 꺼져 있어도)
 *   → iOS 가 앱을 뒤에서 깨운다 → 여기서 «고치는 토큰»을 받아 JS 로 → JS 가 서버에 맡긴다 → 서버가 획을 더한다.
 *
 * 띄우는 토큰은 iOS 17.2 부터다. 그보다 낮으면 아무 이벤트도 나가지 않고, 그림은 알림·위젯으로 간다.
 */
public class LiveDrawingModule: Module {
  /// 토큰을 지켜보는 일들 — JS 가 듣기를 멈추면 함께 멈춘다
  private var watchers: [Task<Void, Never>] = []

  public func definition() -> ModuleDefinition {
    Name("LiveDrawing")

    // onStartToken = 띄우는 토큰 · onUpdateToken = 지금 뜬 현황을 고치는 토큰. 둘 다 { token: 16진 글 }
    Events("onStartToken", "onUpdateToken")

    OnStartObserving {
      if #available(iOS 17.2, *) { self.watch() }
    }

    OnStopObserving {
      self.watchers.forEach { $0.cancel() }
      self.watchers = []
    }

    /// 떠 있는 현황을 모두 바로 내린다(이미 끝난 그림 · 로그아웃)
    AsyncFunction("endAll") {
      if #available(iOS 16.2, *) {
        for activity in Activity<LiveDrawingAttributes>.activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
      }
    }
  }

  @available(iOS 17.2, *)
  private func watch() {
    guard watchers.isEmpty else { return }
    // 시스템은 토큰이 이미 있어도 새로 알려 주지 않을 때가 있어 지금 값을 먼저 보낸다
    if let token = Activity<LiveDrawingAttributes>.pushToStartToken { send("onStartToken", token) }
    watchers.append(Task { [weak self] in
      for await token in Activity<LiveDrawingAttributes>.pushToStartTokenUpdates { self?.send("onStartToken", token) }
    })
    // 이미 떠 있는 것 + 앞으로 뜨는 것
    for activity in Activity<LiveDrawingAttributes>.activities { watch(activity) }
    watchers.append(Task { [weak self] in
      for await activity in Activity<LiveDrawingAttributes>.activityUpdates { self?.watch(activity) }
    })
  }

  /// 현황 하나의 고치는 토큰을 지켜본다
  @available(iOS 17.2, *)
  private func watch(_ activity: Activity<LiveDrawingAttributes>) {
    if let token = activity.pushToken { send("onUpdateToken", token) }
    watchers.append(Task { [weak self] in
      for await token in activity.pushTokenUpdates { self?.send("onUpdateToken", token) }
    })
  }

  /// 토큰(바이트) → 16진 글로 바꿔 JS 로
  private func send(_ event: String, _ token: Data) {
    sendEvent(event, ["token": token.map { String(format: "%02x", $0) }.joined()])
  }
}
