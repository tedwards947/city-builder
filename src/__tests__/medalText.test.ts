import { describe, it, expect } from 'vitest';
import { medalParts } from '../ui/medalText';

const en = (m: string) => m;
const marked = (parts: ReturnType<typeof medalParts>) => parts.filter((p) => p.medal).map((p) => `${p.text}:${p.medal}`);

describe('medalParts', () => {
  it('marks each day in turn and keeps the sentence whole', () => {
    const text = 'Day 1: gold · Day 2: silver · Day 3: gold';
    const parts = medalParts(text, ['gold', 'silver', 'gold'], en);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(marked(parts)).toEqual(['gold:gold', 'silver:silver', 'gold:gold']);
  });
  it('ignores case', () => {
    expect(marked(medalParts('Gold for the county fair', ['gold'], en))).toEqual(['Gold:gold']);
  });
  it('takes the word for "prize" with a Chinese or Japanese medal', () => {
    expect(marked(medalParts('县集市获金奖：+10', ['gold'], () => '金'))).toEqual(['金奖:gold']);
    expect(marked(medalParts('フェアは銀賞', ['silver'], () => '銀'))).toEqual(['銀賞:silver']);
  });
  it('leaves text without the word alone', () => {
    expect(medalParts('A fine fair', ['silver'], en)).toEqual([{ text: 'A fine fair' }]);
  });
});
