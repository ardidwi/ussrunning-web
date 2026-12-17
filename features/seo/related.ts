/** Only accepts already public DTOs; bounded, deduplicated, no current item. */
export function relatedPublicItems<T extends { slug: string }>(items: readonly T[], current: string): T[] {
  const seen = new Set([current]);
  return items.filter(item => {
    if (!item.slug || seen.has(item.slug)) return false;
    seen.add(item.slug);
    return true;
  }).slice(0, 3);
}
