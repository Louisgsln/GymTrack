import { router, useIsFocused } from 'expo-router';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
export default function History() {
  const isFocused = useIsFocused();
  return (
    <HistoryScreen
      isFocused={isFocused}
      initialView="HISTORY"
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/train');
      }}
    />
  );
}
