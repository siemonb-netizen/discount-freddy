// Carrefour België blokkeert bots via Cloudflare Bot Management (ook vanaf GitHub-servers).
// Die blokkade omzeilen doen we niet, dus deze bron staat uit.
export const name = "carrefour";
export const enabled = false;
export const disabledReason = "carrefour.be blokkeert bots (Cloudflare); niet omzeilen";
export async function fetchPromos() { return []; }
