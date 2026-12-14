import { PUBLIC_KNOWLEDGE_BASE, type KnowledgeArticle } from "../knowledge";
import type { ChatPageContext } from "../page-context/resolver";

const SYNONYM_MAP: Array<[RegExp, string]> = [
  [/\bmoney to collect\b/i, "money to receive receivables"],
  [/\bcollect money\b/i, "money to receive receivables"],
  [/\bwhat should i do on (this|the current) page\b/i, "current page instructions actions"],
  [/\bwhat is this page\b/i, "current page purpose explanation"],
  [/\bexplain (this|the current) page\b/i, "current page purpose explanation"],
  [/\bwho (created|made|started|built|owns|founded)\b/i, "founder satyabrata das"],
  [/\bmeaning of\b/i, "smart income buffer product overview"],
  [/\bcontact (you|support|care|human|agent|founder)\b/i, "support customer care phone email"],
];

function tokenize(text: string): string[] {
  let normalized = text.toLowerCase();
  for (const [rx, replacement] of SYNONYM_MAP) {
    if (rx.test(normalized)) {
      normalized += ` ${replacement}`;
    }
  }
  return normalized
    .split(/[\s,.;:!?/\\()\[\]{}'"`]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

const CURRENT_PAGE_QUERY_RX =
  /\b(this page|current page|here|what is this|what does this do|what should i do|ei page|এই পেজ|এই পাতা|यह पेज|यहाँ क्या)\b/i;

export function retrieveRelevantKnowledge(params: {
  query: string;
  pageContext: ChatPageContext;
  limit?: number;
}): KnowledgeArticle[] {
  const limit = params.limit ?? 3;
  const tokens = tokenize(params.query);
  const asksAboutCurrentPage = CURRENT_PAGE_QUERY_RX.test(params.query);

  const publicArticles = PUBLIC_KNOWLEDGE_BASE.filter(
    (article) => article.classification === "PUBLIC_CUSTOMER_INFORMATION",
  );

  const scored = publicArticles.map((article) => {
    let score = 0;

    // Boost page-context matched articles strongly if user refers to current page or mildly as tie-breaker
    const matchesCurrentRoute =
      article.routeId === params.pageContext.routeId ||
      article.id === params.pageContext.helpArticleId;

    if (matchesCurrentRoute) {
      score += asksAboutCurrentPage ? 45 : 8;
    }

    const haystack = [
      article.pageName,
      article.purpose,
      article.whatItDoes,
      article.whyUseIt,
      article.enExplanation,
      article.bnExplanation,
      article.hiExplanation,
      ...article.keywords,
      ...article.availableActions,
      ...article.faqs.map((f) => `${f.question} ${f.answer}`),
    ]
      .join(" ")
      .toLowerCase();

    for (const kw of article.keywords) {
      if (params.query.toLowerCase().includes(kw.toLowerCase())) {
        score += 18;
      }
    }

    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 5;
      }
    }

    return { article, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((s) => s.score > 0).slice(0, limit).map((s) => s.article);

  if (top.length === 0) {
    const fallbackRouteArticle =
      publicArticles.find(
        (a) => a.routeId === params.pageContext.routeId || a.id === params.pageContext.helpArticleId,
      ) ?? publicArticles[0];
    return fallbackRouteArticle ? [fallbackRouteArticle] : [];
  }

  return top;
}
