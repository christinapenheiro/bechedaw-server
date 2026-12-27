import type {
  EscrowStatus,
  OrderStatus,
} from "../../shared/constants/index.js";

export type DeliveryParty = "buyer" | "seller";

export interface DeliveryState {
  status: OrderStatus;
  escrowStatus: EscrowStatus;
  sellerConfirmedDelivery: boolean;
  sellerDeliveredAt?: Date | null;
  buyerConfirmedDelivery: boolean;
  buyerDeliveredAt?: Date | null;
  escrowReleasedAt?: Date | null;
}

export interface DeliveryStateUpdate {
  status: OrderStatus;
  escrowStatus: EscrowStatus;
  sellerConfirmedDelivery: boolean;
  buyerConfirmedDelivery: boolean;
  sellerDeliveredAt?: Date | null;
  buyerDeliveredAt?: Date | null;
  escrowReleasedAt?: Date | null;
  updatedAt: Date;
}

export type DeliveryTransitionResult =
  | {
      ok: true;
      idempotent: boolean;
      completed: boolean;
      next: DeliveryStateUpdate;
    }
  | {
      ok: false;
      reason: "invalid_state" | "already_completed";
    };

const CONFIRMABLE_STATUSES: OrderStatus[] = [
  "confirmed",
  "shipped",
  "delivered",
];

/**
 * Pure dual-delivery state machine (FR-045 / BR-009):
 * - one confirmation => `delivered`, escrow stays `held`;
 * - both confirmations => `completed`, escrow becomes `released`;
 * - repeating the same party's confirmation is idempotent;
 * - terminal orders are never modified.
 */
export function computeDeliveryTransition(
  current: DeliveryState,
  party: DeliveryParty,
  now: Date
): DeliveryTransitionResult {
  if (current.status === "cancelled" || current.status === "refunded") {
    return { ok: false, reason: "invalid_state" };
  }

  const alreadyConfirmed =
    party === "seller"
      ? current.sellerConfirmedDelivery
      : current.buyerConfirmedDelivery;

  if (alreadyConfirmed) {
    if (current.status === "delivered" || current.status === "completed") {
      return {
        ok: true,
        idempotent: true,
        completed: current.status === "completed",
        next: {
          status: current.status,
          escrowStatus: current.escrowStatus,
          sellerConfirmedDelivery: current.sellerConfirmedDelivery,
          buyerConfirmedDelivery: current.buyerConfirmedDelivery,
          sellerDeliveredAt: current.sellerDeliveredAt ?? null,
          buyerDeliveredAt: current.buyerDeliveredAt ?? null,
          escrowReleasedAt: current.escrowReleasedAt ?? null,
          updatedAt: now,
        },
      };
    }
    return { ok: false, reason: "invalid_state" };
  }

  if (!CONFIRMABLE_STATUSES.includes(current.status)) {
    return {
      ok: false,
      reason: current.status === "completed" ? "already_completed" : "invalid_state",
    };
  }

  const sellerConfirmedDelivery =
    party === "seller" ? true : current.sellerConfirmedDelivery;
  const buyerConfirmedDelivery =
    party === "buyer" ? true : current.buyerConfirmedDelivery;

  const next: DeliveryStateUpdate = {
    status: current.status,
    escrowStatus: current.escrowStatus,
    sellerConfirmedDelivery,
    buyerConfirmedDelivery,
    sellerDeliveredAt: current.sellerDeliveredAt ?? null,
    buyerDeliveredAt: current.buyerDeliveredAt ?? null,
    escrowReleasedAt: current.escrowReleasedAt ?? null,
    updatedAt: now,
  };
  if (party === "seller") next.sellerDeliveredAt = now;
  if (party === "buyer") next.buyerDeliveredAt = now;

  if (sellerConfirmedDelivery && buyerConfirmedDelivery) {
    next.status = "completed";
    next.escrowStatus = "released";
    next.escrowReleasedAt = now;
    return { ok: true, idempotent: false, completed: true, next };
  }

  next.status = "delivered";
  next.escrowStatus = "held";
  next.escrowReleasedAt = null;
  return { ok: true, idempotent: false, completed: false, next };
}
