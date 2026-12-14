import { APP_NAME } from '../constants/brand';

export const groupsNotifsFr = {
  // Groups directory & creation (§144)
  'groupsNotifs.groups.title': 'Groupes communautaires',
  'groupsNotifs.groups.subtitle':
    'Rejoignez des groupes thématiques ou créez votre propre communauté modérée.',
  'groupsNotifs.groups.searchLabel': 'Rechercher un groupe',
  'groupsNotifs.groups.searchPlaceholder': 'Nom, identifiant ou sujet…',
  'groupsNotifs.groups.filter.ALL': 'Tous',
  'groupsNotifs.groups.filter.PUBLIC': 'Publics',
  'groupsNotifs.groups.filter.PRIVATE': 'Privés',
  'groupsNotifs.groups.createToggle': 'Créer un groupe',
  'groupsNotifs.groups.createCancel': 'Annuler la création',
  'groupsNotifs.groups.createTitle': 'Nouveau groupe communautaire',
  'groupsNotifs.groups.nameLabel': 'Nom du groupe',
  'groupsNotifs.groups.namePlaceholder': 'Ex. Force & Hypertrophie',
  'groupsNotifs.groups.slugLabel': 'Identifiant URL (facultatif)',
  'groupsNotifs.groups.slugPlaceholder': 'ex. force-hypertrophie',
  'groupsNotifs.groups.descriptionLabel': 'Description (facultatif)',
  'groupsNotifs.groups.descriptionPlaceholder':
    'Objectif du groupe et règles de bienveillance…',
  'groupsNotifs.groups.visibilityLabel': 'Visibilité du groupe',
  'groupsNotifs.groups.visibility.PUBLIC': 'Public',
  'groupsNotifs.groups.visibility.PRIVATE': 'Privé',
  'groupsNotifs.groups.moderationToggle':
    'Exiger la validation des publications par un modérateur',
  'groupsNotifs.groups.moderationBadge': 'Publications modérées',
  'groupsNotifs.groups.createSubmit': 'Créer le groupe',
  'groupsNotifs.groups.invalidName': 'Saisissez un nom de groupe.',
  'groupsNotifs.groups.invalidSlug':
    'L’identifiant doit contenir uniquement des lettres minuscules, chiffres et tirets (2 caractères min.).',
  'groupsNotifs.groups.memberCount': '{count} membre(s)',
  'groupsNotifs.groups.status.ACTIVE': 'Membre actif',
  'groupsNotifs.groups.status.PENDING': 'Demande en attente',
  'groupsNotifs.groups.status.BANNED': 'Accès révoqué',
  'groupsNotifs.groups.status.LEFT': 'Ancien membre',
  'groupsNotifs.groups.role.OWNER': 'Propriétaire',
  'groupsNotifs.groups.role.MODERATOR': 'Modérateur',
  'groupsNotifs.groups.role.MEMBER': 'Membre',
  'groupsNotifs.groups.action.open': 'Ouvrir',
  'groupsNotifs.groups.action.join': 'Rejoindre',
  'groupsNotifs.groups.action.requestJoin': 'Demander à rejoindre',
  'groupsNotifs.groups.action.leave': 'Quitter le groupe',
  'groupsNotifs.groups.empty': 'Aucun groupe trouvé pour le moment.',
  'groupsNotifs.groups.createError':
    'Impossible de créer ce groupe pour le moment.',
  'groupsNotifs.groups.actionError':
    'Impossible d’effectuer cette action pour le moment.',

  // Group detail, posts, comments & moderation queue (§144–§145)
  'groupsNotifs.detail.back': 'Retour aux groupes',
  'groupsNotifs.detail.composerTitle': 'Publier dans le groupe',
  'groupsNotifs.detail.moderationNotice':
    'Ce groupe utilise une file de modération : votre publication sera visible après validation.',
  'groupsNotifs.detail.postTitleLabel': 'Titre (facultatif)',
  'groupsNotifs.detail.postTitlePlaceholder': 'Ex. Bilan de la semaine',
  'groupsNotifs.detail.postBodyLabel': 'Message',
  'groupsNotifs.detail.postBodyPlaceholder':
    'Partagez vos progrès, questions ou conseils…',
  'groupsNotifs.detail.postSubmit': 'Publier',
  'groupsNotifs.detail.postBodyRequired':
    'Saisissez un message avant de publier.',
  'groupsNotifs.detail.joinRequired':
    'Rejoignez ce groupe en tant que membre actif pour publier ou commenter.',
  'groupsNotifs.detail.pendingMembershipNotice':
    'Votre demande d’adhésion est en attente d’approbation par un modérateur.',
  'groupsNotifs.detail.bannedNotice':
    'Vous ne pouvez pas publier ni rejoindre ce groupe.',
  'groupsNotifs.detail.queueTitle': 'File de modération ({count})',
  'groupsNotifs.detail.queueEmpty': 'Aucune publication en attente de revue.',
  'groupsNotifs.detail.pendingMembersTitle':
    'Demandes d’adhésion en attente ({count})',
  'groupsNotifs.detail.action.approve': 'Approuver',
  'groupsNotifs.detail.action.reject': 'Rejeter',
  'groupsNotifs.detail.action.remove': 'Retirer',
  'groupsNotifs.detail.action.approveMember': 'Accepter le membre',
  'groupsNotifs.detail.action.banMember': 'Bannir',
  'groupsNotifs.detail.action.deleteGroup': 'Supprimer le groupe',
  'groupsNotifs.detail.deleteGroupConfirmPrompt':
    'Supprimer définitivement le groupe « {name} » ? Cette action est irréversible.',
  'groupsNotifs.detail.deleteGroupConfirm': 'Confirmer la suppression',
  'groupsNotifs.detail.banMemberConfirmPrompt':
    'Bannir {member} de ce groupe ? Ce membre ne pourra plus publier ni rejoindre.',
  'groupsNotifs.detail.banMemberConfirm': 'Confirmer le bannissement',
  'groupsNotifs.detail.cancelAction': 'Annuler',
  'groupsNotifs.detail.authorFallback': `Membre ${APP_NAME}`,
  'groupsNotifs.detail.actionError':
    'Impossible d’effectuer cette action pour le moment.',
  'groupsNotifs.detail.postError':
    'Impossible de publier ce message pour le moment.',
  'groupsNotifs.detail.commentError':
    'Impossible d’ajouter ce commentaire pour le moment.',
  'groupsNotifs.detail.postsTitle': 'Publications approuvées',
  'groupsNotifs.detail.postsEmpty':
    'Aucune publication approuvée pour le moment.',
  'groupsNotifs.detail.authorBy': 'Par {author}',
  'groupsNotifs.detail.commentsTitle': 'Commentaires ({count})',
  'groupsNotifs.detail.commentsEmpty': 'Aucun commentaire pour le moment.',
  'groupsNotifs.detail.commentPlaceholder': 'Ajouter un commentaire…',
  'groupsNotifs.detail.commentLabel': 'Commentaire pour {post}',
  'groupsNotifs.detail.commentSubmit': 'Commenter',
  'groupsNotifs.detail.commentRequired':
    'Saisissez un commentaire avant d’envoyer.',
  'groupsNotifs.detail.membersTitle': 'Membres ({count})',

  // Notification Center & 14 granular preferences (§150)
  'groupsNotifs.notifications.title': 'Centre de notifications',
  'groupsNotifs.notifications.unreadCount': '{count} non lue(s)',
  'groupsNotifs.notifications.allRead': 'Tout est lu',
  'groupsNotifs.notifications.markAllRead': 'Tout marquer comme lu',
  'groupsNotifs.notifications.markRead': 'Marquer comme lu',
  'groupsNotifs.notifications.tapToRead': 'Appuyez pour marquer comme lu',
  'groupsNotifs.notifications.actionError':
    'Impossible de mettre à jour vos notifications pour le moment.',
  'groupsNotifs.notifications.readBadge': 'Lu',
  'groupsNotifs.notifications.unreadBadge': 'Non lu',
  'groupsNotifs.notifications.filter.ALL': 'Toutes',
  'groupsNotifs.notifications.filter.UNREAD': 'Non lues',
  'groupsNotifs.notifications.empty': 'Aucune notification à afficher.',
  'groupsNotifs.notifications.emptyUnread': 'Aucune notification non lue.',
  'groupsNotifs.notifications.prefsTitle': 'Préférences de notifications',
  'groupsNotifs.notifications.prefsSubtitle':
    'Stockées localement sur votre appareil. Choisissez précisément ce que vous souhaitez recevoir.',
  'groupsNotifs.notifications.muteAll': 'Tout mettre en sourdine',
  'groupsNotifs.notifications.quietHoursTitle': 'Heures calmes (heure locale)',
  'groupsNotifs.notifications.quietStartLabel': 'Début (HH:MM)',
  'groupsNotifs.notifications.quietEndLabel': 'Fin (HH:MM)',
  'groupsNotifs.notifications.quietSave': 'Enregistrer les heures calmes',
  'groupsNotifs.notifications.quietClear': 'Effacer les heures calmes',
  'groupsNotifs.notifications.quietInvalid':
    'Utilisez le format HH:MM (ex. 22:00 et 07:00).',
  'groupsNotifs.notifications.stateOn': 'Activé',
  'groupsNotifs.notifications.stateOff': 'Désactivé',
  'groupsNotifs.notifications.type.FOLLOW_NEW': 'Nouvel abonné',
  'groupsNotifs.notifications.type.FOLLOW_REQUEST': 'Demande d’abonnement',
  'groupsNotifs.notifications.type.FOLLOW_ACCEPTED': 'Abonnement accepté',
  'groupsNotifs.notifications.type.POST_LIKE': 'Réaction sur une publication',
  'groupsNotifs.notifications.type.POST_COMMENT':
    'Commentaire sur une publication',
  'groupsNotifs.notifications.type.WORKOUT_PR_CHEER':
    'Encouragement sur un record',
  'groupsNotifs.notifications.type.GROUP_INVITE': 'Invitation à un groupe',
  'groupsNotifs.notifications.type.GROUP_POST_APPROVED':
    'Publication de groupe approuvée',
  'groupsNotifs.notifications.type.GROUP_POST_COMMENT':
    'Commentaire dans un groupe',
  'groupsNotifs.notifications.type.DIARY_SHARED': 'Journal partagé',
  'groupsNotifs.notifications.type.LEADERBOARD_RANK': 'Classement opt-in',
  'groupsNotifs.notifications.type.STREAK_MILESTONE': 'Palier de série',
  'groupsNotifs.notifications.type.MODERATION_UPDATE': 'Mise à jour modération',
  'groupsNotifs.notifications.type.SYSTEM_ANNOUNCEMENT': 'Annonce système',
} as const;

