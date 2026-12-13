import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type {
  PhonePlatform,
  PhoneStepsBridge,
} from '../services/phoneStepSync';

export function phoneHealthPlatform(): PhonePlatform | undefined {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return undefined;
  const source = Platform.OS === 'ios' ? 'APPLE_HEALTH' : 'HEALTH_CONNECT';
  const expoGo = Constants.executionEnvironment === 'storeClient';
  return {
    source,
    expoGo,
    bridge: expoGo
      ? null
      : requireOptionalNativeModule<PhoneStepsBridge>('OrbitSteps'),
  };
}
