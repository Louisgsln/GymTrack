import { PageInsetProvider } from '../src/components/ui';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
export default function History() {
  return (
    <PageInsetProvider insetTop={false}>
      <HistoryScreen initialView="HISTORY" />
    </PageInsetProvider>
  );
}
