# Concretta

**Concretta** is the game's name (chosen by the owner, 2026-11-19). The repo stays `city-builder`.

A deep, browser-based 2D top-down city simulation inspired by classic city builders like SimCity. Built with TypeScript and rendered via a high-performance custom Canvas 2D engine.

## 🏗️ Core Features

### Deep Simulation Systems
- **Zoning & Growth**: Paint Residential, Commercial, and Industrial zones. Growth is governed by demand curves, land value, and resource availability.
- **Resource Grids**: Full simulation of Power, Water, and Sewage networks. Buildings require connectivity to function and reach higher density levels.
- **Pollution & Environment**: Real-time pollution diffusion and decay. Vegetation (Oak, Pine, Birch, etc.) naturally filters air quality and improves local desirability.
- **Transit & Traffic**: Flow-based traffic simulation on an autotiling road network (Streets, Avenues, Highways) with congestion affecting zone growth.
- **Political Capital**: Manage citizen satisfaction to earn the right to perform disruptive actions like mass demolition.
- **Big Events** (1.1, released 2026-12-29): bid for the county fair (from 20,000 residents), the marathon (from 50,000) and the Herculean Games (from 100,000). Each tests your streets and transit on the day and pays out by medal.
- **Neighborhoods, suburbs, and day and night** (1.3, released 2026-12-31): parts of a city grow a character of their own from what is built near them, homes with room around them stay houses, and the city lights up at night.
- **Drive-in theater and classic car cruise** (1.2, released 2026-12-29): from 5,000 residents, one drive-in per city; once a year its classic cars cruise a loop of your streets, and the shops along it do better for a season.
- **City Character**: Ambient systems shift the city's "vibe" (Egalitarian ↔ Laissez-faire, Green ↔ Industrial) based on your planning decisions.

### Visuals & UX
- **Custom Render Engine**: Viewport culling, pan/zoom support, and an isometric-ready projection layer.
- **Autotiling Roads**: Seamless road connectivity with context-aware turns, intersections, and markings.
- **Rich Vegetation**: Procedural forests with shoreline avoidance and species variety.
- **Live Tooltips**: Deep inspection tool for every tile, providing insight into growth requirements and distress states.
- **Persistence**: Save and load multiple cities directly in your browser using IndexedDB.

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer recommended)
- [npm](https://www.npmjs.com/)

### Installation
1. Clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```

### Running the Development Server
Start the Vite development server:
```bash
npm run dev
```
The application will be available at `http://localhost:5173`.

### Building for Production
To create a production-ready build:
```bash
npm run build
```

### Running Tests
The project uses Vitest for rigorous system and command validation:
```bash
npm test          # Run all tests once
npm run test:watch # Run tests in watch mode
```

## 🛠️ Technical Architecture

- **Language**: TypeScript
- **Renderer**: Vanilla Canvas 2D (Optimized with chunked dirty tracking)
- **Data Model**: Typed-array tile layers (`Uint8Array`) for high-performance simulation and minimal memory overhead.
- **Pattern**: Command pattern for all mutations (supporting full Undo/Redo) and an ECS-inspired system architecture.
- **Tooling**: Vite for fast bundling and Vitest for testing.


Agentic helper file: AGENT.md
Backlog/wishlist file: WISHLIST.md
