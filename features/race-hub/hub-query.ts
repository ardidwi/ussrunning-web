import type { Query } from "@/features/history/query";

export const one = (query: Query, key: string) => {
  const value = query[key];
  return typeof value === "string" ? value : undefined;
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

export function shift(month: string, by: number) {
  const date = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}

export function hubHref(params: Record<string, string | null | undefined> = {}) {
  const search = new URLSearchParams({ module: "races" });
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  return `/admin?${search}`;
}

export const activityDisciplineLabel = (value: string | null) => value === "road" ? "Road" : value === "trail" ? "Trail" : "All disciplines";

export function activityParams(query: Query) {
  return { month: one(query, "month"), discipline: one(query, "discipline"), state: one(query, "state"), page: one(query, "page") };
}

export function catalogParams(query: Query) {
  return {
    view: "race-catalog", q: one(query, "q"), discipline: one(query, "discipline"), publication: one(query, "publication"),
    from: one(query, "from"), to: one(query, "to"), sort: one(query, "sort"), page: one(query, "page"),
  };
}
