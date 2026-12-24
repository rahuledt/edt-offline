// Stores belong to a chain (Broadway, Croma…) or stand alone. `name` is always the full
// name shown everywhere: chain + location, e.g. "Croma Juhu" (or chain + city without one).
export const storeNameOf = ({ chain, area, city, name }) => {
  const c = String(chain || '').trim(); const a = String(area || '').trim(); const t = String(city || '').trim();
  if (!c) return String(name || '').trim();
  const rest = a || t;
  return !rest ? c : rest.toLowerCase().startsWith(c.toLowerCase()) ? rest : `${c} ${rest}`;
};
// The name with its city, unless the name already says it.
export const storeLine = (s) => (!s ? '' : !s.city || String(s.name).toLowerCase().includes(String(s.city).toLowerCase()) ? s.name : `${s.name}, ${s.city}`);
export const chainsOf = (stores) => [...new Set((stores || []).map((s) => s.chain).filter(Boolean))].sort((a, b) => a.localeCompare(b));
