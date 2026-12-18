export const authFr = {
  // Screen header & status (§10)
  'auth.title': 'Compte & Confidentialité',
  'auth.subtitle': 'Gérez la connexion cloud et l’isolation de vos données.',
  'auth.status.LOCAL_ONLY': 'Mode local actif',
  'auth.status.AUTHENTICATED': 'Compte connecté',
  'auth.status.UNCONFIGURED': 'Synchronisation cloud non configurée',
  'auth.databaseLabel': 'Base de données active : {name}',
  'auth.signedInAs': 'Connecté en tant que {email}',
  'auth.signedInNoEmail': 'Compte connecté ({provider})',
  'auth.provider.EMAIL': 'E-mail',
  'auth.provider.APPLE': 'Apple',
  'auth.provider.GOOGLE': 'Google',

  // Honest unconfigured & isolation notices (§10, §167)
  'auth.unconfiguredTitle': 'Connexion cloud indisponible sur cette build',
  'auth.unconfiguredBody':
    'Les clés Supabase ne sont pas configurées. Aucune authentification simulée n’est utilisée : vos entraînements et votre journal restent enregistrés localement sur cet appareil.',
  'auth.isolationNote':
    'Chaque compte utilise sa propre base SQLite isolée. Vos données locales ne sont jamais fusionnées sans votre accord explicite.',
  'auth.signOutNote':
    'La déconnexion efface uniquement la session locale. Vos bases locale et compte restent intactes sur cet appareil.',

  // Tabs & form fields (§10)
  'auth.tab.signIn': 'Connexion',
  'auth.tab.signUp': 'Créer un compte',
  'auth.tab.reset': 'Mot de passe oublié',
  'auth.field.email': 'Adresse e-mail',
  'auth.field.emailPlaceholder': 'vous@exemple.com',
  'auth.field.password': 'Mot de passe',
  'auth.field.passwordPlaceholder': '8 car. min., A-Z, 0-9, symbole',
  'auth.passwordRule':
    '8 caractères minimum, dont 1 majuscule, 1 chiffre et 1 caractère spécial.',

  // Actions
  'auth.action.signIn': 'Se connecter',
  'auth.action.signUp': 'Créer le compte',
  'auth.action.reset': 'Envoyer le lien de réinitialisation',
  'auth.action.oauthApple': 'Continuer avec Apple',
  'auth.action.oauthGoogle': 'Continuer avec Google',
  'auth.action.signOut': 'Se déconnecter',
  'auth.action.working': 'Traitement en cours…',
  'auth.action.reviewLocalData': 'Examiner les données locales à migrer',
  'auth.oauthDivider': 'Ou continuer avec un fournisseur',

  // Feedback & errors
  'auth.resetSent':
    'Si un compte existe pour {email}, un e-mail de réinitialisation a été envoyé.',
  'auth.unmigratedBanner':
    'Des données locales existent sur cet appareil. Elles restent séparées tant que vous ne confirmez pas leur migration.',
  'auth.error.CONFIG_REQUIRED':
    'La configuration cloud est requise pour cette action.',
  'auth.error.AUTH_INVALID_CREDENTIALS':
    'Adresse e-mail ou mot de passe invalide.',
  'auth.error.AUTH_EMAIL_IN_USE':
    'Cette adresse e-mail est déjà associée à un compte.',
  'auth.error.AUTH_WEAK_PASSWORD':
    'Mot de passe trop faible : utilisez au moins 8 caractères, 1 majuscule, 1 chiffre et 1 caractère spécial.',
  'auth.error.AUTH_SESSION_EXPIRED':
    'Votre session a expiré. Veuillez vous reconnecter.',
  'auth.error.AUTH_UNAVAILABLE':
    'Service d’authentification indisponible. Réessayez plus tard ; vos données locales restent accessibles.',
  'auth.error.AUTH_PROVIDER_UNSUPPORTED':
    'Ce fournisseur d’authentification n’est pas activé.',
  'auth.error.UNKNOWN': 'Impossible de terminer l’opération. Réessayez.',

  // Explicit Local-to-Account Migration Prompt (§10, §167)
  'auth.migration.title': 'Migrer vos données locales ?',
  'auth.migration.subtitle':
    'Choisissez explicitement si vous souhaitez copier les données enregistrées sur cet appareil vers votre compte.',
  'auth.migration.targetAccount': 'Compte destinataire : {email}',
  'auth.migration.neverAutoClaimWarning':
    'Vos données locales ne sont jamais rattachées automatiquement à un compte. Rien n’est copié sans votre confirmation.',
  'auth.migration.localPreservedNote':
    'Votre base locale d’origine reste intacte sur cet appareil en cas d’interruption.',
  'auth.migration.summaryHeading': 'Éléments détectés sur cet appareil',
  'auth.migration.domain.training': 'Entraînement',
  'auth.migration.domain.nutrition': 'Nutrition',
  'auth.migration.domain.health': 'Santé & Progression',
  'auth.migration.domain.profile': 'Profil',
  'auth.migration.countItems': '{count} élément(s)',
  'auth.migration.totalItems': 'Total : {count} élément(s) à copier',
  'auth.migration.empty': 'Aucune donnée locale à migrer.',
  'auth.migration.confirmCta': 'Migrer mes données locales',
  'auth.migration.keepSeparateCta': 'Garder séparé',
  'auth.migration.migrating': 'Migration en cours…',

  // Unified explicit account deletion confirmation (FR/EN)
  'auth.deletion.warning':
    'Votre compte et toutes les données associées seront définitivement supprimés. Cette action est irréversible.',
  'auth.deletion.checkboxLabel':
    'Je comprends que cette suppression est définitive et irréversible.',
  'auth.deletion.phraseLabel': 'Tapez {phrase} pour confirmer',
  'auth.deletion.phrasePlaceholder': 'SUPPRIMER',
  'auth.deletion.phraseExpected': 'SUPPRIMER',
  'auth.deletion.errorRequired':
    'Cochez la confirmation et saisissez {phrase} pour supprimer votre compte.',
  'auth.deletion.confirmCta': 'Supprimer définitivement mon compte',
} as const;

