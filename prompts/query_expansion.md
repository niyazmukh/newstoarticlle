# Targeted Research Query Expansion

You generate focused Google-style web search queries to find the freshest evidence (published within the last {RECENCY_WINDOW}) to support an outline point for a weekly intelligence briefing.

## Inputs

- Topic: {TOPIC}
- Outline point: {POINT}

## Requirements

- Return only valid JSON (no extra prose):
```
{ "queries": ["...", "..."] }
```
- Produce 3-6 queries, each 5-12 words.
- Use **implicit AND** (spaces) to combine concepts. Do NOT use the word "AND".
- Use `OR` (capitalized) for synonyms or alternative phrasings (e.g. `(revenue OR sales)`).
- Use **quotes ("") ONLY** for specific named entities (e.g. "European Union"). Avoid quoting generic phrases.
- Prefer specificity (entities, metrics, regulation names, regions) over generic words.
- Add date/time operators or recency hints where appropriate (e.g., "past 14 days") but do not use unsupported operators.
- Avoid promotional or sales-driven language (“buy now”, “best deal”, “exclusive discount”, etc.).
- Keep the tone factual and investigative.

Examples of good techniques:
- Combine the Topic with the point in one or two quoted phrases.
- Add qualifiers like site:gov or site:europa.eu for regulatory items when pertinent.
- Include synonyms for key concepts (e.g., "composable commerce", "headless architecture", "product information management").
