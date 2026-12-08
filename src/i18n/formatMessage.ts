/** Count variants use the FR/EN cardinal rules for the nonnegative integer counts in the UI. */
export function formatMessage(
  messages: Readonly<Record<string, string>>,
  key: string,
  locale: 'fr' | 'en',
  params?: Record<string, string | number>,
): string {
  const template = messages[key]!;
  if (!params) return template;
  const count = params.count ?? params.value;
  const singular = count === 1 || (locale === 'fr' && count === 0);
  const text = singular ? (messages[key + '.one'] ?? template) : template;
  return text.replace(/\{(\w+)\}/g, (original, token: string) =>
    params[token] === undefined ? original : String(params[token]),
  );
}
