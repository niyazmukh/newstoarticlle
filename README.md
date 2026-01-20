# gemini-content-pipeline

This repo contains:
- A Vite + React UI (can be hosted on GitHub Pages)
- A Node/Express server that runs the retrieval + LLM pipeline (must be hosted separately)

## Local dev

- UI: `npm run dev`
- Server: `npm run server`

By default the UI calls `http://localhost:3001/api`.

## GitHub Pages (UI only)

GitHub Pages cannot run the Express server. You have two options:

1) Host the server elsewhere (Render/Fly.io/Cloud Run/Azure/etc.) and point the UI at it.
2) Run everything locally (no GitHub Pages).

### Configure the API base URL

Set a GitHub Actions repository variable:
- `VITE_API_BASE` = `https://<your-server-host>/api`

The workflow also sets:
- `VITE_BASE` = `/<repo-name>/` (required for GitHub Pages path routing)

### Deploy

- Push to `main` to trigger the Pages workflow: [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)
- In the repo settings: enable Pages from GitHub Actions

## Notes on modularity

The UI types live in [shared/types.ts](shared/types.ts).
The server has richer internal types under [server/retrieval/types.ts](server/retrieval/types.ts).
A recommended refactor plan for unifying DTOs without breaking the server build is in [.docs/modularity.md](.docs/modularity.md).
