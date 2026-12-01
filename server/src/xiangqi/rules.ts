// 揭棋走子规则（纯函数）。只使用公开信息：暗子一律按 moveType()（位置类型）走，从不读取暗子的 type。
import type { CapturedPiece, Color, IllegalMoveReason, PieceType } from '../contract.js';
import { cloneBoard, isValidSquare, moveType, sqIndex, sqName, type XBoard, type XPiece } from './board.js';

export type Move = { from: string; to: string };
export type ApplyResult = { board: XBoard; moved: XPiece; revealed: PieceType | null; captured: CapturedPiece | null };
type CheckResult = { ok: true } | { ok: false; reason: IllegalMoveReason };

const rankOf = (i: number) => Math.floor(i / 9);
const fileOf = (i: number) => i % 9;
const at = (r: number, f: number) => r * 9 + f;
const onBoard = (r: number, f: number) => r >= 0 && r <= 9 && f >= 0 && f <= 8;

/** from→to 之间（不含两端）同一直线上的棋子数；不在一条直线上返回 -1。 */
function countBetween(b: XBoard, from: number, to: number): number {
  const fr = rankOf(from), ff = fileOf(from), tr = rankOf(to), tf = fileOf(to);
  if (fr !== tr && ff !== tf) return -1;
  const step = fr === tr ? Math.sign(tf - ff) : Math.sign(tr - fr) * 9;
  let n = 0;
  for (let i = from + step; i !== to; i += step) if (b[i]) n++;
  return n;
}

function inPalace(color: Color, r: number, f: number): boolean {
  if (f < 3 || f > 5) return false;
  return color === 'red' ? r <= 2 : r >= 7;
}

/**
 * 只检查棋子走法几何（含蹩马腿、塞象眼、炮架、直线阻挡），不检查目标格己方棋子与将军。
 * 返回 null 表示符合走法。
 */
function patternError(b: XBoard, p: XPiece, from: number, to: number): 'pattern' | 'blocked' | null {
  if (from === to) return 'pattern';
  const fr = rankOf(from), ff = fileOf(from), tr = rankOf(to), tf = fileOf(to);
  const dr = tr - fr, df = tf - ff;
  const adr = Math.abs(dr), adf = Math.abs(df);
  switch (moveType(p)) {
    case 'rook': {
      const n = countBetween(b, from, to);
      if (n < 0) return 'pattern';
      return n === 0 ? null : 'blocked';
    }
    case 'cannon': {
      const n = countBetween(b, from, to);
      if (n < 0) return 'pattern';
      if (b[to]) return n === 1 ? null : 'pattern'; // 吃子必须恰好隔一个炮架
      return n === 0 ? null : 'blocked';
    }
    case 'horse': {
      if (!((adr === 1 && adf === 2) || (adr === 2 && adf === 1))) return 'pattern';
      const leg = adr === 2 ? at(fr + dr / 2, ff) : at(fr, ff + df / 2);
      return b[leg] ? 'pattern' : null; // 蹩马腿
    }
    case 'elephant': {
      if (adr !== 2 || adf !== 2) return 'pattern';
      return b[at(fr + dr / 2, ff + df / 2)] ? 'pattern' : null; // 塞象眼；不受河界限制
    }
    case 'advisor':
      if (adr !== 1 || adf !== 1) return 'pattern';
      // 翻开的仕不受九宫限制（FR-025）；暗子第一步按正常仕的走法，只能在本方九宫内（FR-023）
      return p.covered && !inPalace(p.color, tr, tf) ? 'pattern' : null;
    case 'king':
      return adr + adf === 1 && inPalace(p.color, tr, tf) ? null : 'pattern';
    case 'pawn': {
      const fwd = p.color === 'red' ? 1 : -1;
      if (dr === fwd && df === 0) return null;
      const crossed = p.color === 'red' ? fr >= 5 : fr <= 4; // 按当前位置判断是否过河
      return crossed && dr === 0 && adf === 1 ? null : 'pattern';
    }
  }
}

function findKing(b: XBoard, color: Color): number {
  for (let i = 0; i < 90; i++) {
    const p = b[i];
    if (p && p.color === color && !p.covered && p.type === 'king') return i;
  }
  return -1;
}

function kingsFacing(b: XBoard): boolean {
  const r = findKing(b, 'red'), k = findKing(b, 'black');
  return r >= 0 && k >= 0 && fileOf(r) === fileOf(k) && countBetween(b, r, k) === 0;
}

/** color 的王是否被对方任意棋子（暗子按位置类型）攻击。 */
function kingAttacked(b: XBoard, color: Color): boolean {
  const k = findKing(b, color);
  if (k < 0) return false;
  for (let i = 0; i < 90; i++) {
    const p = b[i];
    if (p && p.color !== color && patternError(b, p, i, k) === null) return true;
  }
  return false;
}

