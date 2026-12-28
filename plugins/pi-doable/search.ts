export function matchesWebsite(query: string) {
  const term = query.trim().toLowerCase()
  return ({ name, id, brand }: { name: string; id: string; brand: string }) =>
    [name, id, brand].some(value => value.toLowerCase().includes(term))
}
