import { describe, expect, it } from 'vitest';
import {
  BIZWORD_PUZZLES,
  bizWord,
  cancelMatch,
  createMatch,
  dailyPuzzle,
  dayKey,
  evaluateGuess,
  getGame,
  keyboardMarks,
  matchResult,
  practicePuzzle,
  puzzlesForRegion,
  startMatch,
  submitTurn,
  validateEmail,
  validatePassword,
  validatePhone,
  validateUsername,
  type BizWordPuzzle,
} from '../src/index';

const puzzle: BizWordPuzzle = {
  id: 't-1', gameType: 'bizword', answer: 'ASSET', regions: ['GLOBAL'], sector: 'Finance',
  difficulty: 'easy', hints: ['Balance sheet', 'Owned value'], fact: 'A fact.',
};

describe('evaluateGuess', () => {
  it('marks exact, present and absent letters', () => {
    expect(evaluateGuess('ASSET', 'ASSET')).toEqual(Array(5).fill('correct'));
    expect(evaluateGuess('TEASE', 'ASSET')).toEqual(['present', 'present', 'present', 'present', 'absent']);
  });

  it('does not over-count repeated letters', () => {
    // Answer has one O, matched exactly, so the other O is absent.
    expect(evaluateGuess('BOOKS', 'BROKE')).toEqual(['correct', 'absent', 'correct', 'correct', 'absent']);
    // Exact match claims the letter before an earlier "present".
    expect(evaluateGuess('LEVEL', 'HELLO')).toEqual(['present', 'correct', 'absent', 'absent', 'present']);
  });

  it('keyboard keeps the best mark per letter', () => {
    const marks = keyboardMarks([
      { word: 'TEASE', marks: evaluateGuess('TEASE', 'ASSET') },
      { word: 'ASSET', marks: evaluateGuess('ASSET', 'ASSET') },
    ]);
    expect(marks.A).toBe('correct');
    expect(marks.T).toBe('correct');
  });
});

describe('BizWord plugin', () => {
  it('is registered', () => {
    expect(getGame('bizword')).toBe(bizWord);
  });

  it('plays a winning round and scores it', () => {
    let s = bizWord.start(puzzle, 0);
    const r1 = bizWord.applyMove(s, puzzle, { type: 'guess', word: 'tease' }, 10_000);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    s = r1.state;
    s = bizWord.useHint(s, puzzle).state;
    const r2 = bizWord.applyMove(s, puzzle, { type: 'guess', word: 'ASSET' }, 30_000);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.state.status).toBe('won');
    // 2 guesses of 6 -> 5 tries left * 10 * easy(1) = 50, +10 fast, -5 hint
    expect(bizWord.score(r2.state, puzzle)).toEqual({ base: 50, speedBonus: 10, hintPenalty: 5, total: 55 });
  });

  it('rejects bad guesses without using a try', () => {
    const s = bizWord.start(puzzle, 0);
    expect(bizWord.applyMove(s, puzzle, { type: 'guess', word: 'ABC' }, 0)).toEqual({ ok: false, error: 'Enter 5 letters' });
    expect(bizWord.applyMove(s, puzzle, { type: 'guess', word: 'AB1DE' }, 0)).toMatchObject({ ok: false });
  });

  it('loses after the last guess and scores zero', () => {
    let s = bizWord.start(puzzle, 0);
    for (const w of ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE', 'FFFFF']) {
      const r = bizWord.applyMove(s, puzzle, { type: 'guess', word: w }, 1);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    expect(s.status).toBe('lost');
    expect(bizWord.score(s, puzzle).total).toBe(0);
    expect(bizWord.applyMove(s, puzzle, { type: 'guess', word: 'ASSET' }, 2).ok).toBe(false);
  });

  it('runs out of hints gracefully', () => {
    let s = bizWord.start(puzzle, 0);
    s = bizWord.useHint(s, puzzle).state;
    s = bizWord.useHint(s, puzzle).state;
    expect(bizWord.useHint(s, puzzle).hint).toBeNull();
  });
});

