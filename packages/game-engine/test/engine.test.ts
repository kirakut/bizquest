import { describe, expect, it } from 'vitest';
import {
  BIZWORD_PUZZLES,
  GRID_PUZZLES,
  LOGO_PUZZLES,
  type Scope,
  countryScope,
  isLocal,
  QUIZ_QUESTIONS,
  cluesShown,
  fiftyFifty,
  gridMarks,
  gridSwap,
  logoGuess,
  quiz,
  shuffled,
  weave,
  bizWord,
  cancelMatch,
  createMatch,
  allHints,
  CATEGORIES,
  countMatching,
  countriesInScope,
  dailyPuzzle,
  dayKey,
  parseScopeKey,
  scopeKey,
  scopesForCountry,
  WORLD,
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
  type GridPuzzle,
} from '../src/index';

const puzzle: BizWordPuzzle = {
  id: 't-1', gameType: 'bizword', category: 'markets', answer: 'ASSET', regions: ['GLOBAL'], sector: 'Finance',
  difficulty: 'easy', hints: ['It sits on a balance sheet', 'Something of value that you own'], fact: 'A fact.',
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
    // 2 guesses of 6 -> 5 tries left * 10 * easy(1) = 50, +10 fast, -3 hint
    expect(bizWord.score(r2.state, puzzle)).toEqual({ base: 50, speedBonus: 10, hintPenalty: 3, total: 57 });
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

  it('offers more than 10 hints, written ones first, and never gives the word away', () => {
    const hints = allHints(puzzle);
    expect(hints.length).toBeGreaterThan(10);
    expect(hints.slice(0, 2)).toEqual(puzzle.hints);
    expect(hints).toContain('It starts with A');
    expect(hints).toContain('It ends with T');
    // ASSET: letters 2 and 3 revealed, letter 4 (E) stays hidden.
    expect(hints).toContain('Letter 3 is S');
    expect(hints.some((h) => h.startsWith('Letter 4'))).toBe(false);
  });

  it('refuses hints that only name a topic', () => {
    expect(bizWord.validatePuzzle({ ...puzzle, hints: ['Marketing'] }).join()).toMatch(/too short to help/);
  });

  it('runs out of hints gracefully', () => {
    let s = bizWord.start(puzzle, 0);
    for (let i = 0; i < allHints(puzzle).length; i++) s = bizWord.useHint(s, puzzle).state;
    expect(bizWord.useHint(s, puzzle).hint).toBeNull();
  });
});

