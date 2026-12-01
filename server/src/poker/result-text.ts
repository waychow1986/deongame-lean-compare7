import type { PokerView } from '../contract.js';

export type ResultPot = NonNullable<PokerView['lastResult']>['pots'][number];

const fmt = (n: number) => n.toLocaleString('en-US');

/**
 * 一手结束后桌面中央的结果文字（LF-016）。逐个底池说明归属：
 * 只有一个底池时沿用“X 以「牌型」赢得底池 N / 平分底池：…”；有边池时分别写主池、边池；
 * 无人跟注而退回的部分单独写“退回”，不算赢、也不算平分。
 */
export function describeHandResult(pots: ResultPot[]): string {
  const won = pots.filter((p) => p.kind !== 'refund');
  const refunds = pots.filter((p) => p.kind === 'refund');
  const parts: string[] = [];
  if (won.length === 1) {
    const ws = won[0].winners;
    if (ws.length === 1) {
      const x = ws[0];
      parts.push(x.handName ? `${x.username} 以「${x.handName}」赢得底池 ${fmt(won[0].amount)}` : `${x.username} 赢得底池 ${fmt(won[0].amount)}`);
    } else {
      parts.push(`平分底池：${ws.map((x) => `${x.username} ${fmt(x.amount)}${x.handName ? `（${x.handName}）` : ''}`).join('、')}`);
    }
  } else {
    // 与桌面“底池”标签的编号一致：主池、边池1、边池2…
    let sideNo = 0;
    for (const p of won) {
      const label = p.kind === 'main' ? '主池' : `边池${++sideNo}`;
      const ws = p.winners;
      if (ws.length === 1) {
        const x = ws[0];
        parts.push(`${label} ${fmt(p.amount)}：${x.username}${x.handName ? ` 以「${x.handName}」` : ' '}赢得`);
      } else {
        const hand = ws[0].handName;
        parts.push(`${label} ${fmt(p.amount)}：${ws.map((x) => `${x.username} ${fmt(x.amount)}`).join('、')} 平分${hand ? `（${hand}）` : ''}`);
      }
    }
  }
  for (const r of refunds) for (const x of r.winners) parts.push(`退回 ${x.username} 未被跟注的 ${fmt(x.amount)}`);
  return parts.join('；');
}
