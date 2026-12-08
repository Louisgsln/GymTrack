import type { ReactTestInstance } from 'react-test-renderer';
/** React Native exposes a single label even when the digits use nested Text runs. */
export function renderedText(node: ReactTestInstance): string {
  return node.children
    .map((child) => (typeof child === 'string' ? child : renderedText(child)))
    .join('');
}
