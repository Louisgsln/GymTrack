import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroceryListView } from '../src/features/planning/GroceryListView';
import { PantryView } from '../src/features/planning/PantryView';
import { groceryEn, groceryFr, tGrocery } from '../src/i18n/grocery';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  UnconfiguredGroceryProvider,
  type GroceryProvider,
} from '../src/providers/groceryProvider';
import type {
  GroceryItem,
  GroceryList,
  PantryItem,
} from '../src/types/planningPhotos';

vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const LIST_ID = '00000000-0000-4000-8000-000000000101';
const NOW = '2026-09-05T12:00:00.000Z';

const SAMPLE_LIST: GroceryList = {
  id: LIST_ID,
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: NOW,
  updatedAt: NOW,
  name: 'Weekly Groceries',
  mealPlanId: null,
  startDate: '2026-09-05',
  endDate: '2026-09-11',
  status: 'ACTIVE',
  deletedAt: null,
};

const SAMPLE_ITEMS: GroceryItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    groceryListId: LIST_ID,
    name: 'Chicken Breast',
    normalizedName: 'chicken breast',
    quantity: 1.5,
    unit: 'kg',
    category: 'PROTEIN',
    checked: false,
    alreadyInPantry: false,
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    groceryListId: LIST_ID,
    name: 'Basmati Rice',
    normalizedName: 'basmati rice',
    quantity: 500,
    unit: 'g',
    category: 'GRAINS',
    checked: false,
    alreadyInPantry: true,
    deletedAt: null,
  },
];

const SAMPLE_PANTRY: PantryItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000301',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    name: 'Greek Yogurt',
    normalizedName: 'greek yogurt',
    quantity: 500,
    unit: 'g',
    category: 'DAIRY',
    expiresOn: '2026-09-07',
    lowStockThreshold: 500,
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000302',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    name: 'Spinach',
    normalizedName: 'spinach',
    quantity: 0,
    unit: 'g',
    category: 'PRODUCE',
    expiresOn: '2026-09-04',
    deletedAt: null,
  },
];

describe('grocery i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, grocery.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(groceryFr).sort() as (keyof typeof groceryFr)[];
    const enKeys = Object.keys(groceryEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(35);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('grocery.')).toBe(true);
      expect(groceryFr[key].trim().length).toBeGreaterThan(0);
      expect(groceryEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(groceryFr[key]);
      expect(baseEnMap[key]).toBe(groceryEn[key]);
    }

    expect(
      tGrocery('en', 'grocery.list.progress', { checked: 2, total: 5 }),
    ).toBe('2/5 checked');
    expect(
      tGrocery('fr', 'grocery.list.progress', { checked: 2, total: 5 }),
    ).toBe('2/5 cochés');
  });
});

