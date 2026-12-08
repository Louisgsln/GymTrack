import { registerRootComponent } from 'expo';
import { File, Paths } from 'expo-file-system';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { bootstrap } from '../../src/services/bootstrap';

function StartupProbe() {
  useEffect(() => {
    async function run() {
      let result = 'Local startup succeeded';
      try {
        await bootstrap();
      } catch (error) {
        result =
          error instanceof Error
            ? error.name + ' ' + error.message + '\n' + error.stack
            : String(error);
      }
      new File(Paths.document, 'gymtrack-startup-probe.txt').write(result);
    }
    void run();
  }, []);
  return <Text>GymTrack simulator probe</Text>;
}
registerRootComponent(StartupProbe);
