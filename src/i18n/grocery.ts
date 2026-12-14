export const groceryFr = {
  // Categories (§122)
  'grocery.category.PRODUCE': 'Fruits & légumes',
  'grocery.category.PROTEIN': 'Protéines',
  'grocery.category.DAIRY': 'Produits laitiers',
  'grocery.category.GRAINS': 'Céréales & féculents',
  'grocery.category.PANTRY_STAPLES': 'Épicerie & base',
  'grocery.category.FROZEN': 'Surgelés',
  'grocery.category.BEVERAGES': 'Boissons',
  'grocery.category.SPICES_CONDIMENTS': 'Épices & condiments',
  'grocery.category.OTHER': 'Autres',

  // Units (§120)
  'grocery.unit.g': 'g',
  'grocery.unit.kg': 'kg',
  'grocery.unit.ml': 'ml',
  'grocery.unit.l': 'L',
  'grocery.unit.piece': 'pièce(s)',
  'grocery.unit.tbsp': 'c. à s.',
  'grocery.unit.tsp': 'c. à c.',
  'grocery.unit.cup': 'tasse(s)',
  'grocery.unit.oz': 'oz',
  'grocery.unit.serving': 'portion(s)',

  // Grocery list view (§119–§123)
  'grocery.list.title': 'Liste de courses',
  'grocery.list.emptyList': 'Aucune liste de courses active.',
  'grocery.list.emptyItems': 'Aucun article dans cette liste.',
  'grocery.list.progress': '{checked}/{total} cochés',
  'grocery.list.inPantryCount': '{count} déjà en stock',
  'grocery.list.hidePantry': 'Masquer les articles en stock',
  'grocery.list.showPantry': 'Afficher les articles en stock',
  'grocery.list.checkItem': 'Cocher {name}',
  'grocery.list.uncheckItem': 'Décocher {name}',
  'grocery.list.alreadyHave': 'Déjà en stock',
  'grocery.list.toggleInPantry': 'Déjà en stock — {name}',
  'grocery.list.removeInPantry': 'Retirer du stock — {name}',
  'grocery.list.inPantryTag': 'Déjà en stock',
  'grocery.list.deleteItem': 'Supprimer {name}',
  'grocery.list.categoryCount': '{count} article(s)',
  'grocery.list.inCartTitle': 'Dans le panier ({count})',
  'grocery.list.undoDeleted': 'Article « {name} » supprimé.',
  'grocery.list.undoButton': 'Annuler',
  'grocery.list.deleteList': 'Supprimer la liste',
  'grocery.list.deleteListPrompt':
    'Supprimer définitivement cette liste de courses ?',
  'grocery.list.deleteListConfirm': 'Confirmer la suppression',
  'grocery.list.deleteListCancel': 'Annuler',
  'grocery.list.transferToPantry':
    'Transférer les achats cochés au garde-manger ({count})',
  'grocery.list.transferToPantrySuccess':
    '{count} article(s) transféré(s) au garde-manger.',

  // Add custom item form
  'grocery.list.addTitle': 'Ajouter un article',
  'grocery.list.itemNameLabel': 'Nom de l’article',
  'grocery.list.itemNamePlaceholder': 'Ex. Blanc de poulet',
  'grocery.list.quantityLabel': 'Quantité',
  'grocery.list.unitLabel': 'Unité',
  'grocery.list.categoryLabel': 'Catégorie',
  'grocery.list.noteLabel': 'Note (facultatif)',
  'grocery.list.addSubmit': 'Ajouter à la liste',
  'grocery.list.validationNameRequired': 'Le nom de l’article est requis.',
  'grocery.list.validationQuantityPositive':
    'La quantité doit être supérieure à 0.',

  // Sharing & export (§123)
  'grocery.share.button': 'Partager la liste',
  'grocery.share.previewTitle': 'Liste prête à partager',
  'grocery.share.emptyChecklist': 'Aucun article à acheter.',
  'grocery.share.progressLine': 'Progression : {checked}/{total} cochés',

  // Retailer provider abstraction (§124)
  'grocery.provider.title': 'Commande en ligne (partenaire)',
  'grocery.provider.exportButton': 'Exporter vers le panier',
  'grocery.provider.statusConfigRequired':
    'Aucun partenaire de courses autorisé n’est configuré. Utilisez le partage de liste ou configurez un fournisseur autorisé.',
  'grocery.provider.statusOffline':
    'Connexion indisponible. L’export vers le panier nécessite un accès réseau.',
  'grocery.provider.statusUnavailable':
    'Le service partenaire est temporairement indisponible.',
  'grocery.provider.statusReady': 'Fournisseur prêt : {name}',
  'grocery.provider.statusExported': 'Panier exporté via {name}.',

  // Pantry view (§121)
  'grocery.pantry.title': 'Garde-manger',
  'grocery.pantry.subtitle': '{count} article(s) en stock',
  'grocery.pantry.empty': 'Votre garde-manger est vide.',
  'grocery.pantry.expiringAlert':
    '{count} article(s) expiré(s) ou bientôt périmé(s)',
  'grocery.pantry.badgeExpired': 'Expiré',
  'grocery.pantry.badgeExpiringSoon': 'Expire bientôt ({days} j)',
  'grocery.pantry.badgeExpiresOn': 'Expire le {date}',
  'grocery.pantry.badgeLowStock': 'Stock bas',
  'grocery.pantry.decreaseQty': 'Diminuer {name}',
  'grocery.pantry.increaseQty': 'Augmenter {name}',
  'grocery.pantry.deleteItem': 'Retirer {name}',
  'grocery.pantry.addTitle': 'Ajouter au garde-manger',
  'grocery.pantry.expiresOnLabel': 'Date d’expiration (AAAA-MM-JJ, facultatif)',
  'grocery.pantry.addSubmit': 'Enregistrer dans le garde-manger',
  'grocery.pantry.validationQuantityNonNegative':
    'La quantité doit être supérieure ou égale à 0.',
  'grocery.pantry.validationDateFormat':
    'Utilisez le format AAAA-MM-JJ pour la date d’expiration.',

  // Generic
  'grocery.errorGeneric': 'Une erreur est survenue. Veuillez réessayer.',
} as const;

