import type { ErrorCode } from './contract.js';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  USERNAME_TAKEN: 409,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  ALREADY_IN_ROOM: 409,
  ROOM_NOT_FOUND: 404,
  ROOM_FULL: 409,
  NOT_IN_ROOM: 403,
  INVALID_STATE: 409,
  NOT_YOUR_TURN: 409,
  ILLEGAL_MOVE: 422,
  DRAW_LIMIT: 409,
  NOT_ALLOWED_VS_COMPUTER: 409,
  SEAT_TAKEN: 409,
  ALREADY_SEATED: 409,
  ILLEGAL_ACTION: 422,
  TEST_HOOKS_DISABLED: 404,
};

const DEFAULT_MESSAGE: Partial<Record<ErrorCode, string>> = {
  INVALID_CREDENTIALS: '用户名或密码错误',
  UNAUTHENTICATED: '请先登录',
  ROOM_NOT_FOUND: '房间不存在或已解散',
  ROOM_FULL: '该房间刚刚满员，无法加入',
  NOT_IN_ROOM: '你不在这个房间中',
  NOT_YOUR_TURN: '还没轮到你',
  DRAW_LIMIT: '本局提和次数已用完',
  NOT_ALLOWED_VS_COMPUTER: '和电脑对局不能提和',
  SEAT_TAKEN: '这个座位已经有人了',
  ALREADY_SEATED: '你已经在座位上了',
  TEST_HOOKS_DISABLED: 'Not Found',
};

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message ?? DEFAULT_MESSAGE[code] ?? code);
    this.status = STATUS[code];
  }
  toBody() {
    return { error: { code: this.code, message: this.message, details: this.details } };
  }
}
