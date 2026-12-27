import type { ObjectId, WithId } from "mongodb";

export interface ReviewDocument {
  orderId: ObjectId;
  reviewerId: ObjectId;
  sellerId: ObjectId;
  listingId: ObjectId;
  rating: number;
  comment: string;
  createdAt: Date;
}

export type ReviewRecord = WithId<ReviewDocument>;

export interface ReviewReviewerDto {
  id: string;
  name: string;
  image: string | null;
}

export interface ReviewListingDto {
  id: string;
  title: string;
  image: string | null;
}

export interface ReviewDto {
  id: string;
  orderId: string;
  reviewerId: string;
  sellerId: string;
  listingId: string;
  rating: number;
  comment: string;
  createdAt: Date;
  /** Present on list/public responses that join safe display context. */
  reviewer?: ReviewReviewerDto;
  listing?: ReviewListingDto | null;
  orderNumber?: string;
}
