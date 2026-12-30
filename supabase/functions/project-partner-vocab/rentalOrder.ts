/**
 * A rental handoff links one Toolio order to one project run.
 * Returns why a registration must be refused, or null when it may proceed.
 */
export interface HandoffState {
  id: string;
  consumed_at: string | null;
}

export interface ExistingOrderState {
  handoff_id: string | null;
}

export function rentalOrderRejection(
  handoff: HandoffState,
  existingOrder: ExistingOrderState | null,
): string | null {
  if (existingOrder) {
    // Status changes are accepted only for the order this handoff already belongs to.
    return existingOrder.handoff_id === handoff.id
      ? null
      : "This order is linked to a different handoff";
  }
  // A new order cannot reuse a handoff that an earlier order already used.
  return handoff.consumed_at ? "Handoff token already used" : null;
}
