import { describe, it, expect } from 'vitest';
import type { CapturedPiece, Color, PieceType } from '../../src/contract.js';
import { boardFromView, cloneBoard, publicBoard, type XBoard } from '../../src/xiangqi/board.js';
import { initialBoard, randomLayout } from '../../src/xiangqi/setup.js';
import { applyMove, legalMoves, outcomeFor } from '../../src/xiangqi/rules.js';
import { chooseMove } from '../../src/xiangqi/ai.js';

// 可复现的伪随机数
function rng(seed: number) {
  let s = seed >>> 0;
  return (n: number) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) % n);
  };
}

type Pos = { board: XBoard; color: Color; captured: { red: CapturedPiece[]; black: CapturedPiece[] } };

function randomPosition(seed: number): Pos {
  const r = rng(seed);
  let board = initialBoard(randomLayout(r));
  let color: Color = 'red';
  const captured: Pos['captured'] = { red: [], black: [] };
  const plies = r(60);
  for (let i = 0; i < plies; i++) {
    const moves = legalMoves(board, color);
    if (moves.length === 0) break;
    const m = moves[r(moves.length)];
    const res = applyMove(board, m.from, m.to);
    if (res.captured) captured[color === 'red' ? 'black' : 'red'].push(res.captured);
    board = res.board;
    color = color === 'red' ? 'black' : 'red';
  }
  return { board, color, captured };
}

const key = (m: { from: string; to: string }) => m.from + m.to;

describe('xiangqi AI', () => {
  it('always returns a legal move on 200 random positions', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const pos = randomPosition(seed);
      const pub = publicBoard(pos.board);
      const legal = legalMoves(pub, pos.color);
      expect(legal.map(key)).toEqual(legalMoves(pos.board, pos.color).map(key));
      const before = JSON.stringify(pub);
      const m = chooseMove({ board: pub, color: pos.color, captured: pos.captured }, { maxDepth: 2, timeMs: 50 });
      expect(JSON.stringify(pub)).toBe(before); // 不修改输入
      if (legal.length === 0) expect(m).toBeNull();
      else expect(legal.map(key)).toContain(key(m!));
    }
  });

  it('is deterministic and independent of hidden identities', () => {
    for (let seed = 1000; seed < 1020; seed++) {
      const pos = randomPosition(seed);
      // 打乱双方仍未翻开棋子的真实身份，公开信息不变
      const other = cloneBoard(pos.board);
      const r = rng(seed * 7);
      for (const color of ['red', 'black'] as Color[]) {
        const idx = other.map((p, i) => (p && p.covered && p.color === color ? i : -1)).filter((i) => i >= 0);
        const types = idx.map((i) => other[i]!.type as PieceType);
        for (let i = types.length - 1; i > 0; i--) {
          const j = r(i + 1);
          [types[i], types[j]] = [types[j], types[i]];
        }
        idx.forEach((i, k) => (other[i]!.type = types[k]));
      }
      expect(publicBoard(other)).toEqual(publicBoard(pos.board));
      const opts = { maxDepth: 2, now: () => 0 };
      const a = chooseMove({ board: publicBoard(pos.board), color: pos.color, captured: pos.captured }, opts);
      const b = chooseMove({ board: publicBoard(other), color: pos.color, captured: pos.captured }, opts);
      expect(b).toEqual(a);
    }
  });

  it('initial position: same choice for two different layouts', () => {
    const opts = { maxDepth: 2, now: () => 0 };
    const empty = { red: [], black: [] };
    const a = chooseMove({ board: publicBoard(initialBoard(randomLayout(rng(1)))), color: 'red', captured: empty }, opts);
    const b = chooseMove({ board: publicBoard(initialBoard(randomLayout(rng(2)))), color: 'red', captured: empty }, opts);
    expect(a).not.toBeNull();
    expect(b).toEqual(a);
  });

  it('returns null when there is no legal move', () => {
    const b = boardFromView([
      { at: 'd0', color: 'red', covered: false, type: 'king', positionType: null },
      { at: 'e9', color: 'black', covered: false, type: 'king', positionType: null },
      { at: 'b9', color: 'red', covered: false, type: 'rook', positionType: null },
      { at: 'a8', color: 'red', covered: false, type: 'rook', positionType: null },
    ]);
    expect(chooseMove({ board: b, color: 'black', captured: { red: [], black: [] } })).toBeNull();
  });

  it('captures a hanging rook and finds mate in one', () => {
    const hang = boardFromView([
      { at: 'e0', color: 'red', covered: false, type: 'king', positionType: null },
      { at: 'd9', color: 'black', covered: false, type: 'king', positionType: null },
      { at: 'a2', color: 'red', covered: false, type: 'rook', positionType: null },
      { at: 'a7', color: 'black', covered: false, type: 'rook', positionType: null },
      { at: 'h7', color: 'black', covered: false, type: 'pawn', positionType: null },
    ]);
    expect(chooseMove({ board: hang, color: 'red', captured: { red: [], black: [] } }, { maxDepth: 2 })).toEqual({ from: 'a2', to: 'a7' });
    const mate = boardFromView([
      { at: 'd0', color: 'red', covered: false, type: 'king', positionType: null },
      { at: 'e9', color: 'black', covered: false, type: 'king', positionType: null },
      { at: 'b5', color: 'red', covered: false, type: 'rook', positionType: null },
      { at: 'a8', color: 'red', covered: false, type: 'rook', positionType: null },
    ]);
    const mm = chooseMove({ board: mate, color: 'red', captured: { red: [], black: [] } }, { maxDepth: 3 })!;
    // 困毙在象棋中同样判负，两者都算一步杀
    expect(outcomeFor(applyMove(mate, mm.from, mm.to).board, 'black')).not.toBeNull();
  });

  it('respects the time budget', () => {
    let t = 0;
    const pos = randomPosition(42);
    const m = chooseMove({ board: publicBoard(pos.board), color: pos.color, captured: pos.captured }, { maxDepth: 6, timeMs: 100, now: () => (t += 1) });
    expect(m === null || legalMoves(publicBoard(pos.board), pos.color).some((x) => key(x) === key(m))).toBe(true);
  });
});
