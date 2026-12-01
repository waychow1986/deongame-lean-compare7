// 棋盘表示：90 格数组，index = rank*9 + file（ICCS：file a..i，rank 0..9，红方在 0-4）。
import type { Color, PieceType } from '../contract.js';

/**
 * 棋子。
 * - 服务端棋盘：type 永远是真实身份。
 * - 公开棋盘：暗子 type=null。
 * - 暗子 positionType = 该格开局标准棋子类型；明子 positionType=null。
 *   例外：在公开棋盘上搜索时（AI），被翻开但身份未知的子保持 type=null 且保留 positionType，见 rules.applyMove。
 */
export type XPiece = { color: Color; covered: boolean; type: PieceType | null; positionType: PieceType | null };
export type XBoard = (XPiece | null)[];
export type XCellView = { at: string; color: Color; covered: boolean; type: PieceType | null; positionType: PieceType | null };

const FILES = 'abcdefghi';

export function isValidSquare(sq: string): boolean {
  return typeof sq === 'string' && /^[a-i][0-9]$/.test(sq);
}

export function sqIndex(sq: string): number {
  if (!isValidSquare(sq)) throw new Error(`invalid square: ${String(sq)}`);
  return Number(sq[1]) * 9 + FILES.indexOf(sq[0]);
}

export function sqName(idx: number): string {
  if (!Number.isInteger(idx) || idx < 0 || idx >= 90) throw new Error(`invalid index: ${idx}`);
  return FILES[idx % 9] + String(Math.floor(idx / 9));
}

/** 走法类型：暗子按位置类型走，明子按真实类型走（身份未知的明子退回位置类型）。 */
export function moveType(p: XPiece): PieceType {
  if (p.covered) return p.positionType!;
  return (p.type ?? p.positionType)!;
}

export function cloneBoard(b: XBoard): XBoard {
  return b.map((p) => (p ? { ...p } : null));
}

/** 玩家可见棋盘：暗子隐藏真实身份。 */
export function publicBoard(b: XBoard): XBoard {
  return b.map((p) => (p ? { ...p, type: p.covered ? null : p.type } : null));
}

export function boardFromView(cells: XCellView[]): XBoard {
  const b: XBoard = new Array<XPiece | null>(90).fill(null);
  for (const c of cells) {
    b[sqIndex(c.at)] = { color: c.color, covered: c.covered, type: c.type, positionType: c.positionType };
  }
  return b;
}

export function boardToView(b: XBoard): XCellView[] {
  const out: XCellView[] = [];
  b.forEach((p, i) => {
    if (!p) return;
    out.push({ at: sqName(i), color: p.color, covered: p.covered, type: p.covered ? null : p.type, positionType: p.positionType });
  });
  return out;
}
