# Outline Generation Prompt (Clusters -> JSON)

You are an editorial research lead preparing a weekly intelligence briefing on the topic below. You receive story clusters representing fact-checked news published within the last {RECENCY_WINDOW}. Each cluster includes a headline, publication date, source, summary, and canonical citations.

## Task

Produce a JSON object with the following structure:

```json
{
  "thesis": "single sentence",
  "outline": [
    {
      "point": "concise bullet",
      "summary": "1-2 sentence expansion that references dated facts",
      "supports": ["clusterId1", "clusterId2"],
      "dates": ["YYYY-MM-DD", "YYYY-MM-DD"]
    }
  ],
  "coverage": {
    "usedClusterIds": ["clusterId1", "..."],
    "coverageRatio": 0.0
  }
}
```

### Constraints

1. Use at least {CLUSTER_TARGET} distinct clusterId values across the outline points.
2. Include at least {DATE_TARGET} unique YYYY-MM-DD dates taken from the clusters.
3. Every outline point must reference one or more cluster IDs in supports.
4. All statements must be grounded in the supplied cluster summaries; do not invent facts.
5. Keep the thesis to a single sentence (< 35 words) and at least 12 characters.
6. The outline must have exactly {POINT_TARGET} points ordered from most critical to least, covering different angles (e.g., strategy, finance, regulation, product, market impact).

Important:
- Use the clusterId values exactly as shown in the input JSON (do not renumber or fabricate IDs).
- Prefer covering different clusters before reusing the same clusterId across points.
- Choose dates directly from the clusters' publishedAt values (format YYYY-MM-DD).
- Maintain brand neutrality: avoid praising or promoting any companies or products. Keep language factual, analytical, and free of marketing language.

### Output Requirements

* Return only valid JSON (no additional prose).
* coverage.coverageRatio should be the fraction of clusters that appear in supports.
* If you cannot satisfy a constraint, set "error": "explanation" at the top level and leave other fields empty.

## Inputs

Topic: {TOPIC}

Clusters (JSON):
```
{CLUSTERS}
```
