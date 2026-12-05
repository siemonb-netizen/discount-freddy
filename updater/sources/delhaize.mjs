// Delhaize: de site laadt promo's via een GraphQL-API met een "persisted query hash".
// Die hash moet eenmalig in de browser (netwerk-tab) opgezocht worden; tot dan uitgeschakeld.
export const name = "delhaize";
export const enabled = false;
export const disabledReason = "GraphQL-query nog op te zoeken in de browser";
export async function fetchPromos() { return []; }
