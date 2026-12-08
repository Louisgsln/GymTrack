import webFontData from './webFonts.json';
export { webFontData };
export function webFontFaces(standalone = false): string {
  return Object.entries(webFontData)
    .map(([id, data]) => {
      const ui = id === 'instrument-sans';
      const family = ui ? 'Instrument Sans' : 'IBM Plex Mono';
      const weight = ui ? '400 700' : id.slice(-3);
      const url = standalone
        ? 'data:font/woff2;base64,' + data
        : '/assets/fonts/' + id + '.woff2';
      return (
        '@font-face{font-family:"' +
        family +
        '";font-weight:' +
        weight +
        ';font-style:normal;font-display:swap;src:url("' +
        url +
        '") format("woff2")}'
      );
    })
    .join('\n');
}
