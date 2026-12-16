import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Group, MenuRow, Sheet } from '../../components/mobile';
import type { Database } from '../../database/connection';
import {
  pickProfileAvatar,
  readProfileAvatar,
  removeProfileAvatar,
} from '../../services/profileAvatar';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';

interface Props {
  db: Database;
  ownerId: string;
  name: string;
  locale: 'fr' | 'en';
}

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const first = (word: string) => Array.from(word)[0] ?? '';
  return (
    first(words[0] ?? '') +
    (words.length > 1 ? first(words[words.length - 1]!) : '')
  ).toUpperCase();
}

export function ProfileAvatar(props: Props) {
  // Reset the sheet and transient picker state if the active account changes.
  return <AvatarEditor key={props.ownerId} {...props} />;
}

function AvatarEditor({ db, ownerId, name, locale }: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const client = useQueryClient();
  const queryKey = ['profile-avatar', ownerId];
  const photo = useQuery({
    queryKey,
    queryFn: () => readProfileAvatar(db, ownerId),
    staleTime: Infinity,
  });
  const [menu, setMenu] = useState<'closed' | 'open' | 'dismissing'>('closed');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  const pending = useRef(false);
  const disabled = busy || photo.isPending || menu === 'dismissing';
  const source = photo.data;
  const display = source && source !== broken;
  const letters = initials(name);
  const label = source
    ? fr
      ? 'Modifier ma photo de profil'
      : 'Edit profile photo'
    : fr
      ? 'Ajouter une photo de profil'
      : 'Add profile photo';

  async function change(action: 'pick' | 'remove') {
    if (pending.current) return;
    pending.current = true;
    setMenu('closed');
    setFailed(false);
    setBusy(true);
    try {
      if (action === 'remove') {
        await removeProfileAvatar(db, ownerId);
        client.setQueryData(queryKey, null);
      } else {
        const next = await pickProfileAvatar(db, ownerId);
        if (next) {
          setBroken(null);
          client.setQueryData(queryKey, next);
        }
      }
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={s.wrap}>
      <Pressable
        testID="profile-avatar"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: busy || photo.isPending, disabled }}
        disabled={disabled}
        onPress={() => (source ? setMenu('open') : change('pick'))}
        style={({ pressed }) => [
          s.ring,
          { borderColor: c.iconEdge, opacity: pressed ? 0.76 : 1 },
        ]}
      >
        <View style={[s.face, { backgroundColor: c.iconSurface }]}>
          {display ? (
            <Image
              testID="profile-avatar-image"
              accessible={false}
              source={{ uri: source }}
              resizeMode="cover"
              style={s.image}
              onError={() => setBroken(source)}
            />
          ) : letters ? (
            <AppText style={[s.initials, { color: c.accent }]}>
              {letters}
            </AppText>
          ) : (
            <Icon name="circle-user-round" size={44} color={c.accent} />
          )}
        </View>
        <View
          style={[
            s.camera,
            { backgroundColor: c.primary, borderColor: c.background },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={c.onPrimary} size="small" />
          ) : (
            <Icon name="camera" size={20} color={c.onPrimary} />
          )}
        </View>
      </Pressable>
      {(failed || photo.isError || (source && broken === source)) && (
        <AppText
          testID="profile-avatar-error"
          accessibilityRole="alert"
          style={[s.error, { color: c.danger }]}
        >
          {fr
            ? 'Photo indisponible. Touchez votre avatar pour réessayer.'
            : 'Photo unavailable. Tap your avatar to try again.'}
        </AppText>
      )}
      <Sheet
        title={fr ? 'Photo de profil' : 'Profile photo'}
        visible={menu === 'open'}
        onClose={() => setMenu('closed')}
        onDismiss={menu === 'dismissing' ? () => change('pick') : undefined}
      >
        <Group>
          <MenuRow
            testID="profile-avatar-replace"
            icon="photo"
            label={fr ? 'Choisir une autre photo' : 'Choose another photo'}
            onPress={() =>
              Platform.OS === 'ios' ? setMenu('dismissing') : change('pick')
            }
          />
          <MenuRow
            testID="profile-avatar-remove"
            icon="trash"
            destructive
            label={fr ? 'Retirer la photo' : 'Remove photo'}
            onPress={() => change('remove')}
          />
        </Group>
        <AppText style={[s.note, { color: c.muted }]}>
          {fr
            ? 'Cette photo reste sur cet appareil.'
            : 'This photo stays on this device.'}
        </AppText>
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 10 },
  ring: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 2,
    padding: 4,
  },
  face: {
    flex: 1,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { height: '100%', width: '100%' },
  initials: { fontSize: 34, fontWeight: '800', letterSpacing: -1.1 },
  camera: {
    position: 'absolute',
    bottom: -3,
    right: -4,
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
  error: { textAlign: 'center', fontSize: 14 },
  note: { fontSize: 14, textAlign: 'center', paddingTop: 4 },
});
