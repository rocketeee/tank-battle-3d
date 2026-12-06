/**
 * Trash-wave rosters and per-stage HP scales.
 * Combat multipliers live in GrokTactics.getWaveMutator; this table is only
 * who shows up. Keep a single source so balance tests and LEVELS cannot drift.
 */
export interface WaveDef {
  scouts: number;
  heavies: number;
  snipers: number;
}

export interface StageCombat {
  hpScale: number;
  waves: WaveDef[];
}

export const STAGE_COMBAT: readonly StageCombat[] = [
  {
    hpScale: 1,
    waves: [
      { scouts: 3, heavies: 1, snipers: 0 },
      { scouts: 3, heavies: 2, snipers: 0 },
    ],
  },
  {
    hpScale: 1.25,
    waves: [
      { scouts: 3, heavies: 1, snipers: 1 },
      { scouts: 3, heavies: 2, snipers: 1 },
    ],
  },
  {
    hpScale: 1.5,
    waves: [
      { scouts: 3, heavies: 2, snipers: 1 },
      { scouts: 2, heavies: 2, snipers: 2 },
      { scouts: 3, heavies: 2, snipers: 2 },
    ],
  },
  {
    hpScale: 1.75,
    waves: [
      { scouts: 3, heavies: 2, snipers: 2 },
      { scouts: 2, heavies: 3, snipers: 2 },
      { scouts: 3, heavies: 3, snipers: 2 },
    ],
  },
  {
    hpScale: 2,
    waves: [
      { scouts: 3, heavies: 2, snipers: 2 },
      { scouts: 3, heavies: 3, snipers: 2 },
    ],
  },
];
