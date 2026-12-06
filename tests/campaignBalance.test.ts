import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bossEncounterWave, getWaveMutator } from '../src/game/GrokTactics.ts';
import { STAGE_COMBAT } from '../src/game/waveTable.ts';

/**
 * Incoming shell DPS before mutators. Mirrors Enemy.ts archetype specs
 * (damage / fireInterval): scout 10/2, heavy 22/2.9, sniper 20/3.5.
 */
const INCOMING_DPS = {
  scout: 10 / 2,
  heavy: 22 / 2.9,
  sniper: 20 / 3.5,
} as const;

function waveIncoming(
  wave: { scouts: number; heavies: number; snipers: number },
  fireMul: number,
): number {
  return (
    (wave.scouts * INCOMING_DPS.scout +
      wave.heavies * INCOMING_DPS.heavy +
      wave.snipers * INCOMING_DPS.sniper) *
    fireMul
  );
}

function peakIncoming(stageIndex: number): number {
  const stage = STAGE_COMBAT[stageIndex];
  let peak = 0;
  stage.waves.forEach((wave, index) => {
    const mut = getWaveMutator(stageIndex, index + 1);
    peak = Math.max(peak, waveIncoming(wave, mut.enemyFireRateMul));
  });
  return peak;
}

test('boss encounters reuse the last trash wave instead of a phantom extra wave', () => {
  assert.equal(bossEncounterWave(1), 1);
  assert.equal(bossEncounterWave(2), 2);
  assert.equal(bossEncounterWave(3), 3);
  assert.equal(bossEncounterWave(4.9), 4);
});

test('stage mutators keep their identities and a monotonic combat curve', () => {
  assert.equal(STAGE_COMBAT.length, 5);

  const ids = ['meadow-ambush', 'desert-heatwave', 'frost-armor', 'iron-ricochet', 'boss-overdrive'];
  let prevFire = 0;
  let prevEnrage = 0;
  let prevDurability = 0;

  STAGE_COMBAT.forEach((stage, stageIndex) => {
    const waveOne = getWaveMutator(stageIndex, 1);
    assert.equal(waveOne.id, `${ids[stageIndex]}-1`);
    assert.ok(waveOne.enemyFireRateMul >= prevFire, `stage ${stageIndex} fire dipped`);
    assert.ok(waveOne.bossEnrageThreshold >= prevEnrage, `stage ${stageIndex} enrage dipped`);
    assert.ok(waveOne.enemyFireRateMul >= 0.75 && waveOne.enemyFireRateMul <= 1.35);
    assert.ok(waveOne.enemySpeedMul >= 0.75 && waveOne.enemySpeedMul <= 1.45);
    assert.ok(waveOne.enemyHpMul >= 0.9 && waveOne.enemyHpMul <= 1.35);

    const durability = stage.hpScale * waveOne.enemyHpMul;
    assert.ok(durability + 1e-9 >= prevDurability, `stage ${stageIndex} durability dipped`);
    prevFire = waveOne.enemyFireRateMul;
    prevEnrage = waveOne.bossEnrageThreshold;
    prevDurability = durability;

    stage.waves.forEach((wave, waveIndex) => {
      const mut = getWaveMutator(stageIndex, waveIndex + 1);
      const bodies = wave.scouts + wave.heavies + wave.snipers;
      assert.ok(bodies >= 3 && bodies <= 8, `stage ${stageIndex} wave ${waveIndex} body count ${bodies}`);
      assert.ok(mut.enemyFireRateMul <= 1.4);
      assert.ok(mut.enemySpeedMul <= 1.5);
      assert.ok(mut.enemyHpMul >= 0.9 && mut.enemyHpMul <= 1.35);
    });
  });

  const finale = getWaveMutator(4, 1);
  const opener = getWaveMutator(0, 1);
  assert.ok(finale.bossEnrageThreshold >= 0.65);
  assert.ok(finale.bossEnrageThreshold - opener.bossEnrageThreshold >= 0.15);
  assert.ok(opener.enemyFireRateMul < 1 && opener.enemySpeedMul > 1);
  assert.equal(opener.enemyHpMul, 1);

  const frost = getWaveMutator(2, 1);
  assert.ok(frost.enemyHpMul >= 1.1, 'frost armor must actually raise HP');
  assert.ok(frost.enemySpeedMul <= 0.95);
  assert.match(frost.descriptionZh, /装甲|生命/);

  const iron = getWaveMutator(3, 1);
  const desert = getWaveMutator(1, 1);
  assert.ok(iron.dropBonus >= desert.dropBonus, 'citadel should not be the driest sustain stage');
});

test('hardest-wave incoming pressure rises without a spike', () => {
  const peaks = STAGE_COMBAT.map((_, index) => peakIncoming(index));
  for (let i = 1; i < peaks.length; i++) {
    assert.ok(peaks[i] > peaks[i - 1], `peak ${i} (${peaks[i]}) did not rise above ${peaks[i - 1]}`);
    assert.ok(peaks[i] / peaks[i - 1] <= 1.55, `peak ${i} jumped too hard: ${peaks[i]} / ${peaks[i - 1]}`);
  }
});

test('early and late wave compositions stay fair', () => {
  assert.ok(STAGE_COMBAT[1].waves[1].snipers <= 1, 'desert heat should not field two snipers');
  assert.ok(STAGE_COMBAT[2].waves[0].heavies <= 2, 'frost should not open on a heavy wall');
  assert.ok(STAGE_COMBAT[4].waves.length >= 2, 'finale needs more than one trash wave');
  assert.equal(STAGE_COMBAT[0].waves.length, 2);
  assert.equal(STAGE_COMBAT[3].waves.length, 3);
});
