// 接口契约（编码计划第 6 节）。前端与测试从这里引用类型。

export type Game = 'xiangqi' | 'poker';
export type RoomKind = 'online' | 'computer';
export type Color = 'red' | 'black';
export type PieceType = 'king' | 'advisor' | 'elephant' | 'horse' | 'rook' | 'cannon' | 'pawn';

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'USERNAME_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHENTICATED'
  | 'ALREADY_IN_ROOM'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NOT_IN_ROOM'
  | 'INVALID_STATE'
  | 'NOT_YOUR_TURN'
  | 'ILLEGAL_MOVE'
  | 'DRAW_LIMIT'
  | 'NOT_ALLOWED_VS_COMPUTER'
  | 'SEAT_TAKEN'
  | 'ALREADY_SEATED'
  | 'ILLEGAL_ACTION'
  | 'TEST_HOOKS_DISABLED';

export type ErrorBody = { error: { code: ErrorCode; message: string; details: Record<string, unknown> } };

export type CurrentRoom = { id: string; game: Game; kind: RoomKind; name: string };

export type Me = {
  id: number;
  username: string;
  score: number;
  chipBalance: number;
  rank: number;
  currentRoom: CurrentRoom | null;
};

export type LeaderRow = { rank: number; username: string; score: number };
export type Leaderboard = { top: LeaderRow[]; me: LeaderRow };

export type RoomStatus = 'waiting' | 'ready' | 'playing' | 'ended' | 'poker-waiting' | 'poker-playing' | 'full';

export type RoomSummary = {
  id: string;
  game: Game;
  kind: RoomKind;
  name: string;
  host: { username: string; score: number };
  players: number;
  capacity: 2 | 9;
  status: RoomStatus;
  joinable: boolean;
  createdAt: number;
};

export type IllegalMoveReason =
  | 'not-own-piece'
  | 'no-piece'
  | 'pattern'
  | 'blocked'
  | 'self-check'
  | 'kings-facing'
  | 'own-piece-at-target';

export type CapturedPiece = { type: PieceType; wasCovered: boolean };

export type XiangqiResultReason = 'checkmate' | 'stalemate' | 'resign' | 'timeout' | 'disconnect' | 'draw-agreed';

export type XiangqiView = {
  roomId: string;
  game: 'xiangqi';
  kind: RoomKind;
  name: string;
  version: number;
  serverNow: number;
  status: 'waiting' | 'ready' | 'playing' | 'ended';
  me: { color: Color | null; drawOffersLeft: number };
  players: Array<{
    username: string;
    isComputer: boolean;
    score: number | null;
    color: Color | null;
    ready: boolean;
    connected: boolean;
    disconnectDeadline: number | null;
  }>;
  board: Array<{ at: string; color: Color; covered: boolean; type: PieceType | null; positionType: PieceType | null }>;
  turn: Color | null;
  turnDeadline: number | null;
  inCheck: Color | null;
  legalMoves: Array<{ from: string; to: string }>;
  captured: { red: CapturedPiece[]; black: CapturedPiece[] };
  moves: Array<{
    n: number;
    color: Color;
    from: string;
    to: string;
    piece: PieceType;
    revealed: PieceType | null;
    captured: CapturedPiece | null;
  }>;
  drawOffer: { from: Color; deadline: number } | null;
  lastDrawRejectedBy: Color | null;
  result: null | {
    winner: Color | null;
    reason: XiangqiResultReason;
    scoreChanges: Array<{ username: string; before: number; after: number }>;
  };
};

export type Card = string; // 点数 2-9TJQKA + 花色 shdc，如 "As"、"Td"

export type PokerActionType = 'fold' | 'check' | 'call' | 'raise' | 'allin';
export type PokerSeatStatus = 'empty' | 'sitting-out-until-next-hand' | 'active' | 'folded' | 'all-in' | 'waiting';
export type PokerStage = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'between-hands';
export type PokerIllegalReason = 'cannot-check' | 'nothing-to-call' | 'raise-too-small' | 'raise-exceeds-stack' | 'betting-closed';

export type PokerLogKind = 'action' | 'auto-check' | 'auto-fold' | 'blind' | 'stage' | 'win' | 'refill' | 'join' | 'leave';

export type PokerView = {
  roomId: string;
  game: 'poker';
  name: string;
  version: number;
  serverNow: number;
  smallBlind: 5;
  bigBlind: 10;
  actionSeconds: 30;
  handNo: number;
  stage: PokerStage;
  seats: Array<{
    seat: number;
    username: string | null;
    stack: number;
    bet: number;
    status: PokerSeatStatus;
    connected: boolean;
    isDealer: boolean;
    isSmallBlind: boolean;
    isBigBlind: boolean;
    holeCards: [Card, Card] | null;
    handName: string | null;
    lastAction: { type: PokerActionType | 'blind'; amount: number; auto: boolean } | null;
  }>;
  board: Card[];
  pots: Array<{ amount: number; eligibleSeats: number[] }>;
  totalPot: number;
  toActSeat: number | null;
  actDeadline: number | null;
  me: {
    seat: number | null;
    stack: number | null;
    chipBalance: number;
    options: null | { canCheck: boolean; callAmount: number; minRaiseTo: number; maxRaiseTo: number; allInAmount: number };
  };
  log: Array<{
    at: number;
    handNo: number;
    kind: PokerLogKind;
    seat: number | null;
    username: string | null;
    amount: number | null;
    text: string;
  }>;
  lastResult: null | {
    handNo: number;
    winners: Array<{ seat: number; username: string; amount: number; handName: string | null }>;
    /** 逐个底池的归属（只增字段，LF-016）：main 主池、side 边池、refund 无人跟注而退回的部分 */
    pots: Array<{ kind: 'main' | 'side' | 'refund'; amount: number; winners: Array<{ seat: number; username: string; amount: number; handName: string | null }> }>;
    myDelta: number | null;
    balanceBefore: number | null;
    balanceAfter: number | null;
    refillNextHand: boolean;
    nextHandAt: number | null;
  };
};

export type RoomView = XiangqiView | PokerView;

export type WsClientMessage =
  | { type: 'subscribe'; channel: 'lobby'; game: Game }
  | { type: 'subscribe'; channel: 'room'; roomId: string };

export type WsServerMessage =
  | { type: 'lobby'; game: Game; rooms: RoomSummary[] }
  | { type: 'room'; state: RoomView }
  | { type: 'me'; me: Me }
  | { type: 'room-closed'; roomId: string; reason: 'dissolved' | 'closed' };

export const XIANGQI_COVER_SQUARES_RED = ['a0', 'b0', 'c0', 'd0', 'f0', 'g0', 'h0', 'i0', 'b2', 'h2', 'a3', 'c3', 'e3', 'g3', 'i3'] as const;
export const XIANGQI_COVER_SQUARES_BLACK = ['a9', 'b9', 'c9', 'd9', 'f9', 'g9', 'h9', 'i9', 'b7', 'h7', 'a6', 'c6', 'e6', 'g6', 'i6'] as const;
