export const barcodeCameraFr = {
  'barcodeCamera.openScanner': 'Scanner un code-barres',
  'barcodeCamera.title': 'Scanner',
  'barcodeCamera.close': 'Fermer',
  'barcodeCamera.subtitle': 'Place le code-barres dans le cadre',
  'barcodeCamera.permissionUndeterminedTitle': 'Accès à la caméra requis',
  'barcodeCamera.permissionUndeterminedBody':
    'Autorise la caméra pour scanner tes aliments. Aucune image n’est enregistrée ni envoyée.',
  'barcodeCamera.permissionRequestCta': 'Autoriser la caméra',
  'barcodeCamera.permissionRequesting': 'Demande d’autorisation…',
  'barcodeCamera.permissionDeniedTitle': 'Accès à la caméra refusé',
  'barcodeCamera.permissionDeniedBody':
    'Active la caméra dans les réglages ou saisis le code à la main.',
  'barcodeCamera.permissionRetryCta': 'Réessayer l’autorisation',
  'barcodeCamera.settings': 'Ouvrir les réglages',
  'barcodeCamera.settingsError':
    'Ouvre les réglages de ton appareil pour autoriser la caméra.',
  'barcodeCamera.starting': 'Démarrage de la caméra…',
  'barcodeCamera.restart': 'Relancer la caméra',
  'barcodeCamera.unavailableTitle': 'Caméra indisponible',
  'barcodeCamera.unavailableBody':
    'Tu peux réessayer ou saisir le code à la main.',
  'barcodeCamera.torchOn': 'Allumer la lampe',
  'barcodeCamera.torchOff': 'Éteindre la lampe',
  'barcodeCamera.frameGuide': 'Cadre de visée code-barres',
  'barcodeCamera.scanLocked': 'Code-barres détecté : {code}',
  'barcodeCamera.scanAgain': 'Scanner un autre code',
  'barcodeCamera.invalidCode':
    'Code-barres invalide (« {code} »). Vérifie les chiffres.',
  'barcodeCamera.cameraError': 'Impossible de démarrer l’aperçu caméra.',
  'barcodeCamera.manualToggleCta': 'Saisir le code-barres manuellement',
  'barcodeCamera.manualTitle': 'Saisie manuelle',
  'barcodeCamera.back': 'Retour au scanner',
  'barcodeCamera.manualHint': 'Entre les chiffres sous le code-barres.',
  'barcodeCamera.manualLabel': 'Code-barres (EAN / UPC)',
  'barcodeCamera.manualPlaceholder': 'Ex. 3017620422003',
  'barcodeCamera.manualSubmit': 'Valider le code-barres',
} as const;

export type BarcodeCameraKey = keyof typeof barcodeCameraFr;

export const barcodeCameraEn: Record<BarcodeCameraKey, string> = {
  'barcodeCamera.openScanner': 'Scan barcode',
  'barcodeCamera.title': 'Scan barcode',
  'barcodeCamera.close': 'Close',
  'barcodeCamera.subtitle': 'Line up the barcode in the frame',
  'barcodeCamera.permissionUndeterminedTitle': 'Camera access required',
  'barcodeCamera.permissionUndeterminedBody':
    'Allow camera access to scan food barcodes. No images are saved or uploaded.',
  'barcodeCamera.permissionRequestCta': 'Allow camera',
  'barcodeCamera.permissionRequesting': 'Requesting permission…',
  'barcodeCamera.permissionDeniedTitle': 'Camera access denied',
  'barcodeCamera.permissionDeniedBody':
    'Enable the camera in settings or enter the barcode manually.',
  'barcodeCamera.permissionRetryCta': 'Retry permission',
  'barcodeCamera.settings': 'Open settings',
  'barcodeCamera.settingsError':
    'Open your device settings to allow camera access.',
  'barcodeCamera.starting': 'Starting camera…',
  'barcodeCamera.restart': 'Restart camera',
  'barcodeCamera.unavailableTitle': 'Camera unavailable',
  'barcodeCamera.unavailableBody': 'Try again or enter the barcode manually.',
  'barcodeCamera.torchOn': 'Turn torch on',
  'barcodeCamera.torchOff': 'Turn torch off',
  'barcodeCamera.frameGuide': 'Barcode framing guide',
  'barcodeCamera.scanLocked': 'Barcode detected: {code}',
  'barcodeCamera.scanAgain': 'Scan another code',
  'barcodeCamera.invalidCode': 'Invalid barcode ("{code}"). Check the digits.',
  'barcodeCamera.cameraError': 'Could not start the camera preview.',
  'barcodeCamera.manualToggleCta': 'Enter barcode manually',
  'barcodeCamera.manualTitle': 'Manual entry',
  'barcodeCamera.back': 'Back to scanner',
  'barcodeCamera.manualHint': 'Enter the digits below the barcode.',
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
