import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import "./styles.css";

const PIECES = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
};

const LEVELS = {
  Beginner: 1,
  Easy: 2,
  Medium: 3,
  Hard: 3,
  Expert: 4
};

const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
const ranks = ["8", "7", "6", "5", "4", "3", "2", "1"];

function squareName(file, rank) {
  return files[file] + ranks[rank];
}

function evaluate(position) {
  let score = 0;
  for (const row of position.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const value = VALUES[piece.type];
      score += piece.color === "b" ? value : -value;
    }
  }
  return score;
}

function minimax(position, depth, alpha, beta, maximizingBlack) {
  if (depth === 0 || position.isGameOver()) return evaluate(position);

  const moves = position.moves({ verbose: true });

  if (maximizingBlack) {
    let best = -Infinity;
    for (const move of moves) {
      position.move(move);
      best = Math.max(best, minimax(position, depth - 1, alpha, beta, false));
      position.undo();
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    position.move(move);
    best = Math.min(best, minimax(position, depth - 1, alpha, beta, true));
    position.undo();
    beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return best;
}

function chooseComputerMove(position, depth) {
  const moves = position.moves({ verbose: true });
  if (!moves.length) return null;

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of moves) {
    position.move(move);
    const score = minimax(position, Math.max(0, depth - 1), -Infinity, Infinity, false);
    position.undo();

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function getStatus(game) {
  if (game.isCheckmate()) {
    return game.turn() === "w" ? "Checkmate — Black wins" : "Checkmate — White wins";
  }
  if (game.isStalemate()) return "Stalemate";
  if (game.isThreefoldRepetition()) return "Draw by repetition";
  if (game.isInsufficientMaterial()) return "Draw — insufficient material";
  if (game.isDraw()) return "Draw";
  if (game.inCheck()) return game.turn() === "w" ? "White is in check" : "Black is in check";
  return game.turn() === "w" ? "White to move" : "Black is thinking";
}

function App() {
  const [game, setGame] = useState(() => new Chess());
  const [selected, setSelected] = useState(null);
  const [level, setLevel] = useState("Medium");
  const [thinking, setThinking] = useState(false);
  const [lastMove, setLastMove] = useState(null);
  const [moveHistory, setMoveHistory] = useState([]);
  const [sound, setSound] = useState(true);
  const [showAbout, setShowAbout] = useState(false);
  const engineTimer = useRef(null);

  const legalTargets = useMemo(() => {
    if (!selected) return [];
    try {
      return game.moves({ square: selected, verbose: true }).map(m => m.to);
    } catch {
      return [];
    }
  }, [game, selected]);

  function playSound(kind) {
    if (!sound) return;
    // Tiny Web Audio click/chime; no copyrighted game assets required.
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = kind === "capture" ? 170 : kind === "check" ? 520 : 330;
      gain.gain.setValueAtTime(0.045, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch {}
  }

  function applyMove(from, to) {
    if (thinking || game.turn() !== "w" || game.isGameOver()) return false;

    const next = new Chess(game.fen());
    let move;
    try {
      move = next.move({ from, to, promotion: "q" });
    } catch {
      return false;
    }
    if (!move) return false;

    setGame(next);
    setLastMove({ from: move.from, to: move.to });
    setMoveHistory(h => [...h, move.san]);
    setSelected(null);
    playSound(move.captured ? "capture" : next.inCheck() ? "check" : "move");

    if (!next.isGameOver()) {
      setThinking(true);
      engineTimer.current = setTimeout(() => {
        const computerGame = new Chess(next.fen());
        const computerMove = chooseComputerMove(computerGame, LEVELS[level]);
        if (computerMove) {
          const result = computerGame.move(computerMove);
          setGame(computerGame);
          setLastMove({ from: result.from, to: result.to });
          setMoveHistory(h => [...h, result.san]);
          playSound(result.captured ? "capture" : computerGame.inCheck() ? "check" : "move");
        }
        setThinking(false);
      }, 180);
    }
    return true;
  }

  function handleSquareClick(square) {
    if (thinking || game.turn() !== "w" || game.isGameOver()) return;

    const piece = game.get(square);

    if (selected && legalTargets.includes(square)) {
      applyMove(selected, square);
      return;
    }

    if (piece?.color === "w") {
      setSelected(square);
    } else {
      setSelected(null);
    }
  }

  function newGame() {
    clearTimeout(engineTimer.current);
    setGame(new Chess());
    setSelected(null);
    setLastMove(null);
    setMoveHistory([]);
    setThinking(false);
  }

  function undo() {
    if (thinking || !moveHistory.length) return;
    const next = new Chess(game.fen());
    next.undo();
    if (next.turn() !== "w" && moveHistory.length > 1) next.undo();
    setGame(next);
    setMoveHistory(h => h.slice(0, Math.max(0, h.length - 2)));
    setLastMove(null);
    setSelected(null);
  }

  useEffect(() => () => clearTimeout(engineTimer.current), []);

  const board = ranks.flatMap((_, rankIndex) =>
    files.map((_, fileIndex) => squareName(fileIndex, rankIndex))
  );

  return (
    <div className="desktop">
      <div className="window">
        <header className="titlebar">
          <div className="title-icon">♟</div>
          <span>Chess Titans</span>
          <div className="window-buttons">
            <button aria-label="Minimise">−</button>
            <button aria-label="Maximise">□</button>
            <button aria-label="Close">×</button>
          </div>
        </header>

        <nav className="menubar">
          <button onClick={newGame}>Game</button>
          <button onClick={undo}>Undo</button>
          <button onClick={() => setSound(s => !s)}>Sound: {sound ? "On" : "Off"}</button>
          <button onClick={() => setShowAbout(true)}>About</button>
        </nav>

        <main className="content">
          <section className="game-area">
            <div className="player-card top-card">
              <div className="avatar black-avatar">♚</div>
              <div>
                <strong>Computer</strong>
                <span>{thinking ? "Thinking…" : level}</span>
              </div>
              <div className="turn-light">{game.turn() === "b" && !game.isGameOver() ? "●" : ""}</div>
            </div>

            <div className="board-frame">
              <div className="coordinates ranks-left">
                {ranks.map(r => <span key={r}>{r}</span>)}
              </div>
              <div className="board">
                {board.map((square, i) => {
                  const fileIndex = i % 8;
                  const rankIndex = Math.floor(i / 8);
                  const piece = game.get(square);
                  const dark = (fileIndex + rankIndex) % 2 === 1;
                  const isSelected = selected === square;
                  const isTarget = legalTargets.includes(square);
                  const isLast = lastMove?.from === square || lastMove?.to === square;

                  return (
                    <button
                      key={square}
                      className={`square ${dark ? "dark" : "light"} ${isSelected ? "selected" : ""} ${isLast ? "last" : ""}`}
                      onClick={() => handleSquareClick(square)}
                      aria-label={square}
                    >
                      {piece && (
                        <span className={`piece ${piece.color === "w" ? "white-piece" : "black-piece"}`}>
                          {PIECES[piece.color][piece.type]}
                        </span>
                      )}
                      {isTarget && <span className={`target ${piece ? "capture-target" : ""}`} />}
                    </button>
                  );
                })}
              </div>
              <div className="coordinates files-bottom">
                {files.map(f => <span key={f}>{f}</span>)}
              </div>
            </div>

            <div className="player-card bottom-card">
              <div className="avatar white-avatar">♔</div>
              <div>
                <strong>You</strong>
                <span>{game.turn() === "w" ? "Your turn" : ""}</span>
              </div>
              <div className="turn-light">{game.turn() === "w" && !game.isGameOver() ? "●" : ""}</div>
            </div>
          </section>

          <aside className="side-panel">
            <div className="panel-section status-panel">
              <div className="status-heading">Game status</div>
              <div className={`status ${game.isGameOver() ? "finished" : ""}`}>
                {getStatus(game)}
              </div>
            </div>

            <div className="panel-section">
              <label className="label" htmlFor="difficulty">Difficulty</label>
              <select id="difficulty" value={level} onChange={e => setLevel(e.target.value)} disabled={thinking}>
                {Object.keys(LEVELS).map(name => <option key={name}>{name}</option>)}
              </select>
            </div>

            <button className="new-game" onClick={newGame}>New Game</button>
            <button className="secondary-button" onClick={undo} disabled={thinking || !moveHistory.length}>Undo Move</button>

            <div className="panel-section moves">
              <div className="status-heading">Moves</div>
              <div className="move-list">
                {Array.from({ length: Math.ceil(moveHistory.length / 2) }, (_, i) => (
                  <div className="move-row" key={i}>
                    <span>{i + 1}.</span>
                    <span>{moveHistory[i * 2] || ""}</span>
                    <span>{moveHistory[i * 2 + 1] || ""}</span>
                  </div>
                ))}
                {!moveHistory.length && <div className="empty">No moves yet.</div>}
              </div>
            </div>
          </aside>
        </main>

        <footer className="statusbar">
          <span>Chess Titans Web</span>
          <span>Windows 7-inspired interface</span>
          <span>White to move first</span>
        </footer>
      </div>

      {showAbout && (
        <div className="modal-backdrop" onClick={() => setShowAbout(false)}>
          <div className="about" onClick={e => e.stopPropagation()}>
            <h2>Chess Titans Web</h2>
            <p>A browser recreation inspired by the classic Windows 7-era Chess Titans experience.</p>
            <p>Chess rules are provided by chess.js and the opponent uses a lightweight minimax engine.</p>
            <button className="new-game" onClick={() => setShowAbout(false)}>OK</button>
          </div>
        </div>
      )}
    </div>
  );
}