/** 将军（含对脸）。 */
export function isInCheck(b: XBoard, color: Color): boolean {
  return kingsFacing(b) || kingAttacked(b, color);
}

/** 在 work 上临时走子后检查合法性，然后还原。work 会被就地修改再恢复。 */
function afterMoveError(work: XBoard, color: Color, from: number, to: number): 'kings-facing' | 'self-check' | null {
  const moving = work[from], target = work[to];
  work[to] = moving;
  work[from] = null;
  const err = kingsFacing(work) ? 'kings-facing' : kingAttacked(work, color) ? 'self-check' : null;
  work[from] = moving;
  work[to] = target;
  return err;
}

export function checkMove(b: XBoard, color: Color, from: string, to: string): CheckResult {
  if (!isValidSquare(from) || !isValidSquare(to)) return { ok: false, reason: 'no-piece' };
  const fi = sqIndex(from), ti = sqIndex(to);
  const p = b[fi];
  if (!p) return { ok: false, reason: 'no-piece' };
  if (p.color !== color) return { ok: false, reason: 'not-own-piece' };
  if (b[ti]?.color === color) return { ok: false, reason: 'own-piece-at-target' };
  const pe = patternError(b, p, fi, ti);
  if (pe) return { ok: false, reason: pe };
  const ae = afterMoveError(b.slice(), color, fi, ti);
  if (ae) return { ok: false, reason: ae };
  return { ok: true };
}

/** 按几何生成候选目标格（之后再用 patternError 过滤）。 */
function candidateTargets(p: XPiece, from: number): number[] {
  const r = rankOf(from), f = fileOf(from);
  const out: number[] = [];
  const add = (dr: number, df: number) => {
    if (onBoard(r + dr, f + df)) out.push(at(r + dr, f + df));
  };
  switch (moveType(p)) {
    case 'rook':
    case 'cannon':
      for (let rr = 0; rr <= 9; rr++) if (rr !== r) out.push(at(rr, f));
      for (let ff = 0; ff <= 8; ff++) if (ff !== f) out.push(at(r, ff));
      break;
    case 'horse':
      for (const [dr, df] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) add(dr, df);
      break;
    case 'elephant':
      for (const [dr, df] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) add(dr, df);
      break;
    case 'advisor':
      for (const [dr, df] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(dr, df);
      break;
    case 'king':
    case 'pawn':
      for (const [dr, df] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add(dr, df);
      break;
  }
  return out;
}

/** 全部合法走法，按起点格、再按候选顺序排列（确定性）。 */
export function legalMoves(b: XBoard, color: Color): Move[] {
  const work = b.slice();
  const moves: Move[] = [];
  for (let from = 0; from < 90; from++) {
    const p = b[from];
    if (!p || p.color !== color) continue;
    for (const to of candidateTargets(p, from)) {
      if (b[to]?.color === color) continue;
      if (patternError(b, p, from, to) !== null) continue;
      if (afterMoveError(work, color, from, to) !== null) continue;
      moves.push({ from: sqName(from), to: sqName(to) });
    }
  }
  return moves;
}

/** 无合法走法时：被将军为 checkmate，否则 stalemate；否则 null。 */
export function outcomeFor(b: XBoard, colorToMove: Color): null | 'checkmate' | 'stalemate' {
  if (legalMoves(b, colorToMove).length > 0) return null;
  return isInCheck(b, colorToMove) ? 'checkmate' : 'stalemate';
}

/**
 * 执行走子（不校验），返回新棋盘。
 * - 走动的暗子被翻开：covered=false；revealed = 真实身份。
 * - 服务端棋盘（type 已知）：翻开后 positionType=null。
 * - 公开棋盘（暗子 type=null，仅供 AI 搜索）：revealed=null，翻开后 type 仍为 null 且保留 positionType，
 *   moveType() 据此继续按位置类型走（近似）。
 * - captured.type：真实身份；未知时退回位置类型。
 */
export function applyMove(b: XBoard, from: string, to: string): ApplyResult {
  const fi = sqIndex(from), ti = sqIndex(to);
  const src = b[fi];
  if (!src) throw new Error(`no piece at ${from}`);
  const board = cloneBoard(b);
  const target = b[ti];
  let revealed: PieceType | null = null;
  const moved: XPiece = { ...src };
  if (src.covered) {
    revealed = src.type;
    moved.covered = false;
    if (src.type !== null) moved.positionType = null;
  }
  const captured: CapturedPiece | null = target ? { type: (target.type ?? target.positionType)!, wasCovered: target.covered } : null;
  board[ti] = moved;
  board[fi] = null;
  return { board, moved: { ...moved }, revealed, captured };
}
