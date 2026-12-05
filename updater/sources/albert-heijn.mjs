// Albert Heijn België: de bonuspromo's worden pas in de browser geladen (geen gegevens in de HTML).
// Nog geen toegelaten, stabiele bron gevonden; tot dan uitgeschakeld.
export const name = "albert-heijn";
export const enabled = false;
export const disabledReason = "bonusdata enkel via browser-API; nog geen toegelaten bron";
export async function fetchPromos() { return []; }
