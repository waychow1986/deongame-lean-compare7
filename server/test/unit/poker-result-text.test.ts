import { describe, it, expect } from 'vitest';
import { describeHandResult, type ResultPot } from '../../src/poker/result-text.js';

const w = (username: string, amount: number, handName: string | null = null) => ({ seat: 0, username, amount, handName });

describe('describeHandResult (LF-016 verify feedback)', () => {
  it('single winner of the only pot', () => {
    expect(describeHandResult([{ kind: 'main', amount: 100, winners: [w('A', 100, '一对 A')] }])).toBe('A 以「一对 A」赢得底池 100');
    expect(describeHandResult([{ kind: 'main', amount: 15, winners: [w('A', 15)] }])).toBe('A 赢得底池 15');
  });

  it('a real split of the only pot', () => {
    expect(describeHandResult([{ kind: 'main', amount: 20, winners: [w('A', 10, '同花'), w('B', 10, '同花')] }])).toBe('平分底池：A 10（同花）、B 10（同花）');
  });

  it('main pot + side pot + uncalled refund are not called a split', () => {
    const pots: ResultPot[] = [
      { kind: 'main', amount: 2970, winners: [w('A', 2970, '四条 A')] },
      { kind: 'side', amount: 20, winners: [w('C', 20, '葫芦 7 带 A')] },
      { kind: 'refund', amount: 10, winners: [w('B', 10, '两对 A、K')] },
    ];
    const text = describeHandResult(pots);
    expect(text).not.toContain('平分');
    expect(text).toBe('主池 2,970：A 以「四条 A」赢得；边池1 20：C 以「葫芦 7 带 A」赢得；退回 B 未被跟注的 10');
  });

  it('several side pots are numbered; a split inside one pot is shown for that pot only', () => {
    const pots: ResultPot[] = [
      { kind: 'main', amount: 300, winners: [w('A', 300, '一对 A')] },
      { kind: 'side', amount: 400, winners: [w('B', 200, '顺子'), w('C', 200, '顺子')] },
      { kind: 'side', amount: 100, winners: [w('D', 100, '一对 2')] },
    ];
    expect(describeHandResult(pots)).toBe('主池 300：A 以「一对 A」赢得；边池1 400：B 200、C 200 平分（顺子）；边池2 100：D 以「一对 2」赢得');
  });

  it('only a refund besides one pot (everyone folded to a bet) reads as a plain win', () => {
    expect(describeHandResult([{ kind: 'main', amount: 20, winners: [w('A', 20)] }, { kind: 'refund', amount: 40, winners: [w('A', 40)] }])).toBe(
      'A 赢得底池 20；退回 A 未被跟注的 40',
    );
  });
});