describe('GroceryListView UI', () => {
  it('renders categorized items, toggles check-off & Already have, hides pantry items, shares checklist, and shows honest provider status', async () => {
    const onToggleChecked = vi.fn();
    const onToggleInPantry = vi.fn();
    const onShareChecklist = vi.fn();
    const onExportToProvider = vi.fn();

    await mount(
      <GroceryListView
        list={SAMPLE_LIST}
        items={SAMPLE_ITEMS}
        locale="en"
        provider={new UnconfiguredGroceryProvider()}
        onToggleChecked={onToggleChecked}
        onToggleInPantry={onToggleInPantry}
        onShareChecklist={onShareChecklist}
        onExportToProvider={onExportToProvider}
      />,
    );

    const text = allText();
    expect(text).toContain('Weekly Groceries');
    expect(text).toContain('0/2 checked');
    expect(text).toContain('Protein');
    expect(text).toContain('Grains');
    expect(text).toContain('Chicken Breast — 1.5 kg');
    // No raw ASCII checkboxes
    expect(text).not.toContain('[ ] ');
    expect(text).not.toContain('[x] ');
    // Retailer provider card placed BELOW categorized items
    expect(text.indexOf('Chicken Breast — 1.5 kg')).toBeLessThan(
      text.indexOf('Online Retailer Checkout'),
    );
    expect(text).toContain('Already in pantry');
    expect(text).toContain(
      'No authorized grocery retailer integration is configured',
    );

    await tap('Check Chicken Breast');
    expect(onToggleChecked).toHaveBeenCalledWith(SAMPLE_ITEMS[0]!.id, true);

    await tap('Already have — Chicken Breast');
    expect(onToggleInPantry).toHaveBeenCalledWith(SAMPLE_ITEMS[0]!.id, true);

    // Hide pantry items hides Basmati Rice
    await tap('Hide pantry items');
    expect(allText()).not.toContain('Basmati Rice — 500 g');
    await tap('Show pantry items');
    expect(allText()).toContain('Basmati Rice — 500 g');

    // Share checklist renders preview and forwards both text & portable JSON
    await tap('Share checklist');
    expect(onShareChecklist).toHaveBeenCalledTimes(1);
    const [sharedText, sharedJson] = onShareChecklist.mock.calls[0] as [
      string,
      string,
    ];
    expect(sharedText).toContain('- [ ] Chicken Breast — 1.5 kg');
    expect(JSON.parse(sharedJson)).toMatchObject({
      schemaVersion: 1,
      kind: 'gymtrack.grocery_list',
    });
    expect(allText()).toContain('Shareable checklist');

    // Honest unconfigured provider returns CONFIG_REQUIRED
    await tap('Export cart');
    expect(onExportToProvider).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'CONFIG_REQUIRED' }),
    );
  });

  it('validates and submits custom grocery items and supports configured provider export', async () => {
    const onAddItem = vi.fn();
    const onExportToProvider = vi.fn();
    const configuredProvider: GroceryProvider = {
      id: 'partner',
      name: 'Partner Market',
      isConfigured: () => true,
      exportCart: async () => ({
        status: 'OK',
        checkoutUrl: 'https://partner.example/checkout',
        message: 'Cart ready',
      }),
    };

    await mount(
      <GroceryListView
        list={SAMPLE_LIST}
        items={[]}
        locale="en"
        showEmptyCategories
        provider={configuredProvider}
        onAddItem={onAddItem}
        onExportToProvider={onExportToProvider}
      />,
    );

    // All 9 categories visible when showEmptyCategories is true
    const text = allText();
    expect(text).toContain('Produce');
    expect(text).toContain('Spices & Condiments');
    expect(text).toContain('Provider ready: Partner Market');

    await tap('Add to list');
    expect(onAddItem).not.toHaveBeenCalled();
    expect(allText()).toContain('Item name is required.');

    await typeText('Item name', 'Almond Butter');
    await typeText('Quantity', '0');
    await tap('Add to list');
    expect(onAddItem).not.toHaveBeenCalled();
    expect(allText()).toContain('Quantity must be greater than 0.');

    await typeText('Quantity', '250');
    await tap('Pantry Staples');
    await tap('Add to list');
    expect(onAddItem).toHaveBeenCalledWith({
      name: 'Almond Butter',
      quantity: 250,
      unit: 'g',
      category: 'PANTRY_STAPLES',
    });

    await tap('Export cart');
    expect(onExportToProvider).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OK' }),
    );
    expect(allText()).toContain('Cart exported via Partner Market.');
  });

  it('supports 1-hand supermarket UX: moves checked items to In cart, 44x44 delete button with Undo banner, delete list confirmation, and transfer to pantry (P2-12)', async () => {
    const onDeleteItem = vi.fn().mockResolvedValue(undefined);
    const onUndoDeleteItem = vi.fn().mockResolvedValue(undefined);
    const onDeleteList = vi.fn().mockResolvedValue(undefined);
    const onTransferCheckedToPantry = vi.fn().mockResolvedValue(undefined);

    const mixedItems: GroceryItem[] = [
      {
        ...SAMPLE_ITEMS[0]!,
        checked: false,
      },
      {
        ...SAMPLE_ITEMS[1]!,
        checked: true,
        alreadyInPantry: false,
      },
    ];

    await mount(
      <GroceryListView
        list={SAMPLE_LIST}
        items={mixedItems}
        locale="fr"
        onDeleteItem={onDeleteItem}
        onUndoDeleteItem={onUndoDeleteItem}
        onDeleteList={onDeleteList}
        onTransferCheckedToPantry={onTransferCheckedToPantry}
      />,
    );

    const text = allText();
    expect(text).toContain('Dans le panier (1)');
    // Unchecked Chicken Breast appears above Dans le panier section containing checked Basmati Rice
    expect(text.indexOf('Chicken Breast — 1.5 kg')).toBeLessThan(
      text.indexOf('Dans le panier (1)'),
    );
    expect(text.indexOf('Dans le panier (1)')).toBeLessThan(
      text.indexOf('Basmati Rice — 500 g'),
    );

    // Delete item button must satisfy 44x44 touch target
    const deleteBtn = nodes('Pressable').find(
      (n) => n.props.testID === `grocery-delete-item-${mixedItems[0]!.id}`,
    );
    expect(deleteBtn).toBeDefined();
    expect(deleteBtn!.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ minWidth: 44, minHeight: 44 }),
      ]),
    );

    // Tap delete -> shows Undo banner -> tap Annuler calls onUndoDeleteItem
    await tap('Supprimer Chicken Breast');
    expect(onDeleteItem).toHaveBeenCalledWith(mixedItems[0]!.id);
    expect(allText()).toContain('Article « Chicken Breast » supprimé.');
    await tap('Annuler');
    expect(onUndoDeleteItem).toHaveBeenCalledWith(mixedItems[0]);

    // Transfer checked items to pantry
    await tap('Transférer les achats cochés au garde-manger (1)');
    expect(onTransferCheckedToPantry).toHaveBeenCalledWith(SAMPLE_LIST.id);

    // Two-step confirmation for deleting the list
    await tap('Supprimer la liste');
    expect(onDeleteList).not.toHaveBeenCalled();
    expect(allText()).toContain(
      'Supprimer définitivement cette liste de courses ?',
    );
    await tap('Confirmer la suppression');
    expect(onDeleteList).toHaveBeenCalledWith(SAMPLE_LIST.id);
  });
});