export type GroupsNotifsMessageKey = keyof typeof groupsNotifsFr;

export const groupsNotifsEn: Record<GroupsNotifsMessageKey, string> = {
  // Groups directory & creation (§144)
  'groupsNotifs.groups.title': 'Community Groups',
  'groupsNotifs.groups.subtitle':
    'Join topic groups or start your own moderated community.',
  'groupsNotifs.groups.searchLabel': 'Search groups',
  'groupsNotifs.groups.searchPlaceholder': 'Name, slug, or topic…',
  'groupsNotifs.groups.filter.ALL': 'All',
  'groupsNotifs.groups.filter.PUBLIC': 'Public',
  'groupsNotifs.groups.filter.PRIVATE': 'Private',
  'groupsNotifs.groups.createToggle': 'Create group',
  'groupsNotifs.groups.createCancel': 'Cancel creation',
  'groupsNotifs.groups.createTitle': 'New community group',
  'groupsNotifs.groups.nameLabel': 'Group name',
  'groupsNotifs.groups.namePlaceholder': 'e.g. Strength & Hypertrophy',
  'groupsNotifs.groups.slugLabel': 'URL slug (optional)',
  'groupsNotifs.groups.slugPlaceholder': 'e.g. strength-hypertrophy',
  'groupsNotifs.groups.descriptionLabel': 'Description (optional)',
  'groupsNotifs.groups.descriptionPlaceholder':
    'Group focus and community guidelines…',
  'groupsNotifs.groups.visibilityLabel': 'Group visibility',
  'groupsNotifs.groups.visibility.PUBLIC': 'Public',
  'groupsNotifs.groups.visibility.PRIVATE': 'Private',
  'groupsNotifs.groups.moderationToggle':
    'Require moderator approval before posts appear',
  'groupsNotifs.groups.moderationBadge': 'Moderated posts',
  'groupsNotifs.groups.createSubmit': 'Create group',
  'groupsNotifs.groups.invalidName': 'Enter a group name.',
  'groupsNotifs.groups.invalidSlug':
    'Slug must contain lowercase letters, numbers, and hyphens only (min 2 chars).',
  'groupsNotifs.groups.memberCount': '{count} member(s)',
  'groupsNotifs.groups.status.ACTIVE': 'Active member',
  'groupsNotifs.groups.status.PENDING': 'Request pending',
  'groupsNotifs.groups.status.BANNED': 'Access revoked',
  'groupsNotifs.groups.status.LEFT': 'Former member',
  'groupsNotifs.groups.role.OWNER': 'Owner',
  'groupsNotifs.groups.role.MODERATOR': 'Moderator',
  'groupsNotifs.groups.role.MEMBER': 'Member',
  'groupsNotifs.groups.action.open': 'Open',
  'groupsNotifs.groups.action.join': 'Join',
  'groupsNotifs.groups.action.requestJoin': 'Request to join',
  'groupsNotifs.groups.action.leave': 'Leave group',
  'groupsNotifs.groups.empty': 'No groups found yet.',
  'groupsNotifs.groups.createError': 'Unable to create this group right now.',
  'groupsNotifs.groups.actionError':
    'Unable to complete this action right now.',

  // Group detail, posts, comments & moderation queue (§144–§145)
  'groupsNotifs.detail.back': 'Back to groups',
  'groupsNotifs.detail.composerTitle': 'Post in group',
  'groupsNotifs.detail.moderationNotice':
    'This group uses a moderation queue: your post will appear once approved.',
  'groupsNotifs.detail.postTitleLabel': 'Title (optional)',
  'groupsNotifs.detail.postTitlePlaceholder': 'e.g. Weekly check-in',
  'groupsNotifs.detail.postBodyLabel': 'Message',
  'groupsNotifs.detail.postBodyPlaceholder':
    'Share progress, questions, or tips…',
  'groupsNotifs.detail.postSubmit': 'Post',
  'groupsNotifs.detail.postBodyRequired': 'Enter a message before posting.',
  'groupsNotifs.detail.joinRequired':
    'Join this group as an active member to post or comment.',
  'groupsNotifs.detail.pendingMembershipNotice':
    'Your membership request is awaiting moderator approval.',
  'groupsNotifs.detail.bannedNotice':
    'You cannot post in or rejoin this group.',
  'groupsNotifs.detail.queueTitle': 'Moderation queue ({count})',
  'groupsNotifs.detail.queueEmpty': 'No posts waiting for review.',
  'groupsNotifs.detail.pendingMembersTitle':
    'Pending member requests ({count})',
  'groupsNotifs.detail.action.approve': 'Approve',
  'groupsNotifs.detail.action.reject': 'Reject',
  'groupsNotifs.detail.action.remove': 'Remove',
  'groupsNotifs.detail.action.approveMember': 'Approve member',
  'groupsNotifs.detail.action.banMember': 'Ban',
  'groupsNotifs.detail.action.deleteGroup': 'Delete group',
  'groupsNotifs.detail.deleteGroupConfirmPrompt':
    'Permanently delete "{name}"? This action cannot be undone.',
  'groupsNotifs.detail.deleteGroupConfirm': 'Confirm delete',
  'groupsNotifs.detail.banMemberConfirmPrompt':
    'Ban {member} from this group? They will no longer be able to post or rejoin.',
  'groupsNotifs.detail.banMemberConfirm': 'Confirm ban',
  'groupsNotifs.detail.cancelAction': 'Cancel',
  'groupsNotifs.detail.authorFallback': `${APP_NAME} member`,
  'groupsNotifs.detail.actionError':
    'Unable to complete this action right now.',
  'groupsNotifs.detail.postError': 'Unable to publish this post right now.',
  'groupsNotifs.detail.commentError': 'Unable to add this comment right now.',
  'groupsNotifs.detail.postsTitle': 'Approved posts',
  'groupsNotifs.detail.postsEmpty': 'No approved posts yet.',
  'groupsNotifs.detail.authorBy': 'By {author}',
  'groupsNotifs.detail.commentsTitle': 'Comments ({count})',
  'groupsNotifs.detail.commentsEmpty': 'No comments yet.',
  'groupsNotifs.detail.commentPlaceholder': 'Add a comment…',
  'groupsNotifs.detail.commentLabel': 'Comment on {post}',
  'groupsNotifs.detail.commentSubmit': 'Comment',
  'groupsNotifs.detail.commentRequired': 'Enter a comment before submitting.',
  'groupsNotifs.detail.membersTitle': 'Members ({count})',

  // Notification Center & 14 granular preferences (§150)
  'groupsNotifs.notifications.title': 'Notification Center',
  'groupsNotifs.notifications.unreadCount': '{count} unread',
  'groupsNotifs.notifications.allRead': 'All caught up',
  'groupsNotifs.notifications.markAllRead': 'Mark all read',
  'groupsNotifs.notifications.markRead': 'Mark read',
  'groupsNotifs.notifications.tapToRead': 'Tap to mark as read',
  'groupsNotifs.notifications.actionError':
    'Unable to update your notifications right now.',
  'groupsNotifs.notifications.readBadge': 'Read',
  'groupsNotifs.notifications.unreadBadge': 'Unread',
  'groupsNotifs.notifications.filter.ALL': 'All',
  'groupsNotifs.notifications.filter.UNREAD': 'Unread',
  'groupsNotifs.notifications.empty': 'No notifications to show.',
  'groupsNotifs.notifications.emptyUnread': 'No unread notifications.',
  'groupsNotifs.notifications.prefsTitle': 'Notification preferences',
  'groupsNotifs.notifications.prefsSubtitle':
    'Stored locally on your device. Choose exactly which updates you want to receive.',
  'groupsNotifs.notifications.muteAll': 'Mute all notifications',
  'groupsNotifs.notifications.quietHoursTitle': 'Quiet hours (local time)',
  'groupsNotifs.notifications.quietStartLabel': 'Start (HH:MM)',
  'groupsNotifs.notifications.quietEndLabel': 'End (HH:MM)',
  'groupsNotifs.notifications.quietSave': 'Save quiet hours',
  'groupsNotifs.notifications.quietClear': 'Clear quiet hours',
  'groupsNotifs.notifications.quietInvalid':
    'Use HH:MM format (e.g. 22:00 and 07:00).',
  'groupsNotifs.notifications.stateOn': 'On',
  'groupsNotifs.notifications.stateOff': 'Off',
  'groupsNotifs.notifications.type.FOLLOW_NEW': 'New follower',
  'groupsNotifs.notifications.type.FOLLOW_REQUEST': 'Follow request',
  'groupsNotifs.notifications.type.FOLLOW_ACCEPTED': 'Follow accepted',
  'groupsNotifs.notifications.type.POST_LIKE': 'Post reaction',
  'groupsNotifs.notifications.type.POST_COMMENT': 'Post comment',
  'groupsNotifs.notifications.type.WORKOUT_PR_CHEER': 'Workout PR cheer',
  'groupsNotifs.notifications.type.GROUP_INVITE': 'Group invite',
  'groupsNotifs.notifications.type.GROUP_POST_APPROVED': 'Group post approved',
  'groupsNotifs.notifications.type.GROUP_POST_COMMENT': 'Group post comment',
  'groupsNotifs.notifications.type.DIARY_SHARED': 'Diary shared',
  'groupsNotifs.notifications.type.LEADERBOARD_RANK': 'Opt-in leaderboard rank',
  'groupsNotifs.notifications.type.STREAK_MILESTONE': 'Streak milestone',
  'groupsNotifs.notifications.type.MODERATION_UPDATE': 'Moderation update',
  'groupsNotifs.notifications.type.SYSTEM_ANNOUNCEMENT': 'System announcement',
};

export function tGroupsNotifs(
  locale: 'fr' | 'en',
  key: GroupsNotifsMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? groupsNotifsFr[key] : groupsNotifsEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
