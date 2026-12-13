export function mealIcon(key: string) {
  switch (key) {
    case 'BREAKFAST':
      return 'sunrise';
    case 'LUNCH':
      return 'sun';
    case 'DINNER':
      return 'moon';
    case 'SNACKS':
      return 'apple';
    default:
      return 'utensils';
  }
}
