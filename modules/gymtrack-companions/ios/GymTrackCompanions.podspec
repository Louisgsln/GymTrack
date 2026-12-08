Pod::Spec.new do |s|
  s.name = 'GymTrackCompanions'
  s.version = '1.0.0'
  s.summary = 'Local data for GymTrack watch and widgets'
  s.description = s.summary
  s.homepage = 'https://github.com/Louisgsln/GymTrack'
  s.license = { :type => 'Proprietary' }
  s.author = 'GymTrack'
  s.source = { :git => 'https://github.com/Louisgsln/GymTrack.git' }
  s.platform = :ios, '16.4'
  s.static_framework = true
  s.source_files = '*.swift'
  s.frameworks = 'WidgetKit', 'WatchConnectivity'
  s.dependency 'ExpoModulesCore'
end
