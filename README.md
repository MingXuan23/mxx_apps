# Mxx Apps

Mobile-first, offline-first **PWA** hub hosting self-contained, lazy-loaded mini-apps with local device storage and optional serverless WebRTC P2P support.

## Structure
```text
├── README.md
├── knowledgebase/   # Concise platform & mini-app specs (git-ignored)
└── source/
    ├── main/        # Shell, routing, PWA lifecycle, core SDKs
    └── apps/        # Mini-apps (tic-tac-toe, velocity-slingshot)
```

## Scripts (`source/`)
- `npm run dev` — Start Vite dev server
- `npm test` — Run Vitest unit/integration tests
- `npm run build` — Type-check (`tsc -b`) + production PWA build (`dist/`)
- `npm run verify:visual` — Playwright capture against `vite preview` → `result/{date-iso}/`

## License
[Apache-2.0](LICENSE)
