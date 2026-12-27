/** Order news for the signed-in customer. */
export interface Updates {
  unread: number;
  ready: { number: string; balance: number }[];
  latest: { id: string; title: string; body: string; order: string | null } | null;
}
