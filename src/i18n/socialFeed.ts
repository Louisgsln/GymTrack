import { APP_NAME } from '../constants/brand';

export const socialFeedFr = {
  // Local-only transparency banner (P0-07)
  'socialFeed.localMode.title':
    'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
  'socialFeed.localMode.body':
    'Vos publications, abonnements et invitations sont enregistrés sur cet appareil. Utilisez un code d’invitation (@pseudo / gt_invite_…) ou un snapshot partageable pour échanger avec vos proches en bêta locale.',

  // Feed header & scopes (§139, §143)
  'socialFeed.title': 'Fil social & communauté',
  'socialFeed.subtitle':
    'Partagez vos séances sur demande et suivez votre communauté dans le respect de votre vie privée.',
  'socialFeed.scope.FOLLOWING': 'Abonnements',
  'socialFeed.scope.COMMUNITY': 'Communauté',
  'socialFeed.scope.MINE': 'Mes publications',
  'socialFeed.empty.FOLLOWING':
    'Aucune publication dans votre fil d’abonnements pour le moment.',
  'socialFeed.empty.COMMUNITY':
    'Aucune publication publique disponible dans la communauté.',
  'socialFeed.empty.MINE': 'Vous n’avez encore rien publié.',

  // Visibility labels (§137, §139, §143)
  'socialFeed.visibility.label': 'Visibilité',
  'socialFeed.visibility.PRIVATE': 'Privé',
  'socialFeed.visibility.FRIENDS': 'Amis',
  'socialFeed.visibility.PUBLIC': 'Public',

  // Post composer (§143)
  'socialFeed.composer.title': 'Nouvelle publication',
  'socialFeed.composer.openForm': 'Créer un post',
  'socialFeed.composer.closeForm': 'Fermer l’éditeur',
  'socialFeed.composer.bodyLabel': 'Message',
  'socialFeed.composer.bodyPlaceholder':
    'Partagez un bilan d’entraînement ou une note avec la communauté…',
  'socialFeed.composer.submit': 'Publier',
  'socialFeed.composer.emptyError': 'Saisissez un message avant de publier.',
  'socialFeed.composer.submitError':
    'Impossible de publier ce message pour le moment.',

  // Workout share card (§139)
  'socialFeed.workoutShare.title': 'Partager une séance terminée',
  'socialFeed.workoutShare.openForm': 'Partager une séance',
  'socialFeed.workoutShare.closeForm': 'Fermer le partage',
  'socialFeed.workoutShare.workoutLabel': 'Séance terminée',
  'socialFeed.workoutShare.captionLabel': 'Légende (facultatif)',
  'socialFeed.workoutShare.captionPlaceholder':
    'Ressenti, objectif de la séance…',
  'socialFeed.workoutShare.hideWeightsLabel':
    'Masquer les charges et le volume',
  'socialFeed.workoutShare.hideWeightsHint':
    'Lorsque activé, le volume total (kg) est omis de la publication.',
  'socialFeed.workoutShare.privacyNotice':
    'Publication manuelle uniquement : calories, poids corporel, journal alimentaire et traitements ne sont jamais partagés.',
  'socialFeed.workoutShare.submit': 'Partager la séance',
  'socialFeed.workoutShare.submitError':
    'Impossible de partager cette séance pour le moment.',

  // Feed cards & workout metrics
  'socialFeed.card.workoutBadge': 'Séance',
  'socialFeed.card.postBadge': 'Publication',
  'socialFeed.card.duration': '{minutes} min',
  'socialFeed.card.sets': '{count} séries',
  'socialFeed.card.exercises': '{count} exercices',
  'socialFeed.card.prs': '{count} PR',
  'socialFeed.card.volume': '{kg} kg',
  'socialFeed.card.weightsHidden': 'Charges masquées',
  'socialFeed.card.delete': 'Supprimer',
  'socialFeed.card.deleteConfirmPrompt':
    'Supprimer définitivement cette publication ?',
  'socialFeed.card.deleteConfirm': 'Confirmer la suppression',
  'socialFeed.card.deleteCancel': 'Annuler',
  'socialFeed.card.deleteError':
    'Impossible de supprimer cette publication pour le moment.',
  'socialFeed.card.report': 'Signaler',

  // Likes & optimistic rollback (§139, §143, §223)
  'socialFeed.like.action': 'J’aime ({count})',
  'socialFeed.like.activeAction': 'Aimé ({count})',
  'socialFeed.like.count': '{count} réaction(s)',
  'socialFeed.like.rollbackError':
    'Impossible d’enregistrer votre réaction. Le compteur a été restauré.',
  'socialFeed.author.fallback': `Membre ${APP_NAME}`,

  // Member directory & search/follow/block
  'socialFeed.directory.title': 'Trouver et suivre des membres',
  'socialFeed.directory.subtitle':
    'Ajoutez un partenaire via son @pseudo ou son code d’invitation (gt_invite_…), sans jamais manipuler d’identifiant technique.',
  'socialFeed.directory.myInviteTitle': 'Mon code d’invitation',
  'socialFeed.directory.myInviteHint':
    'Partagez ce lien ou ce code avec un proche pour qu’il vous ajoute en un geste.',
  'socialFeed.directory.copyInviteAction': 'Copier mon lien d’invitation',
  'socialFeed.directory.inviteCopied': 'Lien d’invitation prêt à être partagé.',
  'socialFeed.directory.inviteCopyError':
    'Impossible de partager votre lien d’invitation pour le moment.',
  'socialFeed.directory.searchLabel': 'Pseudo (@handle) ou code d’invitation',
  'socialFeed.directory.searchPlaceholder': 'Ex. @sarah ou gt_invite_…',
  'socialFeed.directory.aliasLabel': 'Pseudo / nom d’affichage (facultatif)',
  'socialFeed.directory.aliasPlaceholder': 'Ex. Sarah',
  'socialFeed.directory.followAction': 'Suivre',
  'socialFeed.directory.unfollowAction': 'Ne plus suivre',
  'socialFeed.directory.requestAction': 'Demander à suivre',
  'socialFeed.directory.blockAction': 'Bloquer',
  'socialFeed.directory.unblockAction': 'Débloquer',
  'socialFeed.directory.inspectAction': 'Voir le profil',
  'socialFeed.directory.backToOwnProfile': 'Revenir à mon profil',
  'socialFeed.directory.followingTitle': 'Abonnements actifs ({count})',
  'socialFeed.directory.followingEmpty': 'Vous ne suivez encore aucun membre.',
  'socialFeed.directory.blockedTitle': 'Comptes bloqués ({count})',
  'socialFeed.directory.invalidTarget':
    'Saisissez un @pseudo (ex. @sarah), un code gt_invite_… ou sélectionnez un membre connu.',
  'socialFeed.directory.selfError':
    'Vous ne pouvez pas effectuer cette action sur votre propre compte.',
  'socialFeed.directory.actionError':
    'Impossible de mettre à jour cette relation pour le moment.',
  'socialFeed.directory.followSuccess': 'Membre ajouté à vos abonnements.',
  'socialFeed.directory.blockSuccess': 'Utilisateur bloqué.',
  'socialFeed.directory.unblockSuccess': 'Utilisateur débloqué.',

  // Comments (§139, §143)
  'socialFeed.comments.toggle': 'Commentaires ({count})',
  'socialFeed.comments.empty': 'Aucun commentaire pour le moment.',
  'socialFeed.comments.inputLabel': 'Ajouter un commentaire',
  'socialFeed.comments.inputPlaceholder': 'Écrire un commentaire…',
  'socialFeed.comments.submit': 'Envoyer',
  'socialFeed.comments.emptyError':
    'Saisissez un commentaire avant de l’envoyer.',
  'socialFeed.comments.blockedError':
    'Impossible de commenter : cet utilisateur est bloqué.',
  'socialFeed.comments.submitError':
    'Impossible d’ajouter ce commentaire pour le moment.',

  // Social profile (§137, §138, §146)
  'socialFeed.profile.title': 'Profil social',
  'socialFeed.profile.privateBadge': 'Compte privé',
  'socialFeed.profile.followers': 'Abonnés : {count}',
  'socialFeed.profile.following': 'Abonnements : {count}',
  'socialFeed.profile.workoutPosts': 'Séances partagées : {count}',
  'socialFeed.profile.follow': 'Suivre',
  'socialFeed.profile.unfollow': 'Ne plus suivre',
  'socialFeed.profile.requestFollow': 'Demander à suivre',
  'socialFeed.profile.requestPending': 'Demande envoyée',
  'socialFeed.profile.block': 'Bloquer l’utilisateur',
  'socialFeed.profile.blockConfirmPrompt':
    'Bloquer cet utilisateur mettra fin aux abonnements et masquera ses contenus.',
  'socialFeed.profile.blockConfirm': 'Confirmer le blocage',
  'socialFeed.profile.blockCancel': 'Annuler',
  'socialFeed.profile.unblock': 'Débloquer l’utilisateur',
  'socialFeed.profile.blockedBanner':
    'Cet utilisateur est bloqué. Ses publications et interactions sont masquées.',
  'socialFeed.profile.reportUser': 'Signaler cet utilisateur',
  'socialFeed.profile.actionError':
    'Impossible d’effectuer cette action pour le moment.',

  // Social privacy settings (§137, §140, §148, §149)
  'socialFeed.privacy.title': 'Paramètres de confidentialité sociale',
  'socialFeed.privacy.subtitle':
    'Par défaut, votre journal alimentaire reste privé et tous les partages sont désactivés.',
  'socialFeed.privacy.diaryVisibility': 'Journal alimentaire : {scope}',
  'socialFeed.privacy.diaryScope.PRIVATE': 'Privé',
  'socialFeed.privacy.diaryScope.FRIENDS': 'Amis',
  'socialFeed.privacy.diaryScope.PUBLIC': 'Public',
  'socialFeed.privacy.diaryScope.ACCESS_LINK': 'Lien d’accès',
  'socialFeed.privacy.autoPublishWorkouts': 'Publication auto des séances',
  'socialFeed.privacy.shareBodyWeight': 'Partager le poids corporel',
  'socialFeed.privacy.leaderboardOptIn': 'Participer aux classements',
  'socialFeed.privacy.comparisonOptIn': 'Autoriser les comparaisons',
  'socialFeed.privacy.toggleOn': 'Activé',
  'socialFeed.privacy.toggleOff': 'Désactivé',

  // Follow requests (§138)
  'socialFeed.requests.title': 'Demandes d’abonnement',
  'socialFeed.requests.incomingTitle': 'Demandes reçues',
  'socialFeed.requests.outgoingTitle': 'Demandes envoyées',
  'socialFeed.requests.empty': 'Aucune demande d’abonnement en attente.',
  'socialFeed.requests.accept': 'Accepter',
  'socialFeed.requests.decline': 'Refuser',
  'socialFeed.requests.cancel': 'Annuler la demande',
  'socialFeed.requests.actionError':
    'Impossible de traiter cette demande pour le moment.',

  // Account visibility & public profile discovery
  'socialFeed.tab.following': 'Abonnements',
  'socialFeed.tab.discover': 'Découvrir',
  'socialFeed.accountVisibility.title': 'Visibilité du compte',
  'socialFeed.accountVisibility.publicLabel': 'Compte public',
  'socialFeed.accountVisibility.privateLabel': 'Compte privé',
  'socialFeed.accountVisibility.publicBadge': 'Public',
  'socialFeed.accountVisibility.privateBadge': 'Privé',
  'socialFeed.accountVisibility.publicHint':
    'Votre profil apparaît dans la découverte publique et vos publications publiques sont consultables.',
  'socialFeed.accountVisibility.privateHint':
    'Votre compte est privé par défaut : il n’apparaît pas dans la découverte et ne peut pas être consulté.',
  'socialFeed.accountVisibility.toggleLabel': 'Compte public (découvrable)',
  'socialFeed.accountVisibility.bioLabel': 'Bio publique (facultatif)',
  'socialFeed.accountVisibility.bioPlaceholder':
    'Ex. Prépa semi-marathon & force 4x/semaine…',
  'socialFeed.accountVisibility.save': 'Enregistrer',
  'socialFeed.accountVisibility.saved': 'Visibilité mise à jour.',
  'socialFeed.discover.searchPlaceholder':
    'Rechercher un profil public (@pseudo, nom)…',
  'socialFeed.discover.privacyBanner':
    'Seuls les comptes réglés en public apparaissent ici. Les comptes privés restent masqués et inaccessibles.',
  'socialFeed.discover.ownPrivateBannerTitle': 'Votre compte est privé',
  'socialFeed.discover.ownPrivateBannerBody':
    'Personne ne peut vous découvrir ni consulter votre profil tant qu’il reste privé.',
  'socialFeed.discover.ownPrivateBannerAction': 'Gérer ma visibilité',
  'socialFeed.discover.empty': 'Aucun profil public trouvé pour le moment.',
  'socialFeed.discover.emptySearch':
    'Aucun profil public ne correspond à « {query} ».',
  'socialFeed.discover.followingBadge': 'Abonné',
  'socialFeed.discover.postsCount': '{count} pub.',
  'socialFeed.discover.followersShort': '{count} abonné(s)',
  'socialFeed.discover.viewProfile': 'Voir le profil',
  'socialFeed.discover.sport.strength': 'Musculation',
  'socialFeed.discover.sport.running': 'Course',
  'socialFeed.discover.sport.both': 'Hybride',
  'socialFeed.profile.privateLockedTitle': 'Compte privé',
  'socialFeed.profile.privateLockedBody':
    'Ce compte est privé. Son profil, ses statistiques et ses publications ne peuvent pas être consultés.',
  'socialFeed.profile.notFoundTitle': 'Profil introuvable',
  'socialFeed.profile.notFoundBody':
    'Ce profil n’est pas disponible ou a été supprimé.',
  'socialFeed.profile.publicPostsTitle': 'Publications publiques',
  'socialFeed.profile.publicPostsEmpty':
    'Aucune publication publique pour le moment.',

  // Report modal (§147)
  'socialFeed.report.title': 'Signaler un contenu',
  'socialFeed.report.subtitle':
    'Indiquez la raison de votre signalement. Notre équipe modère chaque signalement.',
  'socialFeed.report.targetLabel': 'Cible : {targetType}',
  'socialFeed.report.target.USER': 'Utilisateur',
  'socialFeed.report.target.POST': 'Publication',
  'socialFeed.report.target.WORKOUT_POST': 'Séance partagée',
  'socialFeed.report.target.COMMENT': 'Commentaire',
  'socialFeed.report.target.GROUP_POST': 'Publication de groupe',
  'socialFeed.report.target.GROUP_COMMENT': 'Commentaire de groupe',
  'socialFeed.report.reasonLabel': 'Motif du signalement',
  'socialFeed.report.reason.SPAM': 'Spam ou contenu indésirable',
  'socialFeed.report.reason.HARASSMENT': 'Harcèlement ou intimidation',
  'socialFeed.report.reason.HATE': 'Discours haineux',
  'socialFeed.report.reason.MISINFORMATION': 'Désinformation dangereuse',
  'socialFeed.report.reason.SELF_HARM': 'Automutilation ou danger grave',
  'socialFeed.report.reason.INAPPROPRIATE': 'Contenu inapproprié',
  'socialFeed.report.reason.OTHER': 'Autre motif',
  'socialFeed.report.detailsLabel': 'Détails supplémentaires (facultatif)',
  'socialFeed.report.detailsPlaceholder': 'Précisez le contexte si utile…',
  'socialFeed.report.submit': 'Envoyer le signalement',
  'socialFeed.report.cancel': 'Fermer',
  'socialFeed.report.submitted':
    'Signalement enregistré. Merci de contribuer à une communauté sûre.',
  'socialFeed.report.duplicateError':
    'Vous avez déjà un signalement ouvert pour cet élément.',
  'socialFeed.report.genericError':
    'Impossible d’envoyer ce signalement pour le moment.',
} as const;

