import { Page } from '../src/components/ui';
import { ConnectedSocialView } from '../src/features/social/ConnectedSocialView';
export default function Notifications() {
  return (
    <Page insetTop={false}>
      <ConnectedSocialView initialSubTab="NOTIFICATIONS" />
    </Page>
  );
}
