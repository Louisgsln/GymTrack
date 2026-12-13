Pod::Spec.new do |s|
  s.name = 'OrbitSteps'
  s.version = '1.0.0'
  s.summary = 'Read daily step totals from Apple Health for Orbit'
  s.homepage = 'https://github.com/Louisgsln/GymTrack'
  s.license = { :type => 'Proprietary' }
  s.author = 'GymTrack'
  s.source = { :git => 'https://github.com/Louisgsln/GymTrack.git' }
  s.platform = :ios, '16.4'
  s.swift_version = '6.0'
  s.static_framework = true
  s.source_files = '*.swift'
  s.frameworks = 'HealthKit'
  s.dependency 'ExpoModulesCore'
end
