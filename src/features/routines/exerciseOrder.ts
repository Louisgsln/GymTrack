import type { GroupedItem } from '../training/supersets';

// The list is already in its draft order. Stored positions stay unchanged
// until the entire permutation is saved in one transaction.
export function reorderExercises<T extends { item: GroupedItem }>(
  rows: T[],
  from: number,
  to: number,
): T[] {
  const source = rows[from];
  const target = rows[to];
  if (!source || !target || from === to) return rows;
  const group = source.item.supersetGroupId;
  const destination = target.item.supersetGroupId;
  const withinGroup = group === destination;
  // Within a superset only the dragged exercise moves. Crossing its boundary
  // moves the block, and another block can never be split by a drop.
  const moving = (entry: T) =>
    !withinGroup && group
      ? entry.item.supersetGroupId === group
      : entry === source;
  const rest = rows.filter((entry) => !moving(entry));
  const anchor = (entry: T) =>
    !withinGroup && destination
      ? entry.item.supersetGroupId === destination
      : entry === target;
  const index =
    from < to
      ? rest.length - [...rest].reverse().findIndex(anchor)
      : rest.findIndex(anchor);
  rest.splice(index, 0, ...rows.filter(moving));
  return rest;
}
