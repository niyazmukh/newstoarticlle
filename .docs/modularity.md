# Modularity notes

This repo intentionally has **two layers of types**:

1) **Public API / UI contract**: [shared/types.ts](../shared/types.ts)
   - Used by the Vite/React UI
   - Intended to describe *what we serialize over HTTP/SSE* (DTOs)

2) **Server internal types**: [server/retrieval/types.ts](../server/retrieval/types.ts)
   - Used inside the retrieval/extraction pipeline
   - Can be richer than the DTOs (extra provenance fields, extracted body, etc.)

## Current approach

- Treat [shared/types.ts](../shared/types.ts) as the canonical source for:
  - `StageEvent` + stage enums (SSE event payloads)
  - `OutlinePayload`, `EvidenceItem`, and `RunAgentSuccessPayload` (pipeline DTOs)
  - `RetrievalMetrics` and provider metrics (metrics DTOs)

- Server code is free to have internal types for:
  - Connector outputs (`ConnectorArticle`, `ConnectorResult`)
  - Full internal `NormalizedArticle` objects used during extraction

## Recommended next steps (optional)

If you want to go further:

1) Add a small mapping layer from internal → DTO
   - e.g. `toSharedNormalizedArticle(internal)`
   - Ensures we never accidentally leak fields like `body` to the UI.

2) Split shared into `shared/dto.ts` and `shared/domain.ts` (only if it starts to grow)

3) Add a `typecheck` script
   - `cmd /c npx.cmd tsc -p tsconfig.server.json --noEmit`

## Guiding principle

- **shared/** should be importable by both UI and server.
- UI must never import from **server/**.
- Server may import from **shared/** whenever the types are DTOs.
