// 电脑对手：迭代加深 alpha-beta。只接收公开棋盘，绝不读取暗子真实身份。
import type { CapturedPiece, Color, PieceType } from '../contract.js';
import { sqIndex, type XBoard, type XPiece } from './board.js';
import { POSITION_TYPES } from './setup.js';
import { applyMove, isInCheck, legalMoves, type Move } from './rules.js';

export type AiInput = {
  board: XBoard; // 公开棋盘：暗子 type=null
  color: Color;
  captured: { red: CapturedPiece[]; black: CapturedPiece[] }; // red = 被吃掉的红子
};

const VALUE: Record<PieceType, number> = { rook: 9, cannon: 4.5, horse: 4, elephant: 2, advisor: 2, pawn: 1, king: 1000 };
const MATE = 100000;
const CHECK_PENALTY = 0.5;

class Timeout extends Error {}

const opponent = (c: Color): Color => (c === 'red' ? 'black' : 'red');

/** 未翻开身份池的平均价值：15 个非王子减去场上明子与已被吃的子。 */
function poolAverage(board: XBoard, color: Color, captured: CapturedPiece[]): number {
  const counts = new Map<PieceType, number>();
  for (const t of POSITION_TYPES) counts.set(t, (counts.get(t) ?? 0) + 1);
  const remove = (t: PieceType) => counts.set(t, (counts.get(t) ?? 0) - 1);
  for (const p of board) if (p && p.color === color && !p.covered && p.type && p.type !== 'king') remove(p.type);
  for (const c of captured) if (c.type !== 'king') remove(c.type);
  let sum = 0, n = 0;
  for (const [t, k] of counts) {
    if (k <= 0) continue;
    sum += VALUE[t] * k;
    n += k;
  }
  return n > 0 ? sum / n : VALUE.pawn;
}

function pieceValue(p: XPiece, idx: number, pool: Record<Color, number>): number {
  if (p.covered || p.type === null) return pool[p.color]; // 身份未知：取身份池均值
  if (p.type === 'pawn') {
    const rank = Math.floor(idx / 9);
    const crossed = p.color === 'red' ? rank >= 5 : rank <= 4;
    return crossed ? 2 : 1;
  }
  return VALUE[p.type];
}

/** 站在 side 角度的静态评估。 */
function evaluate(b: XBoard, side: Color, pool: Record<Color, number>): number {
  let s = 0;
  for (let i = 0; i < 90; i++) {
    const p = b[i];
    if (p) s += p.color === side ? pieceValue(p, i, pool) : -pieceValue(p, i, pool);
  }
  if (isInCheck(b, side)) s -= CHECK_PENALTY;
  return s;
}

/** 吃子优先（MVV-LVA），稳定排序保证确定性。 */
function orderMoves(b: XBoard, moves: Move[], pool: Record<Color, number>, first?: Move): Move[] {
  const scored = moves.map((m, i) => {
    const fi = sqIndex(m.from), ti = sqIndex(m.to);
    const victim = b[ti];
    let score = victim ? 100 * pieceValue(victim, ti, pool) - pieceValue(b[fi]!, fi, pool) : 0;
    if (first && m.from === first.from && m.to === first.to) score = Infinity;
    return { m, i, score };
  });
  scored.sort((a, c) => c.score - a.score || a.i - c.i);
  return scored.map((x) => x.m);
}

export function chooseMove(input: AiInput, opts: { maxDepth?: number; timeMs?: number; now?: () => number } = {}): Move | null {
  const maxDepth = Math.max(1, opts.maxDepth ?? 3);
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.timeMs ?? 1500);
  const root = input.board;
  const rootMoves = legalMoves(root, input.color);
  if (rootMoves.length === 0) return null;
  if (rootMoves.length === 1) return { ...rootMoves[0] };
  const pool: Record<Color, number> = {
    red: poolAverage(root, 'red', input.captured.red),
    black: poolAverage(root, 'black', input.captured.black),
  };
  let abortable = false; // 第 1 层必须完整搜索

  const search = (b: XBoard, side: Color, depth: number, alpha: number, beta: number, ply: number): number => {
    if (abortable && now() > deadline) throw new Timeout();
    if (depth === 0) return evaluate(b, side, pool);
    const moves = legalMoves(b, side);
    if (moves.length === 0) return -(MATE - ply); // 将死或困毙都判负
    let best = -Infinity;
    for (const m of orderMoves(b, moves, pool)) {
      const v = -search(applyMove(b, m.from, m.to).board, opponent(side), depth - 1, -beta, -alpha, ply + 1);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  };

  let best: Move = rootMoves[0];
  for (let depth = 1; depth <= maxDepth; depth++) {
    abortable = depth > 1;
    let depthBest: Move | null = null;
    let alpha = -Infinity;
    try {
      for (const m of orderMoves(root, rootMoves, pool, depth > 1 ? best : undefined)) {
        const v = -search(applyMove(root, m.from, m.to).board, opponent(input.color), depth - 1, -Infinity, -alpha, 1);
        if (v > alpha || depthBest === null) {
          alpha = v;
          depthBest = m;
        }
      }
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      // 部分搜索：上一层最佳着法排在最前，已完成部分的最佳着法可用
      if (depthBest) best = depthBest;
      break;
    }
    best = depthBest!;
    if (alpha >= MATE - maxDepth) break; // 已找到杀棋
  }
  return { from: best.from, to: best.to };
}