describe('puzzle bank and selection', () => {
  it('every puzzle is valid and unique', () => {
    const errs = BIZWORD_PUZZLES.flatMap((p) => bizWord.validatePuzzle(p));
    expect(errs).toEqual([]);
    expect(new Set(BIZWORD_PUZZLES.map((p) => p.id)).size).toBe(BIZWORD_PUZZLES.length);
  });

  it('daily puzzle is the same for everyone in a region on a day', () => {
    const d = new Date('2027-01-04T05:00:00Z');
    expect(dailyPuzzle(BIZWORD_PUZZLES, 'AU', d).id).toBe(dailyPuzzle(BIZWORD_PUZZLES, 'AU', d).id);
    const pool = puzzlesForRegion(BIZWORD_PUZZLES, 'IN').map((p) => p.id);
    expect(pool).toContain(dailyPuzzle(BIZWORD_PUZZLES, 'IN', d).id);
    expect(pool.some((id) => id.startsWith('bw-au'))).toBe(false);
  });

  it('day changes at local midnight for each region', () => {
    // 20:00 UTC on 3 Jan is already 4 Jan in Sydney, still 3 Jan in London.
    const d = new Date('2027-01-03T20:00:00Z');
    expect(dayKey(d, 'AU')).toBe('2027-01-04');
    expect(dayKey(d, 'GB')).toBe('2027-01-03');
    expect(dayKey(d, 'IN')).toBe('2027-01-04');
    expect(dayKey(d, 'US')).toBe('2027-01-03');
  });

  it('practice avoids played puzzles', () => {
    const pool = puzzlesForRegion(BIZWORD_PUZZLES, 'GB');
    const played = new Set(pool.slice(1).map((p) => p.id));
    expect(practicePuzzle(BIZWORD_PUZZLES, 'GB', played).id).toBe(pool[0]!.id);
  });
});

describe('matches', () => {
  const players = [{ id: 'a', name: 'Asha' }, { id: 'b', name: 'Ben' }];

  it('runs turns and picks a winner', () => {
    let m = startMatch(createMatch({ id: 'm', gameType: 'bizword', puzzleId: 'p', mode: 'compete', players, now: 0 }));
    expect(() => submitTurn(m, 'b', 10)).toThrow();
    m = submitTurn(m, 'a', 40);
    m = submitTurn(m, 'b', 55);
    expect(m.status).toBe('finished');
    expect(matchResult(m)).toEqual({ winnerIds: ['b'], teamPoints: 95 });
  });

  it('nobody wins when nobody scores', () => {
    let m = startMatch(createMatch({ id: 'm', gameType: 'bizword', puzzleId: 'p', mode: 'compete', players, now: 0 }));
    m = submitTurn(submitTurn(m, 'a', 0), 'b', 0);
    expect(matchResult(m)?.winnerIds).toEqual([]);
  });

  it('collaborate mode shares the total', () => {
    let m = startMatch(createMatch({ id: 'm', gameType: 'bizword', puzzleId: 'p', mode: 'collaborate', players, now: 0 }));
    m = submitTurn(submitTurn(m, 'a', 20), 'b', 30);
    expect(matchResult(m)).toEqual({ winnerIds: ['a', 'b'], teamPoints: 50 });
  });

  it('can be cancelled mid-way, then nothing more happens', () => {
    let m = startMatch(createMatch({ id: 'm', gameType: 'bizword', puzzleId: 'p', mode: 'compete', players, now: 0 }));
    m = cancelMatch(m, 'b');
    expect(m.status).toBe('cancelled');
    expect(matchResult(m)).toBeNull();
    expect(() => submitTurn(m, 'a', 10)).toThrow();
  });

  it('needs 2 to 4 distinct players', () => {
    expect(() => createMatch({ id: 'm', gameType: 'bizword', puzzleId: 'p', mode: 'compete', players: [players[0]!], now: 0 })).toThrow();
  });
});

describe('profile rules', () => {
  it('blocks offensive usernames including leetspeak', () => {
    expect(validateUsername('market_whiz')).toBeNull();
    expect(validateUsername('Sh1tLord')).not.toBeNull();
    expect(validateUsername('f_u_c_k')).not.toBeNull();
    expect(validateUsername('ab')).not.toBeNull();
    expect(validateUsername('Essex_trader')).toBeNull();
  });

  it('validates email, password and phone', () => {
    expect(validateEmail('kiran@example.com')).toBeNull();
    expect(validateEmail('nope')).not.toBeNull();
    expect(validatePassword('short')).not.toBeNull();
    expect(validatePassword('longenough1')).toBeNull();
    expect(validatePhone('+61 412 345 678')).toBeNull();
    expect(validatePhone('0412345678')).not.toBeNull();
  });
});
