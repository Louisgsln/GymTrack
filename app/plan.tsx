import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, type ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import type { RoutineSport } from '../src/features/routines/RoutineSportsPager';
import { Page } from '../src/components/ui';
import { RoutineLibrary } from '../src/features/routines/RoutineLibrary';
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { RoutineImport } from '../src/features/routines/RoutineImport';
import { RoutineShare } from '../src/features/routines/RoutineShare';
type Screen =
  | { type: 'library' }
  | { type: 'edit'; id: string }
  | { type: 'share'; id: string }
  | { type: 'import' };
export default function Plan() {
  const params = useLocalSearchParams<{ sport?: string }>();
  const routeSport: RoutineSport | null =
    params.sport === 'running' || params.sport === 'strength'
      ? params.sport
      : null;
  const [sport, setSport] = useState<RoutineSport>(routeSport ?? 'strength');
  const [syncedRouteSport, setSyncedRouteSport] = useState<RoutineSport | null>(
    routeSport,
  );
  if (routeSport !== syncedRouteSport) {
    setSyncedRouteSport(routeSport);
    if (routeSport !== null) setSport(routeSport);
  }
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [screen, setScreen] = useState<Screen>({ type: 'library' });
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const close = () => setScreen({ type: 'library' });
  const edit = (id: string) => setScreen({ type: 'edit', id });
  useEffect(() => {
    if (
      screen.type === 'library' ||
      typeof BackHandler?.addEventListener !== 'function'
    ) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen({ type: 'library' });
      return true;
    });
    return () => sub.remove();
  }, [screen.type]);
  return (
    <Page key={screen.type} scrollRef={scroll}>
      {screen.type === 'edit' ? (
        <RoutineEditor
          key={screen.id}
          id={screen.id}
          onClose={close}
          onAppended={() => scroll.current?.scrollToEnd({ animated: true })}
        />
      ) : screen.type === 'share' ? (
        <RoutineShare id={screen.id} onClose={close} />
      ) : screen.type === 'import' ? (
        <RoutineImport
          onImported={(id) => {
            setSelectedFolder(null);
            edit(id);
          }}
          onClose={close}
        />
      ) : (
        <RoutineLibrary
          sport={sport}
          onSportChange={setSport}
          selectedFolder={selectedFolder}
          onSelectFolder={setSelectedFolder}
          onEdit={edit}
          onImport={() => setScreen({ type: 'import' })}
          onShare={(id) => setScreen({ type: 'share', id })}
        />
      )}
    </Page>
  );
}