describe('PantryView UI', () => {
  it('displays expiry & low-stock badges, adjusts quantities with +/- buttons, deletes items, and validates new pantry entries', async () => {
    const onAdjustQuantity = vi.fn();
    const onDeleteItem = vi.fn();
    const onUpsertItem = vi.fn();

    await mount(
      <PantryView
        items={SAMPLE_PANTRY}
        locale="en"
        referenceDate="2026-09-05"
        expiringWithinDays={7}
        onAdjustQuantity={onAdjustQuantity}
        onDeleteItem={onDeleteItem}
        onUpsertItem={onUpsertItem}
      />,
    );

    const text = allText();
    expect(text).toContain('Pantry');
    expect(text).toContain('2 item(s) in stock');
    expect(text).toContain('2 item(s) expired or expiring soon');
    expect(text).toContain('Expiring soon (2d)');
    expect(text).toContain('Expired');
    expect(text).toContain('Low stock');

    // Spinach at quantity 0 has Decrease disabled
    expect(findButton('Decrease Spinach')?.props.disabled).toBe(true);

    await tap('Decrease Greek Yogurt');
    expect(onAdjustQuantity).toHaveBeenCalledWith(SAMPLE_PANTRY[0]!.id, -100);

    await tap('Increase Greek Yogurt');
    expect(onAdjustQuantity).toHaveBeenCalledWith(SAMPLE_PANTRY[0]!.id, 100);

    await tap('Remove Spinach');
    expect(onDeleteItem).toHaveBeenCalledWith(SAMPLE_PANTRY[1]!.id);

    // Form validation on invalid date format
    await typeText('Item name', 'Eggs');
    await typeText('Quantity', '12');
    await typeText('Expiry date (YYYY-MM-DD, optional)', '09/20/2026');
    await tap('Save to pantry');
    expect(onUpsertItem).not.toHaveBeenCalled();
    expect(allText()).toContain('Use YYYY-MM-DD format for the expiry date.');

    await typeText('Expiry date (YYYY-MM-DD, optional)', '2026-09-20');
    await tap('piece(s)');
    await tap('Protein');
    await tap('Save to pantry');
    expect(onUpsertItem).toHaveBeenCalledWith({
      name: 'Eggs',
      quantity: 12,
      unit: 'piece',
      category: 'PROTEIN',
      expiresOn: '2026-09-20',
    });
  });
});
