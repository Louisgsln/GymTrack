import { useState, useSyncExternalStore } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { MenuRow, Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import {
  tIntegrations,
  type IntegrationsMessageKey,
} from '../../i18n/integrations';
import {
  isGarminConnected,
  subscribeGarminConnection,
} from '../../services/garminSync';
import type { PhoneStepSync } from '../../services/phoneStepSync';
import { useTheme } from '../../theme/useTheme';
import { localDiaryDate } from '../nutrition/calculations';

export function PhoneStepsRow({
  service,
  locale,
  showGarminGuide = false,
}: {
  service: PhoneStepSync;
  locale: 'fr' | 'en';
  showGarminGuide?: boolean;
}) {
  const c = useTheme();
  const status = useSyncExternalStore(
    service.subscribe,
    service.getSnapshot,
    service.getSnapshot,
  );
  const garminConnected = useSyncExternalStore(
    subscribeGarminConnection,
    isGarminConnected,
    isGarminConnected,
  );
  const shouldShowGarminGuide = showGarminGuide || garminConnected;
  const { connected, busy, error, lastSyncAt } = status;
  const { source, expoGo, bridge } = service.platform;
  const apple = source === 'APPLE_HEALTH';
  const provider = tIntegrations(locale, `integrations.provider.${source}`);
  const [visible, setVisible] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const t = (key: IntegrationsMessageKey) =>
    tIntegrations(locale, key, { provider });
  const day =
    status.day?.date === localDiaryDate(new Date()) ? status.day : undefined;
  const reading =
    day?.steps !== undefined
      ? tIntegrations(locale, 'integrations.garmin.today', {
          steps: new Intl.NumberFormat(locale).format(day.steps),
        })
      : undefined;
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
  const detail = !bridge
    ? t('integrations.phone.native')
    : busy
      ? t('integrations.garmin.busy')
      : error
        ? t('integrations.garmin.retry')
        : updated;
  const muted = [s.copy, { color: c.muted }];
  async function open(settings = false) {
    setLinkFailed(false);
    try {
      if (settings && bridge?.openSettings) await bridge.openSettings();
      else
        await Linking.openURL(
          'https://support.garmin.com/' +
            (locale === 'fr' ? 'fr-FR' : 'en-US') +
            '/?faq=' +
            (apple ? 'lK5FPB9iPF5PXFkIpFlFPA' : 'JToBEy0jfe6pIygark2Ui5'),
        );
    } catch {
      setLinkFailed(true);
    }
  }
  const authorize = !connected || error === 'AUTH';
  return (
    <>
      <MenuRow
        testID="profile-phone-steps"
        icon="activity"
        label={provider}
        detail={detail}
        onPress={() => {
          setLinkFailed(false);
          setVisible(true);
          if (connected) void service.refreshToday();
        }}
      />
      <Sheet
        visible={visible}
        title={provider}
        onClose={() => setVisible(false)}
      >
        <View style={s.body}>
          {!bridge ? (
            <Text style={[s.copy, { color: c.text }]}>
              {t(expoGo ? 'integrations.phone.go' : 'integrations.phone.build')}
            </Text>
          ) : (
            <>
              {connected && (
                <View style={[s.summary, { backgroundColor: c.raised }]}>
                  <Icon name="footprints" color={c.accent} size={24} />
                  <View style={s.grow}>
                    {reading && (
                      <Text style={[s.heading, { color: c.text }]}>
                        {reading}
                      </Text>
                    )}
                    {updated && <Text style={muted}>{updated}</Text>}
                    {day?.excluded ? (
                      <Text style={muted}>
                        {t('integrations.phone.paused')}
                      </Text>
                    ) : (
                      day?.missing && (
                        <Text style={muted}>
                          {t('integrations.phone.missing')}
                        </Text>
                      )
                    )}
                  </View>
                </View>
              )}
              {error && (
                <Text
                  accessibilityRole="alert"
                  style={[s.copy, { color: c.danger }]}
                >
                  {t(`integrations.phone.error.${error}`)}
                </Text>
              )}
              <Text style={[s.copy, { color: c.text }]}>
                {t(
                  connected
                    ? 'integrations.phone.automatic'
                    : 'integrations.phone.intro',
                )}
              </Text>
              <Text style={muted}>{t('integrations.phone.priority')}</Text>
              <Button
                testID="phone-steps-sync"
                disabled={busy}
                title={t(
                  busy
                    ? 'integrations.garmin.busy'
                    : authorize
                      ? 'integrations.phone.connect'
                      : day?.excluded
                        ? 'integrations.garmin.restore'
                        : 'integrations.garmin.sync',
                )}
                onPress={() =>
                  authorize
                    ? service.connect()
                    : day?.excluded
                      ? service.restoreToday(day.date)
                      : service.sync()
                }
              />
              {bridge.openSettings && (error || day?.missing) && (
                <Button
                  secondary
                  title={t('integrations.phone.settings')}
                  onPress={() => open(true)}
                />
              )}
            </>
          )}
          {shouldShowGarminGuide && (
            <View style={[s.instructions, { backgroundColor: c.raised }]}>
              <Text style={[s.heading, { color: c.text }]}>
                {t('integrations.phone.garmin')}
              </Text>
              <Text style={muted}>
                {t(
                  apple
                    ? 'integrations.phone.ios'
                    : 'integrations.phone.android',
                )}
              </Text>
              <Button
                testID="phone-steps-guide"
                selected
                secondary
                title={t('integrations.phone.guide')}
                onPress={() => open()}
              />
            </View>
          )}
          {linkFailed && (
            <Text
              accessibilityRole="alert"
              style={[s.copy, { color: c.danger }]}
            >
              {t('integrations.phone.link')}
            </Text>
          )}
          {connected && (
            <>
              <Text style={muted}>{t('integrations.phone.keep')}</Text>
              <Button
                testID="phone-steps-stop"
                secondary
                title={t('integrations.phone.pause')}
                onPress={() => service.disconnect()}
              />
            </>
          )}
        </View>
      </Sheet>
    </>
  );
}

const s = StyleSheet.create({
  body: { gap: 14, paddingTop: 4 },
  heading: { fontSize: 16, fontWeight: '700' },
  copy: { fontSize: 14, lineHeight: 21 },
  instructions: { gap: 10, padding: 16, borderRadius: 18 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 18,
  },
  grow: { flex: 1, gap: 4 },
});
