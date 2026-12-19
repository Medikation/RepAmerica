import type { MetadataRoute } from "next";
import { getArticles, getCollections, getProducts, type Blog } from "@/lib/data";
import { supabase } from "@/lib/supabase";

// 2026-12-18: `revalidate = 300` never took effect here. The sitemap was frozen at each deploy (new videos and
// edited posts were missing until the next push). Render it per request so new rows and updated_at show up at once.
export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://repamerica.com";
const BLOGS: Blog[] = ["watch", "great-books", "essentials"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [pages, products, collections, ...blogs] = await Promise.all([
    supabase.from("pages").select("handle").eq("is_published", true).then((r) => (r.data ?? []) as { handle: string }[]),
    getProducts(),
    getCollections(),
    ...BLOGS.map((b) => getArticles(b)),
  ]);

  const url = (path: string, extra: Partial<MetadataRoute.Sitemap[number]> = {}): MetadataRoute.Sitemap[number] => ({ url: `${SITE}${path}`, ...extra });

  return [
    url("/", { changeFrequency: "daily", priority: 1 }),
    url("/schedule", { changeFrequency: "daily", priority: 0.9, lastModified: new Date() }),
    url("/trump-schedule", { changeFrequency: "daily", priority: 0.9, lastModified: new Date() }),
    url("/search", { changeFrequency: "monthly", priority: 0.3 }),
    ...pages.map((p) => url(`/${p.handle === "great-books-project" ? "great-books" : p.handle}`, { changeFrequency: "monthly", priority: 0.7 })),
    url("/essentials", { changeFrequency: "daily", priority: 0.8 }),
    ...blogs.flatMap((articles, i) =>
      articles.map((a) => url(`/${BLOGS[i]}/${encodeURIComponent(a.handle)}`, { lastModified: a.updated_at ?? a.published_at, changeFrequency: "weekly", priority: 0.6 })),
    ),
    ...collections.filter((c) => c.handle !== "frontpage").map((c) => url(`/collections/${c.handle}`, { changeFrequency: "weekly", priority: 0.5 })),
    ...products.map((p) => url(`/products/${p.handle}`, { changeFrequency: "weekly", priority: 0.6 })),
  ];
}
