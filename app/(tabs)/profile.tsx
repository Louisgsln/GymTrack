import { useState } from 'react';
import { Page, Label, Card, Button, Row } from '../../src/components/ui';
import { useTranslation } from '../../src/i18n/useTranslation';
import { usePreferences, type Preferences } from '../../src/store/preferences';
import { useServices } from '../../src/providers/AppProvider';
import { useAction } from '../../src/hooks/useAction';
import { ConnectedAccountView } from '../../src/features/auth/ConnectedAccountView';
import { ConnectedSocialView } from '../../src/features/social/ConnectedSocialView';
import { ConnectedEcosystemView } from '../../src/features/platform/ConnectedEcosystemView';
import { PlateCalculator } from '../../src/features/calculators/PlateCalculator';
export default function Profile() {
  const t = useTranslation();
  const preferences = usePreferences();
  const { settings } = useServices();
  const { run, retry, pending, error } = useAction();
  const [section, setSection] = useState<'PROFILE' | 'SOCIAL' | 'MORE'>(
    'PROFILE',
  );
  const [platesOpen, setPlatesOpen] = useState(false);
  const update = (patch: Partial<Preferences>) => {
    const next = { ...usePreferences.getState(), ...patch };
    void run(async () => {
      await settings.save(next);
      usePreferences.setState(next);
    });
  };
  return (
    <Page>
      <Label title testID="profile-screen">
        {t('profileModeSettings')}
      </Label>
      <Row>
        <Button
          title={t('profileModeSettings')}
          selected={section === 'PROFILE'}
          secondary={section !== 'PROFILE'}
          onPress={() => setSection('PROFILE')}
        />
        <Button
          title={t('profileModeSocial')}
          selected={section === 'SOCIAL'}
          secondary={section !== 'SOCIAL'}
          onPress={() => setSection('SOCIAL')}
        />
        <Button
          title={t('profileModeMore')}
          selected={section === 'MORE'}
          secondary={section !== 'MORE'}
          onPress={() => setSection('MORE')}
        />
      </Row>
      {section === 'SOCIAL' ? (
        <ConnectedSocialView />
      ) : section === 'MORE' ? (
        <ConnectedEcosystemView />
      ) : (
        <>
          <ConnectedAccountView />
          <Card>
            <Label>{t('profileTrainingToolsTitle')}</Label>
            <Label muted>{t('profileTrainingToolsHelp')}</Label>
            <Button
              title={t('plateCalculator')}
              secondary
              onPress={() => setPlatesOpen(true)}
            />
          </Card>
          {platesOpen && (
            <PlateCalculator onClose={() => setPlatesOpen(false)} />
          )}
          <Card>
            <Label>{t('localMode')}</Label>
            <Label muted>{t('localDetails')}</Label>
          </Card>
          <Card>
            <Label>{t('theme')}</Label>
            <Row>
              {(['system', 'dark', 'light'] as const).map((theme) => (
                <Button
                  key={theme}
                  title={t(theme)}
                  secondary={preferences.theme !== theme}
                  disabled={pending || error}
                  onPress={() => update({ theme })}
                />
              ))}
            </Row>
          </Card>
          <Card>
            <Label>{t('language')}</Label>
            <Row>
              <Button
                title={t('french')}
                secondary={preferences.locale !== 'fr'}
                disabled={pending || error}
                onPress={() => update({ locale: 'fr' })}
              />
              <Button
                title={t('english')}
                secondary={preferences.locale !== 'en'}
                disabled={pending || error}
                onPress={() => update({ locale: 'en' })}
              />
            </Row>
          </Card>
          <Card>
            <Label>{t('units')}</Label>
            <Row>
              {(['kg', 'lb'] as const).map((weightUnit) => (
                <Button
                  key={weightUnit}
                  title={weightUnit}
                  secondary={preferences.weightUnit !== weightUnit}
                  disabled={pending || error}
                  onPress={() => update({ weightUnit })}
                />
              ))}
            </Row>
          </Card>
          <Card>
            <Label>{t('effort')}</Label>
            <Row>
              {(['RPE', 'RIR', 'OFF'] as const).map((effort) => (
                <Button
                  key={effort}
                  title={effort === 'OFF' ? t('off') : effort}
                  secondary={preferences.effort !== effort}
                  disabled={pending || error}
                  onPress={() => update({ effort })}
                />
              ))}
            </Row>
          </Card>
          {error && (
            <>
              <Label>{t('error')}</Label>
              <Button
                title={t('retry')}
                disabled={pending}
                onPress={() => {
                  void retry();
                }}
              />
            </>
          )}
        </>
      )}
    </Page>
  );
}
