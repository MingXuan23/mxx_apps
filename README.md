# Mxx Apps

**Mxx Apps** is a mobile-first, installable **Progressive Web App (PWA)** platform that hosts multiple lightweight **games, services, and utility mini-apps** — running 100% client-side with local device storage and offline support.

## Key Features
- **Modular Mini-App Hub:** Each mini-app is self-contained and lazy-loaded on demand.
- **Installable PWA:** Works offline via Service Worker caching and installs to mobile home screens.
- **Local Device Storage:** Saves preferences and app data locally on the user's device with portable JSON export/import backup.
- **Serverless Multiplayer Ready:** Designed around an opt-in WebRTC peer-to-peer architecture without a backend server.

## Project Structure

```text
.
├── LICENSE
├── README.md
└── source/
    ├── main/       # Platform shell, routing, PWA lifecycle & shared core SDK
    └── apps/       # Plug-in mini-apps (starting with Tic-Tac-Toe)
```

## Quick Start

```bash
cd source
npm install
npm run dev
```

### Scripts (`source/`)
- `npm run dev` — Start development server
- `npm test` — Run unit and integration tests
- `npm run build` — Build production bundle and PWA assets

## License
Licensed under the [Apache License, Version 2.0](LICENSE).
