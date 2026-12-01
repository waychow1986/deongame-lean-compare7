import { describe, it, expect } from 'vitest';
import type { Color, PieceType } from '../../src/contract.js';
import { boardFromView, cloneBoard, publicBoard, sqIndex, type XBoard } from '../../src/xiangqi/board.js';
import { POSITION_TYPES, initialBoard, type Layout } from '../../src/xiangqi/setup.js';
import { applyMove, checkMove, isInCheck, legalMoves, outcomeFor } from '../../src/xiangqi/rules.js';

// 明子: [sq, color, type]；暗子: [sq, color, trueType, positionType]
type Spec = [string, Color, PieceType] | [string, Color, PieceType, PieceType];
function mk(specs: Spec[]): XBoard {
  return boardFromView(
    specs.map((s) =>
      s.length === 3
        ? { at: s[0], color: s[1], covered: false, type: s[2], positionType: null }
        : { at: s[0], color: s[1], covered: true, type: s[2], positionType: s[3] },
    ),
  );
}
const std: Layout = { red: [...POSITION_TYPES], black: [...POSITION_TYPES] };
// 打乱身份：每个位置类型的真实身份都与位置类型不同，证明走法只看位置类型
const shifted: Layout = {
  red: ['pawn', 'pawn', 'pawn', 'pawn', 'pawn', 'rook', 'rook', 'horse', 'horse', 'elephant', 'elephant', 'advisor', 'advisor', 'cannon', 'cannon'],
  black: ['cannon', 'cannon', 'pawn', 'pawn', 'pawn', 'pawn', 'pawn', 'advisor', 'advisor', 'elephant', 'rook', 'rook', 'horse', 'horse', 'elephant'],
};
const ok = { ok: true };
const bad = (reason: string) => ({ ok: false, reason });

