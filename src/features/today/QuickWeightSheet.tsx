import { BodyValueSheet } from '../progress/BodyEntrySheets';

interface Props {
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
  diaryDate: string;
  lastWeight?: string;
  onSave: (weightKg: number, weighInDate: string) => Promise<void>;
  onClose: () => void;
}

export function QuickWeightSheet({
  locale,
  unit,
  diaryDate,
  lastWeight,
  onSave,
  onClose,
}: Props) {
  return (
    <BodyValueSheet
      mode="quick"
      locale={locale}
      weightUnit={unit}
      referenceDate={diaryDate}
      lastValue={lastWeight}
      onLogWeight={({ weightKg, diaryDate }) => onSave(weightKg, diaryDate)}
      onClose={onClose}
    />
  );
}