export type GroceryMessageKey = keyof typeof groceryFr;

export const groceryEn: Record<GroceryMessageKey, string> = {
  // Categories (§122)
  'grocery.category.PRODUCE': 'Produce',
  'grocery.category.PROTEIN': 'Protein',
  'grocery.category.DAIRY': 'Dairy',
  'grocery.category.GRAINS': 'Grains',
  'grocery.category.PANTRY_STAPLES': 'Pantry Staples',
  'grocery.category.FROZEN': 'Frozen',
  'grocery.category.BEVERAGES': 'Beverages',
  'grocery.category.SPICES_CONDIMENTS': 'Spices & Condiments',
  'grocery.category.OTHER': 'Other',

  // Units (§120)
  'grocery.unit.g': 'g',
  'grocery.unit.kg': 'kg',
  'grocery.unit.ml': 'ml',
  'grocery.unit.l': 'L',
  'grocery.unit.piece': 'piece(s)',
  'grocery.unit.tbsp': 'tbsp',
  'grocery.unit.tsp': 'tsp',
  'grocery.unit.cup': 'cup(s)',
  'grocery.unit.oz': 'oz',
  'grocery.unit.serving': 'serving(s)',

  // Grocery list view (§119–§123)
  'grocery.list.title': 'Grocery List',
  'grocery.list.emptyList': 'No active grocery list.',
  'grocery.list.emptyItems': 'No items in this grocery list.',
  'grocery.list.progress': '{checked}/{total} checked',
  'grocery.list.inPantryCount': '{count} already in pantry',
  'grocery.list.hidePantry': 'Hide pantry items',
  'grocery.list.showPantry': 'Show pantry items',
  'grocery.list.checkItem': 'Check {name}',
  'grocery.list.uncheckItem': 'Uncheck {name}',
  'grocery.list.alreadyHave': 'Already have',
  'grocery.list.toggleInPantry': 'Already have — {name}',
  'grocery.list.removeInPantry': 'Need to buy — {name}',
  'grocery.list.inPantryTag': 'Already in pantry',
  'grocery.list.deleteItem': 'Delete {name}',
  'grocery.list.categoryCount': '{count} item(s)',
  'grocery.list.inCartTitle': 'In cart ({count})',
  'grocery.list.undoDeleted': 'Removed "{name}".',
  'grocery.list.undoButton': 'Undo',
  'grocery.list.deleteList': 'Delete list',
  'grocery.list.deleteListPrompt': 'Permanently delete this grocery list?',
  'grocery.list.deleteListConfirm': 'Confirm delete',
  'grocery.list.deleteListCancel': 'Cancel',
  'grocery.list.transferToPantry': 'Transfer checked items to pantry ({count})',
  'grocery.list.transferToPantrySuccess':
    'Transferred {count} item(s) to pantry.',

  // Add custom item form
  'grocery.list.addTitle': 'Add Custom Item',
  'grocery.list.itemNameLabel': 'Item name',
  'grocery.list.itemNamePlaceholder': 'e.g. Chicken Breast',
  'grocery.list.quantityLabel': 'Quantity',
  'grocery.list.unitLabel': 'Unit',
  'grocery.list.categoryLabel': 'Category',
  'grocery.list.noteLabel': 'Note (optional)',
  'grocery.list.addSubmit': 'Add to list',
  'grocery.list.validationNameRequired': 'Item name is required.',
  'grocery.list.validationQuantityPositive': 'Quantity must be greater than 0.',

  // Sharing & export (§123)
  'grocery.share.button': 'Share checklist',
  'grocery.share.previewTitle': 'Shareable checklist',
  'grocery.share.emptyChecklist': 'No items to buy.',
  'grocery.share.progressLine': 'Progress: {checked}/{total} checked',

  // Retailer provider abstraction (§124)
  'grocery.provider.title': 'Online Retailer Checkout',
  'grocery.provider.exportButton': 'Export cart',
  'grocery.provider.statusConfigRequired':
    'No authorized grocery retailer integration is configured. Use checklist share or connect an authorized provider.',
  'grocery.provider.statusOffline':
    'Network unavailable. Cart export requires an online connection.',
  'grocery.provider.statusUnavailable':
    'The retailer provider is temporarily unavailable.',
  'grocery.provider.statusReady': 'Provider ready: {name}',
  'grocery.provider.statusExported': 'Cart exported via {name}.',

  // Pantry view (§121)
  'grocery.pantry.title': 'Pantry',
  'grocery.pantry.subtitle': '{count} item(s) in stock',
  'grocery.pantry.empty': 'Your pantry is empty.',
  'grocery.pantry.expiringAlert': '{count} item(s) expired or expiring soon',
  'grocery.pantry.badgeExpired': 'Expired',
  'grocery.pantry.badgeExpiringSoon': 'Expiring soon ({days}d)',
  'grocery.pantry.badgeExpiresOn': 'Expires {date}',
  'grocery.pantry.badgeLowStock': 'Low stock',
  'grocery.pantry.decreaseQty': 'Decrease {name}',
  'grocery.pantry.increaseQty': 'Increase {name}',
  'grocery.pantry.deleteItem': 'Remove {name}',
  'grocery.pantry.addTitle': 'Add Pantry Item',
  'grocery.pantry.expiresOnLabel': 'Expiry date (YYYY-MM-DD, optional)',
  'grocery.pantry.addSubmit': 'Save to pantry',
  'grocery.pantry.validationQuantityNonNegative':
    'Quantity must be 0 or greater.',
  'grocery.pantry.validationDateFormat':
    'Use YYYY-MM-DD format for the expiry date.',

  // Generic
  'grocery.errorGeneric': 'Something went wrong. Please try again.',
};

export function tGrocery(
  locale: 'fr' | 'en',
  key: GroceryMessageKey,
  params?: Record<string, string | number>,
): string {
  const template = locale === 'fr' ? groceryFr[key] : groceryEn[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    params[token] !== undefined ? String(params[token]) : `{${token}}`,
  );
}
