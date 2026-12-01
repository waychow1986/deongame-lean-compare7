import type { PokerView } from '../server/src/contract';
import { expect, setDeck, deck, type Player } from './helpers';

// 小盲（单挑时即庄家）拿 AA，大盲拿 7-2；公共牌 9h Jc 4d Kc Qs
export const AA_SB = deck(['Ah', '7c', 'Ad', '2d', '3s', '9h', 'Jc', '4d', '5s', 'Kc', '6h', 'Qs']);

/** A 开德州房（1 号座），设好牌序；B 经界面加入并入座 2 号座。返回小盲 / 大盲玩家。 */
export async function headsUp(a: Player, b: Player, cards?: string[]) {
  const room = await a.createRoom('poker');
  if (cards) await setDeck(a, room.id, cards);
  await a.page.goto(`/poker/${room.id}`);
  await b.page.goto('/lobby');
  await b.page.getByRole('tab', { name: '德州扑克' }).click();
  await b.page.getByRole('button', { name: `加入 ${room.name}` }).click();
  await expect(b.page).toHaveURL(/\/poker\//);
  await expect(b.page.getByRole('status', { name: '桌上筹码' })).toHaveText('未入座');
  await b.page.getByRole('button', { name: '入座 2 号座' }).click();
  const dlg = b.page.getByRole('dialog', { name: '入座' });
  await expect(dlg).toContainText('将带入 1000 筹码');
  await dlg.getByRole('button', { name: /确认入座/ }).click();
  await expect(b.page.getByRole('status', { name: '桌上筹码' })).not.toHaveText('未入座');
  const v = await a.pk(room.id);
  expect(v.stage).toBe('preflop');
  const sb = v.seats.find((s) => s.isSmallBlind)!.seat === 1 ? a : b;
  return { roomId: room.id, sb, bb: sb === a ? b : a };
}

export const act = (p: Player, roomId: string, type: string, amount?: number) =>
  p.api<PokerView>('POST', `/api/rooms/${roomId}/poker/action`, { type, amount });

