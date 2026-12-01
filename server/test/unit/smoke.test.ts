import { describe, it, expect } from 'vitest';
import { XIANGQI_COVER_SQUARES_RED } from '../../src/contract.js';
describe('contract', () => { it('has 15 cover squares', () => { expect(XIANGQI_COVER_SQUARES_RED).toHaveLength(15); }); });
