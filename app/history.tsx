import { router } from 'expo-router';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
export default function History() {
  return (
    <HistoryScreen
      initialView="HISTORY"
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/train');
      }}
    />
  );
}
