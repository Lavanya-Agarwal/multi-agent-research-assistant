import * as cheerio from "cheerio";

export type SearchResult = { title: string; url: string; snippet: string };

// Extract DDG's redirect target so researchers receive source URLs, not redirect links.
function sourceUrl(href: string): string {
  const absolute = href.startsWith("//") ? `https:${href}` : href;
  try {
    return new URL(absolute).searchParams.get("uddg") ?? absolute;
  } catch {
    return absolute;
  }
}

// Search the lightweight page because it needs neither JavaScript nor an API key.
export async function searchDuckDuckGo(query: string): Promise<SearchResult[]> {
  if (process.env.SIMULATE_SEARCH_FAILURE === "true") {
    throw new Error("Simulated DuckDuckGo search failure");
  }

  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`DuckDuckGo search failed with HTTP ${response.status}`);

  const $ = cheerio.load(await response.text());
  // Verified against DDG HTML on 2026-07-27; these classes can change without notice.
  const results = $(".result")
    .map((_, block) => {
      const link = $(block).find(".result__a").first();
      const title = link.text().trim();
      const href = link.attr("href");
      const snippet = $(block).find(".result__snippet").first().text().trim();
      return title && href ? { title, url: sourceUrl(href), snippet } : null;
    })
    .get()
    .filter((result): result is SearchResult => result !== null)
    .slice(0, 5);

  if (results.length === 0) {
    throw new Error("DuckDuckGo returned no parseable results — markup may have changed or the request was blocked");
  }
  return results;
}
