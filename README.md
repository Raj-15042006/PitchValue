# PitchValue — Transfer Market ML & FBRef Analytics

A full-stack football transfer market intelligence and scouting platform combining live multi-league player data, real-time stats synchronization, exploratory market analytics, and machine learning player valuation models across 12 European divisions.

---

## Key Features

- **12-Division European Coverage (240+ Clubs)**
  - **England:** Premier League, EFL Championship, EFL League One, EFL League Two
  - **Spain:** La Liga, Segunda División
  - **Germany:** Bundesliga, 2. Bundesliga, 3. Liga
  - **France:** Ligue 1, Ligue 2, National (Ligue 3)
- **Live Background Sync Engine**
  - Server-side worker continuously refreshes squad rosters, player market values, match statistics, real club crests, and player headshots.
  - Real-time Server-Sent Events (SSE) stream pushes live updates to connected clients without manual reloads.
  - Supports hybrid FBRef / Transfermarkt / ESPN / FPL / TheSportsDB enrichment plus on-demand single-player deep sync.
- **Machine Learning Valuation Engine**
  - Client-side regression and ensemble valuation modeling predicting fair market values from age, division coefficient, club sporting power, contract remaining, and per-90 attacking/defensive metrics.
  - Identifies undervalued and overvalued targets with fair-value spread calculations.
- **Player Scouting Dossier & Comparison**
  - Detailed player profiles with tactical pitch position maps, per-90 percentiles, career transfer/appearance history, and printable/interactive player cards.
  - Side-by-side multi-player comparison view, command palette (`Cmd/Ctrl + K`), and persistent shortlist drawer.
- **Exploratory Data Analysis (EDA) & Excel Export**
  - Interactive market distribution, age-curve, and valuation scatter visualizations built with Recharts.
  - Sanitized `.xlsx` export endpoint for filtered player datasets.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React, Motion
- **Backend:** Node.js, Express, `tsx`, Server-Sent Events (SSE)
- **Data & Export:** SheetJS (`xlsx`), in-memory gzip/brotli precompressed API caching + disk cache

---

## Project Structure

```text
.
├── server.ts                  # Express API server, league ingestion, Excel export & Vite middleware
├── serverSecurity.ts          # Rate limiters, input validation, security headers & compression helpers
├── server/
│   └── liveSyncEngine.ts      # Background live sync scheduler, SSE broadcaster & player enrichment
├── src/
│   ├── App.tsx                # Main application shell & SSE live update subscriber
│   ├── components/            # Directory, Player Dossier, Compare, EDA, Cards, Shortlist & Badges
│   ├── ml/                    # Market valuation engine & EDA statistical aggregations
│   ├── data/                  # Domain types & reference metadata
│   ├── types/                 # TypeScript interfaces for players and models
│   └── utils/                 # Formatting & helper utilities
├── .env.example               # Environment variable template
├── package.json
└── vite.config.ts
