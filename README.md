# Chess Titans Web

A Windows 7 / Chess Titans-inspired browser chess game built with React, Vite and chess.js.

## Features

- Full legal chess rules through chess.js
- Castling, promotion, en passant, check/checkmate and draw handling
- Five AI difficulty levels
- Lightweight minimax + alpha-beta chess AI
- Click-to-move interface
- Move highlighting and last-move highlighting
- Undo
- New game
- Sound toggle using Web Audio (no copyrighted game audio)
- Responsive layout
- No backend required
- Vercel-ready

## Run locally

```bash
npm install
npm run dev
```

Then open the URL Vite prints, normally `http://localhost:5173`.

## Production build

```bash
npm run build
npm run preview
```

## Deploy to Vercel

Push this folder to GitHub and import the repository into Vercel.

Framework preset: **Vite**

Build command:

```bash
npm run build
```

Output directory:

```text
dist
```

No environment variables are required.

## Notes

The interface is an original recreation inspired by the Windows 7 visual style. It does not ship Microsoft's original Chess Titans executable, source code, artwork or audio.