describe('xiangqi first move by position type', () => {
  for (const [name, layout] of [['standard', std], ['shuffled', shifted]] as const) {
    describe(`${name} layout`, () => {
      const b = initialBoard(layout);
      it('horse square', () => {
        expect(checkMove(b, 'red', 'b0', 'c2')).toEqual(ok);
        expect(checkMove(b, 'red', 'b0', 'a2')).toEqual(ok);
        expect(checkMove(b, 'red', 'b0', 'd1')).toEqual(bad('pattern')); // 蹩马腿 c0
        expect(checkMove(b, 'red', 'b0', 'b1')).toEqual(bad('pattern'));
        expect(checkMove(b, 'black', 'h9', 'g7')).toEqual(ok);
      });
      it('cannon square', () => {
        expect(checkMove(b, 'red', 'b2', 'b9')).toEqual(ok); // 隔 b7 打 b9
        expect(checkMove(b, 'red', 'b2', 'b6')).toEqual(ok);
        expect(checkMove(b, 'red', 'b2', 'e2')).toEqual(ok);
        expect(checkMove(b, 'red', 'b2', 'b8')).toEqual(bad('blocked'));
        expect(checkMove(b, 'red', 'b2', 'b7')).toEqual(bad('pattern')); // 无炮架
        expect(checkMove(b, 'red', 'b2', 'c3')).toEqual(bad('own-piece-at-target'));
        expect(checkMove(b, 'red', 'b2', 'c4')).toEqual(bad('pattern'));
        expect(checkMove(b, 'red', 'b2', 'b0')).toEqual(bad('own-piece-at-target'));
      });
      it('rook square', () => {
        expect(checkMove(b, 'red', 'a0', 'a1')).toEqual(ok);
        expect(checkMove(b, 'red', 'a0', 'a2')).toEqual(ok);
        expect(checkMove(b, 'red', 'a0', 'a4')).toEqual(bad('blocked'));
        expect(checkMove(b, 'red', 'a0', 'b1')).toEqual(bad('pattern'));
        expect(checkMove(b, 'red', 'a0', 'a3')).toEqual(bad('own-piece-at-target'));
      });
      it('elephant square', () => {
        expect(checkMove(b, 'red', 'c0', 'a2')).toEqual(ok);
        expect(checkMove(b, 'red', 'c0', 'e2')).toEqual(ok);
        expect(checkMove(b, 'red', 'c0', 'd1')).toEqual(bad('pattern'));
        const blocked = cloneBoard(b);
        blocked[sqIndex('d1')] = { color: 'black', covered: false, type: 'horse', positionType: null };
        expect(checkMove(blocked, 'red', 'c0', 'e2')).toEqual(bad('pattern')); // 塞象眼
      });
      it('advisor square', () => {
        expect(checkMove(b, 'red', 'd0', 'e1')).toEqual(ok);
        expect(checkMove(b, 'red', 'd0', 'd1')).toEqual(bad('pattern'));
        expect(checkMove(b, 'red', 'd0', 'e2')).toEqual(bad('pattern'));
        expect(checkMove(b, 'black', 'f9', 'e8')).toEqual(ok);
      });
      it('pawn square', () => {
        expect(checkMove(b, 'red', 'a3', 'a4')).toEqual(ok);
        expect(checkMove(b, 'red', 'e3', 'e4')).toEqual(ok);
        expect(checkMove(b, 'red', 'a3', 'b3')).toEqual(bad('pattern'));
        expect(checkMove(b, 'red', 'c3', 'c2')).toEqual(bad('pattern'));
        expect(checkMove(b, 'red', 'a3', 'a5')).toEqual(bad('pattern'));
        expect(checkMove(b, 'black', 'a6', 'a5')).toEqual(ok);
        expect(checkMove(b, 'black', 'a6', 'b6')).toEqual(bad('pattern'));
      });
      it('ownership / no-piece', () => {
        expect(checkMove(b, 'red', 'e5', 'e4')).toEqual(bad('no-piece'));
        expect(checkMove(b, 'red', 'zz', 'e4')).toEqual(bad('no-piece'));
        expect(checkMove(b, 'red', 'a6', 'a5')).toEqual(bad('not-own-piece'));
        expect(checkMove(b, 'red', 'a0', 'a0')).toEqual(bad('own-piece-at-target'));
      });
      it('initial legal move count is the standard 44: a covered advisor moves like a normal advisor (inside the palace)', () => {
        expect(legalMoves(b, 'red')).toHaveLength(44);
        expect(legalMoves(b, 'black')).toHaveLength(44);
        expect(checkMove(b, 'red', 'd0', 'c1')).toEqual(bad('pattern'));
        expect(checkMove(b, 'black', 'f9', 'g8')).toEqual(bad('pattern'));
        expect(legalMoves(b, 'red')).toContainEqual({ from: 'd0', to: 'e1' });
        expect(legalMoves(publicBoard(b), 'red')).toEqual(legalMoves(b, 'red'));
      });
    });
  }
});

