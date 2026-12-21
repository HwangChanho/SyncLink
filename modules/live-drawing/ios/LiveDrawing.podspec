# LiveDrawing — «상대가 그리는 중» 실시간 현황(Dynamic Island·잠금 화면)의 토큰을 JS 에 넘기는 로컬 Expo 모듈(2.0 단계 D-2).
# 화면은 위젯 타깃(targets/widget/LiveDrawing.swift)이 그린다. iPhone 전용 — Android 는 알림으로 대신한다.
Pod::Spec.new do |s|
  s.name           = 'LiveDrawing'
  s.version        = '1.0.0'
  s.summary        = 'Live Activity push tokens for realtime doodles'
  s.description    = 'Observes push-to-start and update tokens of the live drawing activity and forwards them to JS.'
  s.author         = 'SyncLink'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
