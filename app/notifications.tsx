import { router } from 'expo-router';
import { Page } from '../src/components/ui';
import { ConnectedSocialView } from '../src/features/social/ConnectedSocialView';
export default function Notifications() {
  return (
    <Page>
      <ConnectedSocialView
        initialSubTab="NOTIFICATIONS"
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace('/')
        }
      />
    </Page>
  );
}
