Pod::Spec.new do |s|
  s.name = 'KinuNative'
  s.version = '1.0.0'
  s.summary = 'What Kinu needs of iOS that no package gives: dictation on the phone itself, and a look at any file.'
  s.license = 'MIT'
  s.author = 'Kinu'
  s.homepage = 'https://kinu.run'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