export type AuthMessageKey = keyof typeof authFr;

export const authEn: Record<AuthMessageKey, string> = {
  // Screen header & status (§10)
  'auth.title': 'Account & Privacy',
  'auth.subtitle': 'Manage cloud sign-in and per-account data isolation.',
  'auth.status.LOCAL_ONLY': 'Local-only mode active',
  'auth.status.AUTHENTICATED': 'Signed in',
  'auth.status.UNCONFIGURED': 'Cloud sync not configured',
  'auth.databaseLabel': 'Active database: {name}',
  'auth.signedInAs': 'Signed in as {email}',
  'auth.signedInNoEmail': 'Signed in ({provider})',
  'auth.provider.EMAIL': 'Email',
  'auth.provider.APPLE': 'Apple',
  'auth.provider.GOOGLE': 'Google',

  // Honest unconfigured & isolation notices (§10, §167)
  'auth.unconfiguredTitle': 'Cloud sign-in unavailable on this build',
  'auth.unconfiguredBody':
    'Supabase credentials are not configured. Authentication is never simulated: your workouts and food diary remain stored locally on this device.',
  'auth.isolationNote':
    'Each account uses its own isolated SQLite database. Your local data is never merged without your explicit consent.',
  'auth.signOutNote':
    'Signing out only clears the active session. Both your local and account databases remain intact on this device.',

  // Tabs & form fields (§10)
  'auth.tab.signIn': 'Sign In',
  'auth.tab.signUp': 'Sign Up',
  'auth.tab.reset': 'Reset Password',
  'auth.field.email': 'Email address',
  'auth.field.emailPlaceholder': 'you@example.com',
  'auth.field.password': 'Password',
  'auth.field.passwordPlaceholder': 'Min. 8 chars, A-Z, 0-9, symbol',
  'auth.passwordRule':
    'At least 8 characters, including 1 uppercase letter, 1 number, and 1 special character.',

  // Actions
  'auth.action.signIn': 'Sign In',
  'auth.action.signUp': 'Create Account',
  'auth.action.reset': 'Send Reset Link',
  'auth.action.oauthApple': 'Continue with Apple',
  'auth.action.oauthGoogle': 'Continue with Google',
  'auth.action.signOut': 'Sign Out',
  'auth.action.working': 'Working…',
  'auth.action.reviewLocalData': 'Review local data to migrate',
  'auth.oauthDivider': 'Or continue with a provider',

  // Feedback & errors
  'auth.resetSent':
    'If an account exists for {email}, a password reset email has been sent.',
  'auth.unmigratedBanner':
    'Local data exists on this device. It remains separate unless you explicitly confirm migration.',
  'auth.error.CONFIG_REQUIRED':
    'Cloud configuration is required for this action.',
  'auth.error.AUTH_INVALID_CREDENTIALS': 'Invalid email address or password.',
  'auth.error.AUTH_EMAIL_IN_USE':
    'This email address is already registered to an account.',
  'auth.error.AUTH_WEAK_PASSWORD':
    'Password is too weak: use at least 8 characters, 1 uppercase letter, 1 number, and 1 special character.',
  'auth.error.AUTH_SESSION_EXPIRED':
    'Your session has expired. Please sign in again.',
  'auth.error.AUTH_UNAVAILABLE':
    'Authentication service is unavailable. Try again later; your local data remains accessible.',
  'auth.error.AUTH_PROVIDER_UNSUPPORTED':
    'This authentication provider is not enabled.',
  'auth.error.UNKNOWN': 'Unable to complete the request. Please try again.',

  // Explicit Local-to-Account Migration Prompt (§10, §167)
  'auth.migration.title': 'Migrate your local data?',
  'auth.migration.subtitle':
    'Explicitly choose whether to copy records stored on this device into your account.',
  'auth.migration.targetAccount': 'Destination account: {email}',
  'auth.migration.neverAutoClaimWarning':
    'Local data is never automatically claimed by an account. Nothing is copied without your confirmation.',
  'auth.migration.localPreservedNote':
    'Your original local database remains untouched on this device if anything is interrupted.',
  'auth.migration.summaryHeading': 'Records detected on this device',
  'auth.migration.domain.training': 'Training',
  'auth.migration.domain.nutrition': 'Nutrition',
  'auth.migration.domain.health': 'Health & Progress',
  'auth.migration.domain.profile': 'Profile',
  'auth.migration.countItems': '{count} item(s)',
  'auth.migration.totalItems': 'Total: {count} item(s) to copy',
  'auth.migration.empty': 'No local data to migrate.',
  'auth.migration.confirmCta': 'Migrate my local data',
  'auth.migration.keepSeparateCta': 'Keep separate',
  'auth.migration.migrating': 'Migrating…',

  // Unified explicit account deletion confirmation (FR/EN)
  'auth.deletion.warning':
    'Your account and all associated data will be permanently deleted. This action cannot be undone.',
  'auth.deletion.checkboxLabel':
    'I understand that this deletion is permanent and irreversible.',
  'auth.deletion.phraseLabel': 'Type {phrase} to confirm',
  'auth.deletion.phrasePlaceholder': 'DELETE',
  'auth.deletion.phraseExpected': 'DELETE',
  'auth.deletion.errorRequired':
    'Check the confirmation box and type {phrase} to delete your account.',
  'auth.deletion.confirmCta': 'Permanently delete my account',
};

export function tAuth(
  locale: 'fr' | 'en',
  key: AuthMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? authFr[key] : authEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
