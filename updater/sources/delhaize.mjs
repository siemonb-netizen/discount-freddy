// Delhaize: de promopagina laadt producten pas in de browser via een beveiligde GraphQL-API
// (met CSRF-bescherming). Die omzeilen we niet, dus deze bron staat uit.
export const name = "delhaize";
export const enabled = false;
export const disabledReason = "promo's enkel via beveiligde API; niet omzeilen";
export async function fetchPromos() { return []; }
