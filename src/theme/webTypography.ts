import webFontData from './webFonts.json';
export { webFontData };

export function webFontFaces(standalone = false): string {
  function face(key: keyof typeof webFontData, family: string, weight: number) {
    const url = standalone
      ? 'data:font/woff2;base64,' + webFontData[key]
      : `/assets/fonts/${key}.woff2`;
    return `@font-face{font-family:"${family}";font-weight:${weight};font-style:normal;font-display:swap;src:url("${url}") format("woff2")}`;
  }
  return (
    face('dm-sans-400', 'DM Sans', 400) + face('manrope-700', 'Manrope', 700)
  );
}
