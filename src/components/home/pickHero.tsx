import type { Article } from "@/lib/data";
import { str } from "./util";

export const isLivestream = (a: Article) => str(a.meta?.category).toLowerCase() === "livestream";
const isFeatured = (a: Article) => a.meta?.featured_home === true || a.meta?.featured_home === "true";

/** Hero selection: the newest videos, any category (livestreams included — Medi, 2026-12-09: "my 3 latest videos").
 *  A pinned video (`meta.featured_home = true`) still takes slot 1 if one is ever set. `articles` must be newest-first. */
export function pickHeroArticles(articles: Article[], n = 3): Article[] {
  const out: Article[] = [];
  for (const a of [...articles.filter(isFeatured), ...articles]) {
    if (out.some((p) => p.id === a.id)) continue;
    out.push(a);
    if (out.length === n) break;
  }
  return out;
}