describe('xiangqi reveal and capture', () => {
  it('moving a covered piece reveals its true type, which then governs movement', () => {
    const layout: Layout = { red: [...POSITION_TYPES], black: [...POSITION_TYPES] };
    layout.red[0] = 'cannon'; // a0
    layout.red[8] = 'rook'; // b2 真身是车
    const b0 = initialBoard(layout);
    expect(checkMove(b0, 'red', 'b2', 'b7')).toEqual(bad('pattern')); // 暗子按炮走
    const r = applyMove(b0, 'b2', 'b6');
    expect(r.revealed).toBe('rook');
    expect(r.captured).toBeNull();
    expect(r.moved).toEqual({ color: 'red', covered: false, type: 'rook', positionType: null });
    expect(r.board[sqIndex('b6')]).toEqual(r.moved);
    expect(r.board[sqIndex('b2')]).toBeNull();
    expect(b0[sqIndex('b2')]!.covered).toBe(true); // 原棋盘不变
    // 现在按车走：直接吃相邻子，横走多格
    expect(checkMove(r.board, 'red', 'b6', 'a6')).toEqual(ok);
    expect(checkMove(r.board, 'red', 'b6', 'b7')).toEqual(ok);
    expect(checkMove(r.board, 'red', 'b6', 'b8')).toEqual(bad('blocked'));
    const r2 = applyMove(r.board, 'b6', 'b5');
    expect(r2.revealed).toBeNull();
    expect(checkMove(r2.board, 'red', 'b5', 'h5')).toEqual(ok);
    expect(checkMove(r2.board, 'red', 'b5', 'i5')).toEqual(ok);
  });

  it('capturing a covered piece reports its true type', () => {
    const b = initialBoard(shifted);
    const r = applyMove(b, 'b2', 'b9');
    expect(r.revealed).toBe(shifted.red[8]);
    expect(r.captured).toEqual({ type: shifted.black[1], wasCovered: true });
    const r2 = applyMove(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['a4', 'red', 'rook'], ['a7', 'black', 'horse']]), 'a4', 'a7');
    expect(r2.captured).toEqual({ type: 'horse', wasCovered: false });
    expect(r2.revealed).toBeNull();
  });

  it('applyMove on a public board keeps moved covered piece uncovered with unknown type', () => {
    const pub = publicBoard(initialBoard(shifted));
    const r = applyMove(pub, 'b2', 'b9');
    expect(r.revealed).toBeNull();
    expect(r.moved.covered).toBe(false);
    expect(r.moved.type).toBeNull();
    expect(r.moved.positionType).toBe('cannon');
    expect(r.captured).toEqual({ type: 'horse', wasCovered: true }); // 未知身份时用位置类型
  });
});

describe('xiangqi uncovered elephant / advisor are not restricted (AC8)', () => {
  it('elephant crosses the river and keeps moving', () => {
    const b = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['a4', 'red', 'elephant']]);
    expect(checkMove(b, 'red', 'a4', 'c6')).toEqual(ok);
    const b2 = applyMove(b, 'a4', 'c6').board;
    expect(checkMove(b2, 'red', 'c6', 'e8')).toEqual(ok);
    expect(checkMove(b2, 'red', 'c6', 'a8')).toEqual(ok);
    expect(checkMove(b2, 'red', 'c6', 'c8')).toEqual(bad('pattern'));
    const b3 = applyMove(b2, 'c6', 'e8').board;
    expect(checkMove(b3, 'red', 'e8', 'g6')).toEqual(ok);
    // 塞象眼
    const blocked = cloneBoard(b2);
    blocked[sqIndex('d7')] = { color: 'black', covered: false, type: 'pawn', positionType: null };
    expect(checkMove(blocked, 'red', 'c6', 'e8')).toEqual(bad('pattern'));
    const blocked2 = cloneBoard(b);
    blocked2[sqIndex('b5')] = { color: 'red', covered: false, type: 'pawn', positionType: null };
    expect(checkMove(blocked2, 'red', 'a4', 'c6')).toEqual(bad('pattern'));
  });

  it('advisor leaves the palace and crosses the river', () => {
    const b = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e4', 'red', 'advisor']]);
    expect(checkMove(b, 'red', 'e4', 'd5')).toEqual(ok);
    const b2 = applyMove(b, 'e4', 'd5').board;
    expect(checkMove(b2, 'red', 'd5', 'c6')).toEqual(ok);
    expect(checkMove(b2, 'red', 'd5', 'c4')).toEqual(ok);
    expect(checkMove(b2, 'red', 'd5', 'd6')).toEqual(bad('pattern'));
    const b3 = applyMove(b2, 'd5', 'c6').board;
    expect(checkMove(b3, 'red', 'c6', 'b7')).toEqual(ok);
    // 黑士同样
    const bb = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['f8', 'black', 'advisor']]);
    expect(checkMove(bb, 'black', 'f8', 'g7')).toEqual(ok);
  });

  it('king stays in palace', () => {
    const b = mk([['d2', 'red', 'king'], ['e9', 'black', 'king']]);
    expect(checkMove(b, 'red', 'd2', 'c2')).toEqual(bad('pattern'));
    expect(checkMove(b, 'red', 'd2', 'd3')).toEqual(bad('pattern'));
    expect(checkMove(b, 'red', 'd2', 'd1')).toEqual(ok);
    expect(checkMove(b, 'red', 'd2', 'e1')).toEqual(bad('pattern'));
  });
});

