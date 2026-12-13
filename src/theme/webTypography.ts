import webFontData from './webFonts.json';
export { webFontData };

export function webFontFaces(standalone = false): string {
  const url = standalone
    ? 'data:font/woff2;base64,' + webFontData.manrope
    : '/assets/fonts/manrope.woff2';
  return `@font-face{font-family:"Manrope";font-weight:200 800;font-style:normal;font-display:swap;src:url("${url}") format("woff2")}`;
}
