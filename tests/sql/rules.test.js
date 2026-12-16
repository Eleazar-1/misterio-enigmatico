/** Las reglas en SQL dan exactamente los mismos resultados que las de src/logic. */
import { beforeAll, describe, expect, it } from 'vitest';
import { createLocalDb } from '../../scripts/local/db.js';
import answers from '../fixtures/answers.json';
import scoring from '../fixtures/scoring.json';
import { isAdjacent } from '../../src/logic/board.js';
import { attackableCells, conquer } from '../../src/logic/rules.js';
import { decideWinner, findMerge } from '../../src/logic/scoring.js';
import { makeBoard, seeded } from '../helpers.js';

let db;
beforeAll(async () => { db = await createLocalDb(); });

const scalar = async (sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];
const pg = (array) => `{${[...array].join(',')}}`;

describe('casos compartidos', () => {
  it.each(answers)('normaliza ($type) "$raw"', async ({ type, raw, expected }) =>
    expect(await scalar('select private.normalize_answer($1, $2)', [type, raw])).toBe(expected));

  it.each(scoring.cellValues)('valor $difficulty en $idx', async ({ difficulty, idx, expected }) =>
    expect(await scalar('select private.cell_value($1, $2, 5)', [difficulty, idx])).toBe(expected));

  it.each(scoring.soloPoints)('solitario $base / $fails', async ({ base, fails, perfect, expected }) =>
    expect(await scalar('select private.solo_points($1, $2, $3)', [base, fails, perfect])).toBe(expected));

  it.each(scoring.merges)('fusión: $name', async (c) => {
    const owners = [...c.owners];
    owners[c.idx] = c.player;
    expect(await scalar('select private.find_merge($1, $2, $3, 5, $4, $5)',
      [pg(owners), pg(c.vals), pg(c.merged), c.player, c.idx])).toBe(c.expected);
  });

  it.each(scoring.winners)('ganador: $name', async (c) =>
    expect(await scalar('select private.decide_winner($1, $2)', [pg(c.owners), pg(c.vals)])).toBe(c.expected));
});

it('JS y SQL coinciden en partidas aleatorias (adyacencia, fusión y ganador)', async () => {
  for (let seed = 0; seed < 8; seed += 1) {
    const random = seeded(seed);
    let board = makeBoard();
    for (let turn = 0; turn < 30; turn += 1) {
      const player = 1 + (turn % 2);
      const options = attackableCells(board, player);
      if (options.length === 0) continue;
      const idx = options[Math.floor(random() * options.length)];
      const probe = Math.floor(random() * 25);
      const owners = board.owners.slice();
      owners[idx] = player;
      const { rows: [row] } = await db.query(
        `select private.find_merge($1, $2, $3, 5, $4, $5) as merge,
                private.is_adjacent($1, 5, $4, $6) as adjacent`,
        [pg(owners), pg(board.vals), pg(board.merged), player, idx, probe]);
      expect(row.merge).toBe(findMerge({ ...board, owners }, player, idx));
      expect(row.adjacent).toBe(isAdjacent({ ...board, owners }, player, probe));
      board = conquer(board, player, idx).board;
    }
    expect(await scalar('select private.decide_winner($1, $2)', [pg(board.owners), pg(board.vals)]))
      .toBe(decideWinner(board));
  }
});
