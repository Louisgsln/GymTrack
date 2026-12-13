import { useRef, useState, useSyncExternalStore } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { MenuRow, Sheet } from '../../components/mobile';
import { Button, Field } from '../../components/ui';
import {
  tIntegrations,
  type IntegrationsMessageKey,
} from '../../i18n/integrations';
import type { GarminSync } from '../../services/garminSync';
import { useTheme } from '../../theme/useTheme';
import { localDiaryDate } from '../nutrition/calculations';

const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';
type GarminMessage = IntegrationsMessageKey extends infer K
  ? K extends `integrations.garmin.${infer Name}`
    ? Name
    : never
  : never;

export function GarminRow({
  service,
  locale,
}: {
  service: GarminSync;
  locale: 'fr' | 'en';
}) {
  const c = useTheme();
  const status = useSyncExternalStore(
    service.subscribe,
    service.getSnapshot,
    service.getSnapshot,
  );
  const { connected, busy, error, lastSyncAt, empty } = status;
  const today =
    status.today?.date === localDiaryDate(new Date())
      ? status.today
      : undefined;
  const reading =
    today?.steps !== undefined
      ? tIntegrations(locale, 'integrations.garmin.today', {
          steps: new Intl.NumberFormat(locale).format(today.steps),
        })
      : undefined;
  const [visible, setVisible] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(0);
  const draft = useRef('');
  const t = (name: GarminMessage) =>
    tIntegrations(locale, `integrations.garmin.${name}`);
  const updated = lastSyncAt
    ? tIntegrations(locale, 'integrations.garmin.updated', {
        time: new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(lastSyncAt)),
      })
    : undefined;

  function clearDraft() {
    draft.current = '';
    setReady(false);
    setRevision((n) => n + 1);
  }
  function close() {
    clearDraft();
    setLinkFailed(false);
    setVisible(false);
  }
  function connect() {
    if (!ready || busy) return;
    const value = draft.current.trim();
    clearDraft();
    setLinkFailed(false);
    return service.connect(value);
  }
  async function createKey() {
    setLinkFailed(false);
    try {
      await Linking.openURL(KEY_PAGE);
    } catch {
      setLinkFailed(true);
    }
  }
  const muted = [s.copy, { color: c.muted }];
  const needsKey = !connected || error === 'AUTH';
  return (
    <>
      <MenuRow
        testID="profile-garmin"
        icon="footprints"
        label={t(connected ? 'connected' : 'connect')}
        detail={busy ? t('busy') : error ? t('retry') : updated}
        onPress={() => {
          setVisible(true);
          if (connected) void service.refreshToday();
        }}
      />
      <Sheet keyboardAware visible={visible} onClose={close} title={t('title')}>
        <View style={s.content}>
          {error && (
            <Text
              accessibilityRole="alert"
              style={[s.copy, { color: c.danger }]}
            >
              {t(`error.${error}`)}
            </Text>
          )}
          {needsKey ? (
            <>
              <Text style={[s.copy, { color: c.text }]}>{t('intro')}</Text>
              <Button
                secondary
                testID="garmin-create"
                title={t('create')}
                onPress={createKey}
              />
              {linkFailed && (
                <Text
                  accessibilityRole="alert"
                  style={[s.copy, { color: c.danger }]}
                >
                  {t('error.link')}
                </Text>
              )}
              <Field
                key={revision}
                testID="garmin-key"
                label={t('key')}
                placeholder={t('paste')}
                autoComplete="off"
                autoCorrect={false}
                autoCapitalize="none"
                spellCheck={false}
                textContentType="none"
                secureTextEntry
                maxLength={8192}
                onChangeText={(value) => {
                  draft.current = value;
                  setReady(value.trim().length > 0);
                }}
                returnKeyType="done"
                onSubmitEditing={connect}
              />
              <Text style={muted}>{t('priority')}</Text>
              <Button
                testID="garmin-connect"
                title={t(busy ? 'busy' : 'connect')}
                disabled={!ready || busy}
                onPress={connect}
              />
            </>
          ) : (
            <>
              <View style={[s.status, { backgroundColor: c.raised }]}>
                <Icon name="footprints" color={c.accent} size={25} />
                <View style={s.detail}>
                  <Text
                    style={{ fontWeight: '700', fontSize: 16, color: c.text }}
                  >
                    {reading ?? t('linked')}
                  </Text>
                  {updated && <Text style={muted}>{updated}</Text>}
                </View>
              </View>
              {today?.excluded && (
                <Text style={[s.copy, { color: c.text }]}>{t('paused')}</Text>
              )}
              {empty && !busy && (
                <Text style={[s.copy, { color: c.accent }]}>{t('none')}</Text>
              )}
              <Text style={muted}>{t('auto')}</Text>
              <Button
                testID="garmin-sync"
                title={t(busy ? 'busy' : today?.excluded ? 'restore' : 'sync')}
                disabled={busy}
                onPress={() =>
                  today?.excluded
                    ? service.restoreToday(today.date)
                    : service.sync()
                }
              />
            </>
          )}
          {connected && (
            <View style={[s.footer, { borderColor: c.border }]}>
              <Text style={muted}>{t('keep')}</Text>
              <Button
                secondary
                testID="garmin-disconnect"
                title={t('disconnect')}
                onPress={() => {
                  clearDraft();
                  return service.disconnect();
                }}
              />
            </View>
          )}
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  content: { gap: 16, paddingTop: 4 },
  copy: { fontSize: 14, lineHeight: 21 },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 18,
    padding: 16,
  },
  detail: { gap: 3, flex: 1 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 12 },
});
