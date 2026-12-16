export type LaunchOverlayProps = {
  ready: boolean;
  onLayout(): void;
};

// Only Metro's native entry loads the movie and its decoder.
export function LaunchOverlay(_props: LaunchOverlayProps) {
  return null;
}
