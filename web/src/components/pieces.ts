import type { Color, PieceType } from '../../../server/src/contract';

// 棋盘显示用字（黑方用传统字形，与原型一致）
const GLYPH_R: Record<PieceType, string> = { rook: '车', horse: '马', elephant: '相', advisor: '仕', king: '帅', cannon: '炮', pawn: '兵' };
const GLYPH_B: Record<PieceType, string> = { rook: '車', horse: '馬', elephant: '象', advisor: '士', king: '将', cannon: '砲', pawn: '卒' };
// 可访问名称与文字说明用字（简体）
const NAME_R = GLYPH_R;
const NAME_B: Record<PieceType, string> = { rook: '车', horse: '马', elephant: '象', advisor: '士', king: '将', cannon: '炮', pawn: '卒' };

export const glyph = (c: Color, t: PieceType) => (c === 'red' ? GLYPH_R : GLYPH_B)[t];
export const pieceName = (c: Color, t: PieceType) => (c === 'red' ? NAME_R : NAME_B)[t];
export const colorName = (c: Color) => (c === 'red' ? '红' : '黑');
/** 位置类型的称呼（提示用）：兵卒位称“兵卒”。 */
export const typeWord = (c: Color, t: PieceType) => (t === 'pawn' ? '兵卒' : pieceName(c, t));