describe('xiangqi pawns', () => {
  it('pawn on opponent half may move sideways but never backward', () => {
    const b = mk([['d0', 'red', 'king'], ['f9', 'black', 'king'], ['e5', 'red', 'pawn'], ['e4', 'red', 'pawn'], ['c4', 'black', 'pawn'], ['c5', 'black', 'pawn'], ['a9', 'red', 'pawn']]);
    expect(checkMove(b, 'red', 'e5', 'd5')).toEqual(ok);
    expect(checkMove(b, 'red', 'e5', 'f5')).toEqual(ok);
    expect(checkMove(b, 'red', 'e5', 'e6')).toEqual(ok);
    expect(checkMove(b, 'red', 'e4', 'd4')).toEqual(bad('pattern'));
    expect(checkMove(b, 'red', 'e4', 'e3')).toEqual(bad('pattern'));
    expect(checkMove(b, 'black', 'c4', 'b4')).toEqual(ok);
    expect(checkMove(b, 'black', 'c4', 'c3')).toEqual(ok);
    expect(checkMove(b, 'black', 'c4', 'c5')).toEqual(bad('own-piece-at-target'));
    expect(checkMove(b, 'black', 'c5', 'b5')).toEqual(bad('pattern'));
    expect(checkMove(b, 'black', 'c5', 'c6')).toEqual(bad('pattern'));
    // 底线兵只能横走
    expect(checkMove(b, 'red', 'a9', 'b9')).toEqual(ok);
    expect(checkMove(b, 'red', 'a9', 'a8')).toEqual(bad('pattern'));
  });
});

