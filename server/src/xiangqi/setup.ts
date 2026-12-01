// 揭棋开局：双方 15 个暗子随机分布在标准开局的 15 个位置上，帅/将明置。
import { randomInt as cryptoRandomInt } from 'node:crypto';
import { XIANGQI_COVER_SQUARES_BLACK, XIANGQI_COVER_SQUARES_RED, type PieceType } from '../contract.js';
import { sqIndex, type XBoard, type XPiece } from './board.js';

/** 每方 15 个真实身份，顺序对应 XIANGQI_COVER_SQUARES_RED / _BLACK。 */
export type Layout = { red: PieceType[]; black: PieceType[] };

/** 暗子格对应的标准开局棋子（位置类型），与暗子格顺序一致。 */
export const POSITION_TYPES: PieceType[] = [
  'rook', 'horse', 'elephant', 'advisor', 'advisor', 'elephant', 'horse', 'rook',
  'cannon', 'cannon',
  'pawn', 'pawn', 'pawn', 'pawn', 'pawn',
];

const REQUIRED: Partial<Record<PieceType, number>> = { rook: 2, horse: 2, elephant: 2, advisor: 2, cannon: 2, pawn: 5 };

/** 恰好 2车 2马 2象 2士 2炮 5兵。 */
export function isValidLayoutSide(types: unknown): types is PieceType[] {
  if (!Array.isArray(types) || types.length !== 15) return false;
  const counts = new Map<unknown, number>();
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1);
  if (counts.size !== Object.keys(REQUIRED).length) return false;
  for (const [t, n] of Object.entries(REQUIRED)) if (counts.get(t) !== n) return false;
  return true;
}

/** 每方独立 Fisher–Yates 洗牌。randomInt(n) 返回 [0, n) 的整数。 */
export function randomLayout(randomInt: (maxExclusive: number) => number = (n) => cryptoRandomInt(n)): Layout {
  const shuffle = (): PieceType[] => {
    const a = [...POSITION_TYPES];
    for (let i = a.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const red = shuffle();
  const black = shuffle();
  return { red, black };
}

/** 生成服务端初始棋盘（暗子 type 为真实身份）。 */
export function initialBoard(layout: Layout): XBoard {
  if (!isValidLayoutSide(layout.red) || !isValidLayoutSide(layout.black)) throw new Error('invalid layout');
  const b: XBoard = new Array<XPiece | null>(90).fill(null);
  b[sqIndex('e0')] = { color: 'red', covered: false, type: 'king', positionType: null };
  b[sqIndex('e9')] = { color: 'black', covered: false, type: 'king', positionType: null };
  XIANGQI_COVER_SQUARES_RED.forEach((sq, i) => {
    b[sqIndex(sq)] = { color: 'red', covered: true, type: layout.red[i], positionType: POSITION_TYPES[i] };
  });
  XIANGQI_COVER_SQUARES_BLACK.forEach((sq, i) => {
    b[sqIndex(sq)] = { color: 'black', covered: true, type: layout.black[i], positionType: POSITION_TYPES[i] };
  });
  return b;
}
