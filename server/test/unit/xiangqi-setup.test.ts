import { describe, it, expect } from 'vitest';
import { XIANGQI_COVER_SQUARES_BLACK, XIANGQI_COVER_SQUARES_RED, type PieceType } from '../../src/contract.js';
import { boardFromView, boardToView, isValidSquare, moveType, publicBoard, sqIndex, sqName } from '../../src/xiangqi/board.js';
import { POSITION_TYPES, initialBoard, isValidLayoutSide, randomLayout } from '../../src/xiangqi/setup.js';

const sortTypes = (t: (PieceType | null)[]) => [...t].map(String).sort();
const STANDARD = ['rook', 'rook', 'horse', 'horse', 'elephant', 'elephant', 'advisor', 'advisor', 'cannon', 'cannon', 'pawn', 'pawn', 'pawn', 'pawn', 'pawn'];

describe('xiangqi board coordinates', () => {
  it('maps squares to indices and back', () => {
    expect(sqIndex('a0')).toBe(0);
    expect(sqIndex('b2')).toBe(2 * 9 + 1);
    expect(sqIndex('i9')).toBe(89);
    expect(sqName(19)).toBe('b2');
    for (let i = 0; i < 90; i++) expect(sqIndex(sqName(i))).toBe(i);
    expect(isValidSquare('j0')).toBe(false);
    expect(isValidSquare('a10')).toBe(false);
    expect(() => sqIndex('z9')).toThrow();
  });
});

describe('xiangqi setup', () => {
  it('POSITION_TYPES follows cover-square order', () => {
    expect(POSITION_TYPES).toEqual(['rook', 'horse', 'elephant', 'advisor', 'advisor', 'elephant', 'horse', 'rook', 'cannon', 'cannon', 'pawn', 'pawn', 'pawn', 'pawn', 'pawn']);
  });

  it('initial board: kings uncovered, 15 covered per side with true types and position types', () => {
    const layout = randomLayout();
    const b = initialBoard(layout);
    expect(b).toHaveLength(90);
    expect(b[sqIndex('e0')]).toEqual({ color: 'red', covered: false, type: 'king', positionType: null });
    expect(b[sqIndex('e9')]).toEqual({ color: 'black', covered: false, type: 'king', positionType: null });
    for (const [color, squares, types] of [
      ['red', XIANGQI_COVER_SQUARES_RED, layout.red],
      ['black', XIANGQI_COVER_SQUARES_BLACK, layout.black],
    ] as const) {
      squares.forEach((sq, i) => {
        const p = b[sqIndex(sq)]!;
        expect(p.color).toBe(color);
        expect(p.covered).toBe(true);
        expect(p.positionType).toBe(POSITION_TYPES[i]);
        expect(p.type).toBe(types[i]);
        expect(moveType(p)).toBe(POSITION_TYPES[i]);
      });
      const all = b.filter((p) => p && p.color === color && p.covered).map((p) => p!.type);
      expect(all).toHaveLength(15);
      expect(sortTypes(all)).toEqual(sortTypes(STANDARD as PieceType[]));
    }
    expect(b.filter((p) => p).length).toBe(32);
  });

  it('randomLayout is random (>99% distinct over 1000)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const l = randomLayout();
      expect(isValidLayoutSide(l.red)).toBe(true);
      expect(isValidLayoutSide(l.black)).toBe(true);
      seen.add(JSON.stringify(l));
    }
    expect(seen.size).toBeGreaterThan(990);
  });

  it('randomLayout accepts an injected random source', () => {
    const l = randomLayout(() => 0);
    expect(isValidLayoutSide(l.red)).toBe(true);
    expect(l).toEqual(randomLayout(() => 0));
  });

  it('isValidLayoutSide accepts valid and rejects invalid', () => {
    expect(isValidLayoutSide([...POSITION_TYPES])).toBe(true);
    expect(isValidLayoutSide([...POSITION_TYPES].reverse())).toBe(true);
    expect(isValidLayoutSide(POSITION_TYPES.slice(1))).toBe(false);
    expect(isValidLayoutSide([...POSITION_TYPES.slice(1), 'king'])).toBe(false);
    expect(isValidLayoutSide([...POSITION_TYPES.slice(0, 14), 'rook'])).toBe(false);
    expect(isValidLayoutSide([...POSITION_TYPES.slice(1), 'dragon'])).toBe(false);
    expect(isValidLayoutSide('rook')).toBe(false);
    expect(isValidLayoutSide(null)).toBe(false);
  });

  it('initialBoard rejects invalid layouts', () => {
    expect(() => initialBoard({ red: POSITION_TYPES.slice(1), black: [...POSITION_TYPES] })).toThrow();
  });

  it('publicBoard and boardToView hide covered identities', () => {
    const b = initialBoard(randomLayout());
    const pub = publicBoard(b);
    for (let i = 0; i < 90; i++) {
      const p = pub[i];
      if (!p) continue;
      if (p.covered) expect(p.type).toBeNull();
      else expect(p.type).toBe('king');
      expect(p.positionType).toBe(b[i]!.positionType);
    }
    // 原棋盘不被修改
    expect(b[sqIndex('a0')]!.type).not.toBeNull();
    const view = boardToView(b);
    expect(view).toHaveLength(32);
    expect(view[0].at).toBe('a0');
    expect(view.every((c) => !c.covered || c.type === null)).toBe(true);
    expect(boardFromView(view)).toEqual(pub);
  });
});