export type SocialFeedMessageKey = keyof typeof socialFeedFr;

export const socialFeedEn: Record<SocialFeedMessageKey, string> = {
  // Local-only transparency banner (P0-07)
  'socialFeed.localMode.title':
    'Local mode — multi-user sync requires a connected Supabase server',
  'socialFeed.localMode.body':
    'Your posts, follows, and invites are stored on this device. Use an invite code (@handle / gt_invite_…) or a portable diary snapshot to share with friends during local beta.',

  // Feed header & scopes (§139, §143)
  'socialFeed.title': 'Social & Community Feed',
  'socialFeed.subtitle':
    'Share finished workouts intentionally and follow your community with privacy-first defaults.',
  'socialFeed.scope.FOLLOWING': 'Following',
  'socialFeed.scope.COMMUNITY': 'Community',
  'socialFeed.scope.MINE': 'My Posts',
  'socialFeed.empty.FOLLOWING': 'No posts in your following feed yet.',
  'socialFeed.empty.COMMUNITY': 'No public community posts available yet.',
  'socialFeed.empty.MINE': 'You have not published any posts yet.',

  // Visibility labels (§137, §139, §143)
  'socialFeed.visibility.label': 'Visibility',
  'socialFeed.visibility.PRIVATE': 'Private',
  'socialFeed.visibility.FRIENDS': 'Friends',
  'socialFeed.visibility.PUBLIC': 'Public',

  // Post composer (§143)
  'socialFeed.composer.title': 'New Post',
  'socialFeed.composer.openForm': 'Create Post',
  'socialFeed.composer.closeForm': 'Close Composer',
  'socialFeed.composer.bodyLabel': 'Message',
  'socialFeed.composer.bodyPlaceholder':
    'Share a training update or note with the community…',
  'socialFeed.composer.submit': 'Publish',
  'socialFeed.composer.emptyError': 'Enter a message before publishing.',
  'socialFeed.composer.submitError': 'Unable to publish this post right now.',

  // Workout share card (§139)
  'socialFeed.workoutShare.title': 'Share Finished Workout',
  'socialFeed.workoutShare.openForm': 'Share a Workout',
  'socialFeed.workoutShare.closeForm': 'Close Workout Share',
  'socialFeed.workoutShare.workoutLabel': 'Finished workout',
  'socialFeed.workoutShare.captionLabel': 'Caption (optional)',
  'socialFeed.workoutShare.captionPlaceholder': 'How the session felt, goals…',
  'socialFeed.workoutShare.hideWeightsLabel': 'Hide weights and total volume',
  'socialFeed.workoutShare.hideWeightsHint':
    'When enabled, total volume (kg) is omitted from the shared workout post.',
  'socialFeed.workoutShare.privacyNotice':
    'Manual sharing only: calories, body weight, food diary, and medication are never shared.',
  'socialFeed.workoutShare.submit': 'Share Workout',
  'socialFeed.workoutShare.submitError':
    'Unable to share this workout right now.',

  // Feed cards & workout metrics
  'socialFeed.card.workoutBadge': 'Workout',
  'socialFeed.card.postBadge': 'Post',
  'socialFeed.card.duration': '{minutes} min',
  'socialFeed.card.sets': '{count} sets',
  'socialFeed.card.exercises': '{count} exercises',
  'socialFeed.card.prs': '{count} PRs',
  'socialFeed.card.volume': '{kg} kg',
  'socialFeed.card.weightsHidden': 'Weights hidden',
  'socialFeed.card.delete': 'Delete',
  'socialFeed.card.deleteConfirmPrompt': 'Permanently delete this post?',
  'socialFeed.card.deleteConfirm': 'Confirm Delete',
  'socialFeed.card.deleteCancel': 'Cancel',
  'socialFeed.card.deleteError': 'Unable to delete this post right now.',
  'socialFeed.card.report': 'Report',

  // Likes & optimistic rollback (§139, §143, §223)
  'socialFeed.like.action': 'Like ({count})',
  'socialFeed.like.activeAction': 'Liked ({count})',
  'socialFeed.like.count': '{count} reaction(s)',
  'socialFeed.like.rollbackError':
    'Could not save your reaction. Like count was restored.',
  'socialFeed.author.fallback': `${APP_NAME} member`,

  // Member directory & search/follow/block
  'socialFeed.directory.title': 'Find & Follow Members',
  'socialFeed.directory.subtitle':
    'Add a training partner with their @handle or invite code (gt_invite_…), without ever handling raw technical IDs.',
  'socialFeed.directory.myInviteTitle': 'My invite code',
  'socialFeed.directory.myInviteHint':
    'Share this link or code with a friend so they can add you in one tap.',
  'socialFeed.directory.copyInviteAction': 'Copy my invite link',
  'socialFeed.directory.inviteCopied': 'Invite link ready to share.',
  'socialFeed.directory.inviteCopyError':
    'Unable to share your invite link right now.',
  'socialFeed.directory.searchLabel': 'Handle (@username) or invite code',
  'socialFeed.directory.searchPlaceholder': 'e.g. @sarah or gt_invite_…',
  'socialFeed.directory.aliasLabel': 'Display name / handle (optional)',
  'socialFeed.directory.aliasPlaceholder': 'e.g. Sarah',
  'socialFeed.directory.followAction': 'Follow',
  'socialFeed.directory.unfollowAction': 'Unfollow',
  'socialFeed.directory.requestAction': 'Request follow',
  'socialFeed.directory.blockAction': 'Block',
  'socialFeed.directory.unblockAction': 'Unblock',
  'socialFeed.directory.inspectAction': 'View profile',
  'socialFeed.directory.backToOwnProfile': 'Back to my profile',
  'socialFeed.directory.followingTitle': 'Following ({count})',
  'socialFeed.directory.followingEmpty': 'You are not following anyone yet.',
  'socialFeed.directory.blockedTitle': 'Blocked accounts ({count})',
  'socialFeed.directory.invalidTarget':
    'Enter a @handle (e.g. @sarah), a gt_invite_… code, or select a known member.',
  'socialFeed.directory.selfError':
    'You cannot perform this action on your own account.',
  'socialFeed.directory.actionError':
    'Unable to update this relationship right now.',
  'socialFeed.directory.followSuccess': 'Member added to your following list.',
  'socialFeed.directory.blockSuccess': 'User blocked.',
  'socialFeed.directory.unblockSuccess': 'User unblocked.',

  // Comments (§139, §143)
  'socialFeed.comments.toggle': 'Comments ({count})',
  'socialFeed.comments.empty': 'No comments yet.',
  'socialFeed.comments.inputLabel': 'Add a comment',
  'socialFeed.comments.inputPlaceholder': 'Write a comment…',
  'socialFeed.comments.submit': 'Send',
  'socialFeed.comments.emptyError': 'Enter a comment before sending.',
  'socialFeed.comments.blockedError':
    'Cannot comment because this user is blocked.',
  'socialFeed.comments.submitError': 'Unable to add this comment right now.',

  // Social profile (§137, §138, §146)
  'socialFeed.profile.title': 'Social Profile',
  'socialFeed.profile.privateBadge': 'Private account',
  'socialFeed.profile.followers': 'Followers: {count}',
  'socialFeed.profile.following': 'Following: {count}',
  'socialFeed.profile.workoutPosts': 'Shared workouts: {count}',
  'socialFeed.profile.follow': 'Follow',
  'socialFeed.profile.unfollow': 'Unfollow',
  'socialFeed.profile.requestFollow': 'Request Follow',
  'socialFeed.profile.requestPending': 'Request Pending',
  'socialFeed.profile.block': 'Block User',
  'socialFeed.profile.blockConfirmPrompt':
    'Blocking this user severs follows and hides all of their content.',
  'socialFeed.profile.blockConfirm': 'Confirm Block',
  'socialFeed.profile.blockCancel': 'Cancel',
  'socialFeed.profile.unblock': 'Unblock User',
  'socialFeed.profile.blockedBanner':
    'This user is blocked. Their posts and interactions are hidden.',
  'socialFeed.profile.reportUser': 'Report User',
  'socialFeed.profile.actionError': 'Unable to complete this action right now.',

  // Social privacy settings (§137, §140, §148, §149)
  'socialFeed.privacy.title': 'Social Privacy Settings',
  'socialFeed.privacy.subtitle':
    'By default, your nutrition diary stays private and all sharing opt-ins are off.',
  'socialFeed.privacy.diaryVisibility': 'Nutrition diary: {scope}',
  'socialFeed.privacy.diaryScope.PRIVATE': 'Private',
  'socialFeed.privacy.diaryScope.FRIENDS': 'Friends',
  'socialFeed.privacy.diaryScope.PUBLIC': 'Public',
  'socialFeed.privacy.diaryScope.ACCESS_LINK': 'Access link',
  'socialFeed.privacy.autoPublishWorkouts': 'Auto-publish workouts',
  'socialFeed.privacy.shareBodyWeight': 'Share body weight',
  'socialFeed.privacy.leaderboardOptIn': 'Join leaderboards',
  'socialFeed.privacy.comparisonOptIn': 'Allow user comparisons',
  'socialFeed.privacy.toggleOn': 'On',
  'socialFeed.privacy.toggleOff': 'Off',

  // Follow requests (§138)
  'socialFeed.requests.title': 'Follow Requests',
  'socialFeed.requests.incomingTitle': 'Incoming requests',
  'socialFeed.requests.outgoingTitle': 'Outgoing requests',
  'socialFeed.requests.empty': 'No pending follow requests.',
  'socialFeed.requests.accept': 'Accept',
  'socialFeed.requests.decline': 'Decline',
  'socialFeed.requests.cancel': 'Cancel Request',
  'socialFeed.requests.actionError':
    'Unable to process this request right now.',

  // Account visibility & public profile discovery
  'socialFeed.tab.following': 'Following',
  'socialFeed.tab.discover': 'Discover',
  'socialFeed.accountVisibility.title': 'Account Visibility',
  'socialFeed.accountVisibility.publicLabel': 'Public account',
  'socialFeed.accountVisibility.privateLabel': 'Private account',
  'socialFeed.accountVisibility.publicBadge': 'Public',
  'socialFeed.accountVisibility.privateBadge': 'Private',
  'socialFeed.accountVisibility.publicHint':
    'Your profile appears in public discovery and your public posts can be viewed.',
  'socialFeed.accountVisibility.privateHint':
    'Your account is private by default: it never appears in discovery and cannot be viewed.',
  'socialFeed.accountVisibility.toggleLabel': 'Public account (discoverable)',
  'socialFeed.accountVisibility.bioLabel': 'Public bio (optional)',
  'socialFeed.accountVisibility.bioPlaceholder':
    'e.g. Half-marathon prep & strength 4x/week…',
  'socialFeed.accountVisibility.save': 'Save',
  'socialFeed.accountVisibility.saved': 'Visibility updated.',
  'socialFeed.discover.searchPlaceholder':
    'Search public profiles (@handle, name)…',
  'socialFeed.discover.privacyBanner':
    'Only accounts set to public appear here. Private accounts stay hidden and cannot be viewed.',
  'socialFeed.discover.ownPrivateBannerTitle': 'Your account is private',
  'socialFeed.discover.ownPrivateBannerBody':
    'No one can discover or view your profile while it stays private.',
  'socialFeed.discover.ownPrivateBannerAction': 'Manage visibility',
  'socialFeed.discover.empty': 'No public profiles to discover yet.',
  'socialFeed.discover.emptySearch': 'No public profile matches “{query}”.',
  'socialFeed.discover.followingBadge': 'Following',
  'socialFeed.discover.postsCount': '{count} posts',
  'socialFeed.discover.followersShort': '{count} follower(s)',
  'socialFeed.discover.viewProfile': 'View profile',
  'socialFeed.discover.sport.strength': 'Strength',
  'socialFeed.discover.sport.running': 'Running',
  'socialFeed.discover.sport.both': 'Hybrid',
  'socialFeed.profile.privateLockedTitle': 'Private account',
  'socialFeed.profile.privateLockedBody':
    'This account is private. Its profile, stats, and posts cannot be viewed.',
  'socialFeed.profile.notFoundTitle': 'Profile unavailable',
  'socialFeed.profile.notFoundBody':
    'This profile is not available or was deleted.',
  'socialFeed.profile.publicPostsTitle': 'Public posts',
  'socialFeed.profile.publicPostsEmpty': 'No public posts yet.',

  // Report modal (§147)
  'socialFeed.report.title': 'Report Content',
  'socialFeed.report.subtitle':
    'Select a reason for reporting. Reports are reviewed to keep the community safe.',
  'socialFeed.report.targetLabel': 'Target: {targetType}',
  'socialFeed.report.target.USER': 'User',
  'socialFeed.report.target.POST': 'Post',
  'socialFeed.report.target.WORKOUT_POST': 'Workout post',
  'socialFeed.report.target.COMMENT': 'Comment',
  'socialFeed.report.target.GROUP_POST': 'Group post',
  'socialFeed.report.target.GROUP_COMMENT': 'Group comment',
  'socialFeed.report.reasonLabel': 'Report reason',
  'socialFeed.report.reason.SPAM': 'Spam or unwanted content',
  'socialFeed.report.reason.HARASSMENT': 'Harassment or bullying',
  'socialFeed.report.reason.HATE': 'Hate speech',
  'socialFeed.report.reason.MISINFORMATION': 'Dangerous misinformation',
  'socialFeed.report.reason.SELF_HARM': 'Self-harm or severe danger',
  'socialFeed.report.reason.INAPPROPRIATE': 'Inappropriate content',
  'socialFeed.report.reason.OTHER': 'Other reason',
  'socialFeed.report.detailsLabel': 'Additional details (optional)',
  'socialFeed.report.detailsPlaceholder': 'Provide helpful context…',
  'socialFeed.report.submit': 'Submit Report',
  'socialFeed.report.cancel': 'Close',
  'socialFeed.report.submitted':
    'Report submitted. Thank you for helping keep the community safe.',
  'socialFeed.report.duplicateError':
    'You already have an open report for this item.',
  'socialFeed.report.genericError': 'Unable to submit this report right now.',
};

export function tSocialFeed(
  locale: 'fr' | 'en',
  key: SocialFeedMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? socialFeedFr[key] : socialFeedEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
