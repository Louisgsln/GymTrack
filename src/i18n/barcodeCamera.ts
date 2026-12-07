export const barcodeCameraFr = {
  'barcodeCamera.openScanner': 'Scanner un code-barres',
  'barcodeCamera.title': 'Scanner un code-barres',
  'barcodeCamera.close': 'Fermer',
  'barcodeCamera.subtitle': 'Placez le code-barres EAN ou UPC dans le cadre.',
  'barcodeCamera.supportedFormats':
    'Formats pris en charge : EAN-13, EAN-8, UPC-A, UPC-E.',
  'barcodeCamera.permissionUndeterminedTitle': 'Accès à la caméra requis',
  'barcodeCamera.permissionUndeterminedBody':
    'Autorisez l’accès à la caméra pour scanner les codes-barres de vos aliments. Aucune image n’est enregistrée ni envoyée.',
  'barcodeCamera.permissionRequestCta': 'Autoriser la caméra',
  'barcodeCamera.permissionRequesting': 'Demande d’autorisation…',
  'barcodeCamera.permissionDeniedTitle': 'Accès à la caméra refusé',
  'barcodeCamera.permissionDeniedBody':
    'L’accès à la caméra est refusé. Vous pouvez l’activer dans les réglages de votre appareil ou saisir le code-barres manuellement ci-dessous.',
  'barcodeCamera.permissionRetryCta': 'Réessayer l’autorisation',
  'barcodeCamera.unavailableTitle': 'Caméra indisponible',
  'barcodeCamera.unavailableBody':
    'Aucune caméra active n’est disponible sur cet appareil ou cet environnement. Utilisez la saisie manuelle ci-dessous.',
  'barcodeCamera.torchOn': 'Allumer la lampe',
  'barcodeCamera.torchOff': 'Éteindre la lampe',
  'barcodeCamera.frameGuide': 'Cadre de visée code-barres',
  'barcodeCamera.scanLocked': 'Code-barres détecté : {code}',
  'barcodeCamera.scanAgain': 'Scanner un autre code',
  'barcodeCamera.invalidCode':
    'Code-barres invalide (« {code} »). Vérifiez le code EAN-8, EAN-13, UPC-A ou UPC-E.',
  'barcodeCamera.cameraError':
    'Impossible de démarrer l’aperçu caméra. Utilisez la saisie manuelle ci-dessous.',
  'barcodeCamera.manualToggleCta': 'Saisir le code-barres manuellement',
  'barcodeCamera.manualTitle': 'Saisie manuelle',
  'barcodeCamera.manualLabel': 'Code-barres (EAN / UPC)',
  'barcodeCamera.manualPlaceholder': 'Ex. 3017620422003',
  'barcodeCamera.manualSubmit': 'Valider le code-barres',
} as const;

export type BarcodeCameraKey = keyof typeof barcodeCameraFr;

export const barcodeCameraEn: Record<BarcodeCameraKey, string> = {
  'barcodeCamera.openScanner': 'Scan barcode',
  'barcodeCamera.title': 'Scan barcode',
  'barcodeCamera.close': 'Close',
  'barcodeCamera.subtitle': 'Align the EAN or UPC barcode inside the frame.',
  'barcodeCamera.supportedFormats':
    'Supported formats: EAN-13, EAN-8, UPC-A, UPC-E.',
  'barcodeCamera.permissionUndeterminedTitle': 'Camera access required',
  'barcodeCamera.permissionUndeterminedBody':
    'Allow camera access to scan food barcodes. No images are saved or uploaded.',
  'barcodeCamera.permissionRequestCta': 'Allow camera',
  'barcodeCamera.permissionRequesting': 'Requesting permission…',
  'barcodeCamera.permissionDeniedTitle': 'Camera access denied',
  'barcodeCamera.permissionDeniedBody':
    'Camera access was denied. You can enable it in your device settings or enter the barcode manually below.',
  'barcodeCamera.permissionRetryCta': 'Retry permission',
  'barcodeCamera.unavailableTitle': 'Camera unavailable',
  'barcodeCamera.unavailableBody':
    'No active camera is available on this device or runtime. Use manual entry below.',
  'barcodeCamera.torchOn': 'Turn torch on',
  'barcodeCamera.torchOff': 'Turn torch off',
  'barcodeCamera.frameGuide': 'Barcode framing guide',
  'barcodeCamera.scanLocked': 'Barcode detected: {code}',
  'barcodeCamera.scanAgain': 'Scan another code',
  'barcodeCamera.invalidCode':
    'Invalid barcode ("{code}"). Check the EAN-8, EAN-13, UPC-A, or UPC-E code.',
  'barcodeCamera.cameraError':
    'Could not start the camera preview. Use manual entry below.',
  'barcodeCamera.manualToggleCta': 'Enter barcode manually',
  'barcodeCamera.manualTitle': 'Manual entry',
  'barcodeCamera.manualLabel': 'Barcode (EAN / UPC)',
  'barcodeCamera.manualPlaceholder': 'e.g. 3017620422003',
  'barcodeCamera.manualSubmit': 'Submit barcode',
};

export function tBarcodeCamera(
  locale: 'fr' | 'en',
  key: BarcodeCameraKey,
  params?: Record<string, string | number>,
): string {
  const template =
    locale === 'fr' ? barcodeCameraFr[key] : barcodeCameraEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