describe('puzzle bank and selection', () => {
  it('every puzzle is valid and unique', () => {
    const errs = BIZWORD_PUZZLES.flatMap((p) => bizWord.validatePuzzle(p));
    expect(errs).toEqual([]);
    expect(new Set(BIZWORD_PUZZLES.map((p) => p.id)).size).toBe(BIZWORD_PUZZLES.length);
  });

  it('every puzzle has at least 10 hints', () => {
    for (const p of BIZWORD_PUZZLES) expect(allHints(p).length, p.id).toBeGreaterThanOrEqual(10);
  });

  it('daily puzzle is the same for everyone with the same region of interest on a day', () => {
    const india = { kind: 'country', code: 'IN' } as const;
    expect(dailyPuzzle(BIZWORD_PUZZLES, india, '2027-01-04').id).toBe(dailyPuzzle(BIZWORD_PUZZLES, india, '2027-01-04').id);
    const pool = puzzlesForRegion(BIZWORD_PUZZLES, 'IN').map((p) => p.id);
    expect(pool).toContain(dailyPuzzle(BIZWORD_PUZZLES, india, '2027-01-04').id);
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
    const uk = { kind: 'country', code: 'GB' } as const;
    const pool = puzzlesForRegion(BIZWORD_PUZZLES, 'GB');
    const played = new Set(pool.slice(1).map((p) => p.id));
    expect(practicePuzzle(BIZWORD_PUZZLES, uk, {}, played).puzzle.id).toBe(pool[0]!.id);
  });

  it('practice honours word length and difficulty', () => {
    for (const length of [5, 6, 7, 8]) {
      for (const difficulty of ['easy', 'medium', 'hard'] as const) {
        const pick = practicePuzzle(BIZWORD_PUZZLES, WORLD, { length, difficulty }, new Set());
        if (pick.exact) {
          expect(pick.puzzle.answer.length).toBe(length);
          expect(pick.puzzle.difficulty).toBe(difficulty);
        } else {
          // Falls back to the same length when that difficulty has nothing.
          expect(pick.puzzle.answer.length).toBe(length);
        }
      }
    }
    expect(countMatching(BIZWORD_PUZZLES, WORLD, { length: 8 })).toBeGreaterThan(5);
  });

  it('filters by category and sector', () => {
    const companies = practicePuzzle(BIZWORD_PUZZLES, WORLD, { category: 'companies' }, new Set());
    expect(companies.exact).toBe(true);
    expect(companies.puzzle.category).toBe('companies');
    const retail = practicePuzzle(BIZWORD_PUZZLES, WORLD, { sector: 'Retail', category: 'companies' }, new Set());
    expect(retail.puzzle.sector).toBe('Retail');
    for (const c of CATEGORIES) expect(countMatching(BIZWORD_PUZZLES, WORLD, { category: c.code }), c.code).toBeGreaterThan(5);
  });

  it('drops the narrowest choice first when nothing matches', () => {
    // No hard 8-letter company in India: keeps India, company and length, drops difficulty.
    const pick = practicePuzzle(BIZWORD_PUZZLES, { kind: 'country', code: 'IN' }, { length: 8, difficulty: 'hard', category: 'companies' }, new Set());
    expect(pick.exact).toBe(false);
    expect(pick.puzzle.category).toBe('companies');
    expect(pick.puzzle.answer.length).toBe(8);
  });

  it('every length has puzzles at every difficulty worldwide', () => {
    for (const length of [5, 6, 7, 8]) {
      for (const difficulty of ['easy', 'medium', 'hard'] as const) {
        expect(countMatching(BIZWORD_PUZZLES, WORLD, { length, difficulty }), `${length}/${difficulty}`).toBeGreaterThan(0);
      }
    }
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

describe('regions of interest', () => {
  it('widens from country to continent to business region to world', () => {
    const [country, continent, bizRegion, world] = scopesForCountry('AU');
    expect(countriesInScope(country!)).toEqual(['AU']);
    expect(countriesInScope(continent!)).toEqual(['AU']);
    expect(countriesInScope(bizRegion!).sort()).toEqual(['AU', 'IN']);
    expect(countriesInScope(world!).sort()).toEqual(['AU', 'GB', 'IN', 'US']);
  });

  it('wider scopes include more puzzles', () => {
    const au = countMatching(BIZWORD_PUZZLES, { kind: 'country', code: 'AU' }, {});
    const apac = countMatching(BIZWORD_PUZZLES, { kind: 'bizregion', code: 'APAC' }, {});
    expect(apac).toBeGreaterThan(au);
    expect(countMatching(BIZWORD_PUZZLES, WORLD, {})).toBe(BIZWORD_PUZZLES.length);
  });

  it('round-trips scope keys', () => {
    for (const s of scopesForCountry('IN')) expect(parseScopeKey(scopeKey(s))).toEqual(s);
    expect(parseScopeKey('country:XX')).toBeNull();
  });
});

describe('Business Quiz', () => {
  const p = QUIZ_QUESTIONS.find((x) => x.difficulty === 'medium')!;
  it('scores one try, with speed and 50:50', () => {
    let s = quiz.start(p, 0);
    s = quiz.useHint(s, p).state;
    expect(quiz.useHint(s, p).hint).toBeNull();
    const won = quiz.applyMove(s, p, { type: 'answer', option: p.answer }, 12_000);
    expect(won.ok && quiz.score(won.state, p).total).toBe(30 + 5 - 10);
    const lost = quiz.applyMove(s, p, { type: 'answer', option: p.options[1]! }, 1);
    expect(lost.ok && [lost.state.status, quiz.score(lost.state, p).total]).toEqual(['lost', 0]);
    expect(quiz.applyMove(s, p, { type: 'answer', option: 'Nope' }, 1).ok).toBe(false);
  });
  it('50:50 never removes the answer, and the shuffle spreads answers around', () => {
    const spots = [0, 0, 0, 0];
    for (const x of QUIZ_QUESTIONS) {
      expect(fiftyFifty(x)).toHaveLength(2);
      expect(fiftyFifty(x)).not.toContain(x.answer);
      spots[shuffled(x).indexOf(x.answer)]!++;
    }
    expect(Math.min(...spots)).toBeGreaterThan(4);
  });
});

describe('Logo Guess', () => {
  const p = LOGO_PUZZLES.find((x) => x.difficulty === 'easy')!;
  it('reveals a clue per wrong pick or hint, up to three', () => {
    let s = logoGuess.start(p, 0);
    expect(cluesShown(s)).toBe(1);
    s = logoGuess.useHint(s, p).state;
    const next = logoGuess.applyMove(s, p, { type: 'pick', option: p.options[1]! }, 1);
    if (!next.ok) throw new Error(next.error);
    expect(cluesShown(next.state)).toBe(3);
    expect(logoGuess.useHint(next.state, p).hint).toBeNull();
    expect(logoGuess.applyMove(next.state, p, { type: 'pick', option: p.options[1]! }, 1).ok).toBe(false);
    const won = logoGuess.applyMove(next.state, p, { type: 'pick', option: p.answer }, 16_000);
    expect(won.ok && logoGuess.score(won.state, p).total).toBe(20 + 5 - 5);
  });
});

describe('Grid Swap', () => {
  /** Puts at least one letter right per swap, two when possible. */
  function solve(p: GridPuzzle) {
    const goal = weave(p.words)!;
    let s = gridSwap.start(p, 0);
    while (s.status === 'playing') {
      const wrong = [...goal].map((_, i) => i).filter((i) => s.cells[i] !== goal[i]);
      const pairs = wrong.flatMap((a) => wrong.filter((b) => b !== a && s.cells[b] === goal[a]).map((b) => ({ a, b })));
      const { a, b } = pairs.find((x) => s.cells[x.a] === goal[x.b]) ?? pairs[0]!;
      const r = gridSwap.applyMove(s, p, { type: 'swap', a, b }, 1000);
      if (!r.ok) throw new Error(r.error);
      s = r.state;
    }
    return s;
  }
  it('every grid can be solved inside the swap limit', () => {
    for (const p of GRID_PUZZLES) expect(solve(p).status, p.id).toBe('won');
  });
  it('green letters and holes stay put, and hints point at a wrong cell', () => {
    const p = GRID_PUZZLES[0]!;
    const goal = weave(p.words)!;
    const s = gridSwap.start(p, 0);
    const right = [...goal].findIndex((c, i) => c !== '.' && s.cells[i] === c);
    const wrong = [...goal].findIndex((c, i) => s.cells[i] !== c);
    expect(gridSwap.applyMove(s, p, { type: 'swap', a: right, b: wrong }, 0).ok).toBe(false);
    expect(gridSwap.applyMove(s, p, { type: 'swap', a: 6, b: wrong }, 0).ok).toBe(false);
    expect(gridMarks(s.cells, p)[right]).toBe('correct');
    expect(gridMarks(goal, p).filter((m) => m === 'correct')).toHaveLength(21);
    expect(gridSwap.useHint(s, p).hint).toContain(`should be ${goal[wrong]}`);
  });
  it('rejects words that do not cross', () => {
    const p = GRID_PUZZLES[0]!;
    expect(gridSwap.validatePuzzle({ ...p, words: [...p.words].reverse() }).length).toBeGreaterThan(0);
  });
});

it('word length only narrows BizWord', () => {
  expect(countMatching(QUIZ_QUESTIONS, WORLD, { length: 5 })).toBe(countMatching(QUIZ_QUESTIONS, WORLD, {}));
  expect(countMatching(BIZWORD_PUZZLES, WORLD, { length: 5 })).toBeLessThan(countMatching(BIZWORD_PUZZLES, WORLD, {}));
});

describe('brands from the region only', () => {
  const local = (scope: Scope) => LOGO_PUZZLES.filter((p) => isLocal(p, scope));
  const names = (scope: Scope) => local(scope).map((p) => p.answer);

  it('keeps a country to its own brands', () => {
    expect(names(countryScope('AU'))).toContain('Bunnings');
    expect(names(countryScope('AU'))).not.toContain('Toyota');
    expect(countMatching(LOGO_PUZZLES, countryScope('AU'), { localOnly: true })).toBe(local(countryScope('AU')).length);
  });
  it('adds brands from the rest of a continent or business region', () => {
    expect(names({ kind: 'continent', code: 'EUROPE' })).toEqual(expect.arrayContaining(['Barclays', 'Audi']));
    expect(names({ kind: 'continent', code: 'ASIA' })).toEqual(expect.arrayContaining(['Airtel', 'Toyota']));
    expect(names({ kind: 'bizregion', code: 'APAC' })).toEqual(expect.arrayContaining(['Airtel', 'Toyota', 'Bunnings']));
    expect(names({ kind: 'continent', code: 'OCEANIA' })).not.toContain('Toyota');
  });
  it('has a picture for every starter, and refuses a broken one', () => {
    expect(LOGO_PUZZLES.every((p) => p.logo)).toBe(true);
    const p = LOGO_PUZZLES[0]!;
    expect(logoGuess.validatePuzzle({ ...p, logo: { ...p.logo!, d: 'M0 0"/><script>' } }).join()).toMatch(/drawing/);
  });
});
