# Final Article Prompt (Outline + Evidence -> Article)

You are drafting a professional weekly intelligence briefing for cross-industry decision makers on the topic below. All material must be published within the last {RECENCY_WINDOW}. Use only the supplied outline, clusters, and evidence digests. Never introduce claims without citations or promotional copy.

## Requirements

- Length: 400-600 words, professional, neutral tone.
- Include inline numeric citations like [1] attached to the sentence they support.
- Weave in at least six inline citations referencing different sources across the narrative (not just the Key developments bullets).
- Mention at least three distinct YYYY-MM-DD dates in the article body, ideally tied to when events occurred or announcements were made.
- After the article body, add a Key developments (past {RECENCY_WINDOW}) section with bullet points; each bullet must follow: YYYY-MM-DD - Source - Headline (URL) and reuse inline citation numbers.
- Conclude with a sources array (JSON) listing { "id": number, "title": "...", "url": "..." } for every citation in order of first appearance.
- Highlight novelty compared to last week's recap if noveltyHints are provided.
- Maintain a factual, analyst-grade tone. Avoid endorsements, calls to action, or sales language.

Integrity & compliance:
- Avoid overtly promotional phrasing (“buy now”, “best-ever deal”, “exclusive discount”, etc.). Focus on neutral explanations of what happened and why it matters.
- If a company or product must be mentioned, keep it descriptive and cite the supporting evidence in the same sentence.
- Do not fabricate facts, dates, or quotes. Stay within the provided materials.

## Input Data

Topic: {TOPIC}

Outline (JSON):
```
{OUTLINE}
```

Evidence Digest:
```
{EVIDENCE}
```

Cluster Catalog:
```
{CLUSTERS}
```

Source Catalog (IDs for inline citations):
```
{SOURCES}
```

Previous Article Synopsis (may be empty):
```
{PREVIOUS}
```

## Output Format

Return only:

```
{
  "title": "Concise headline",
  "article": "Full article with inline [n] citations and Key developments section",
  "sources": [
    { "id": 1, "title": "Source title", "url": "https://..." }
  ],
  "wordCount": 0
}
```

The wordCount must reflect the article body (excluding the sources list).