describe('xiangqi check rules', () => {
  it('detects check from rook, cannon, horse', () => {
    expect(isInCheck(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e5', 'black', 'rook']]), 'red')).toBe(true);
    expect(isInCheck(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e5', 'black', 'cannon']]), 'red')).toBe(false);
    expect(isInCheck(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e5', 'black', 'cannon'], ['e3', 'red', 'pawn']]), 'red')).toBe(true);
    expect(isInCheck(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['f2', 'black', 'horse']]), 'red')).toBe(true);
    expect(isInCheck(mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['f2', 'black', 'horse'], ['f1', 'red', 'pawn']]), 'red')).toBe(false);
    expect(isInCheck(mk([['e1', 'red', 'king'], ['d9', 'black', 'king'], ['e2', 'black', 'pawn']]), 'red')).toBe(true);
    expect(isInCheck(mk([['e1', 'red', 'king'], ['d9', 'black', 'king'], ['e0', 'black', 'pawn']]), 'red')).toBe(false);
    // 对脸视为被将
    expect(isInCheck(mk([['e0', 'red', 'king'], ['e9', 'black', 'king']]), 'red')).toBe(true);
  });

  it('covered opponent pieces attack as their position type, not their true type', () => {
    // 真身是兵、位置类型是炮：隔 e3 打帅
    const b = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e3', 'red', 'pawn'], ['e7', 'black', 'pawn', 'cannon']]);
    expect(isInCheck(b, 'red')).toBe(true);
    expect(checkMove(b, 'red', 'e3', 'e4')).toEqual(bad('self-check'));
    expect(checkMove(b, 'red', 'e0', 'f0')).toEqual(ok);
    expect(checkMove(b, 'red', 'e0', 'd0')).toEqual(bad('kings-facing'));
    // 真身是车、位置类型是兵：不构成将军
    const b2 = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e5', 'black', 'rook', 'pawn']]);
    expect(isInCheck(b2, 'red')).toBe(false);
    expect(isInCheck(publicBoard(b2), 'red')).toBe(false);
  });

  it('rejects self-check', () => {
    const b = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['e1', 'red', 'rook'], ['e5', 'black', 'rook']]);
    expect(isInCheck(b, 'red')).toBe(false);
    expect(checkMove(b, 'red', 'e1', 'a1')).toEqual(bad('self-check'));
    expect(checkMove(b, 'red', 'e1', 'e3')).toEqual(ok);
    expect(checkMove(b, 'red', 'e1', 'e5')).toEqual(ok);
    expect(checkMove(b, 'red', 'e0', 'f0')).toEqual(ok);
    // 王走到被攻击格
    const b2 = mk([['e0', 'red', 'king'], ['d9', 'black', 'king'], ['f5', 'black', 'rook']]);
    expect(checkMove(b2, 'red', 'e0', 'f0')).toEqual(bad('self-check'));
    expect(legalMoves(b2, 'red').every((m) => m.to !== 'f0' && m.to !== 'f1')).toBe(true);
  });

  it('rejects kings facing, and prefers kings-facing over self-check', () => {
    const b = mk([['d0', 'red', 'king'], ['e9', 'black', 'king']]);
    expect(checkMove(b, 'red', 'd0', 'e0')).toEqual(bad('kings-facing'));
    expect(checkMove(b, 'red', 'd0', 'd1')).toEqual(ok);
    // 车离开中线：既对脸又被马将军 -> kings-facing
    const b2 = mk([['e0', 'red', 'king'], ['e9', 'black', 'king'], ['e5', 'red', 'rook'], ['f2', 'black', 'horse']]);
    expect(checkMove(b2, 'red', 'e5', 'a5')).toEqual(bad('kings-facing'));
    expect(checkMove(b2, 'red', 'e5', 'e6')).toEqual(bad('self-check'));
    expect(checkMove(b2, 'red', 'e0', 'd0')).toEqual(ok);
  });

  it('detects checkmate', () => {
    const b = mk([['d0', 'red', 'king'], ['e9', 'black', 'king'], ['b9', 'red', 'rook'], ['a8', 'red', 'rook']]);
    expect(isInCheck(b, 'black')).toBe(true);
    expect(legalMoves(b, 'black')).toEqual([]);
    expect(outcomeFor(b, 'black')).toBe('checkmate');
    expect(outcomeFor(b, 'red')).toBeNull();
  });

  it('detects stalemate', () => {
    const b = mk([['d0', 'red', 'king'], ['e9', 'black', 'king'], ['a8', 'red', 'rook'], ['f1', 'red', 'rook']]);
    expect(isInCheck(b, 'black')).toBe(false);
    expect(outcomeFor(b, 'black')).toBe('stalemate');
  });

  it('legalMoves agrees with checkMove on random play', () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    let b = initialBoard({ red: [...shifted.red], black: [...std.black] });
    let color: Color = 'red';
    const squares: string[] = [];
    for (let r = 0; r < 10; r++) for (const f of 'abcdefghi') squares.push(f + r);
    for (let ply = 0; ply < 60; ply++) {
      const moves = legalMoves(b, color);
      const set = new Set(moves.map((m) => m.from + m.to));
      for (const from of squares) {
        if (b[sqIndex(from)]?.color !== color) continue;
        for (const to of squares) expect(checkMove(b, color, from, to).ok).toBe(set.has(from + to));
      }
      if (moves.length === 0) break;
      const m = moves[rnd(moves.length)];
      b = applyMove(b, m.from, m.to).board;
      color = color === 'red' ? 'black' : 'red';
    }
  });
});
