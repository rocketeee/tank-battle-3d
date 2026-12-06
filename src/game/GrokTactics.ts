/**
 * GrokTactics.ts
 * Authored with Grok (Expert, https://grok.com/c/221acaf7-e2c8-4df0-b606-69d74bc8c15d)
 * Zero-dependency strict TypeScript module for Grok Tactical Wave Mutators + Grok Tactical Radio.
 * Offline-first, optional live xAI Grok-3-mini callouts with silent fallback.
 */

export interface WaveMutator {
  id: string;
  badge: string;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  enemySpeedMul: number;
  enemyFireRateMul: number;
  /** Multiplier on spawned trash HP. 1 leaves the stage hpScale unchanged. */
  enemyHpMul: number;
  scoreMul: number;
  dropBonus: number;
  bossEnrageThreshold: number;
  calloutZh: string;
}

export type TacticalEvent =
  | 'stageStart'
  | 'waveMutator'
  | 'barrelChain'
  | 'comboStreak'
  | 'bossPhase2'
  | 'firstPersonOn'
  | 'victory';

export interface CalloutContext {
  stageIndex?: number;
  wave?: number;
  mutator?: WaveMutator;
  combo?: number;
  biome?: string;
}

const STORAGE_KEY = 'tank3d_xai_api_key';
const API_URL = 'https://api.x.ai/v1/chat/completions';
const MODEL = 'grok-3-mini';
const TIMEOUT_MS = 2500;

function clampStage(stageIndex: number): number {
  return Math.max(0, Math.min(4, Math.floor(stageIndex)));
}

function intensity(wave: number): number {
  return 1 + Math.max(0, wave - 1) * 0.07;
}

/**
 * Boss fights use the last real trash wave's mutator.
 * Passing waves.length + 1 used to invent a phantom wave and inflate intensity.
 */
export function bossEncounterWave(trashWaveCount: number): number {
  return Math.max(1, Math.floor(trashWaveCount));
}

export function getWaveMutator(stageIndex: number, wave: number): WaveMutator {
  const stage = clampStage(stageIndex);
  const w = Math.max(1, Math.floor(wave));
  const i = intensity(w);

  switch (stage) {
    case 0: // meadow — fast flankers, soft guns, late boss enrage
      return {
        id: `meadow-ambush-${w}`,
        badge: '🌿',
        titleZh: '草原伏击',
        titleEn: 'Grassland Ambush',
        descriptionZh: `侦察兵高速侧翼突击，火力略弱。适合熟悉走位。波次 ${w}`,
        enemySpeedMul: 1.18 * i,
        enemyFireRateMul: 0.9,
        enemyHpMul: 1,
        scoreMul: 1.12 + w * 0.015,
        dropBonus: 0.16,
        bossEnrageThreshold: 0.46,
        calloutZh: '草原伏击启动！侦察兵加速包抄，注意侧翼机动！'
      };
    case 1: // desert — hotter guns, but no longer a bullet hose
      return {
        id: `desert-heatwave-${w}`,
        badge: '☀️',
        titleZh: '沙漠热浪',
        titleEn: 'Desert Heatwave',
        descriptionZh: `高温抬升射速，机动下降。先处理狙击与重装。波次 ${w}`,
        enemySpeedMul: 0.92,
        enemyFireRateMul: 1.14,
        enemyHpMul: 1,
        scoreMul: 1.22 + w * 0.02,
        dropBonus: 0.12,
        bossEnrageThreshold: 0.52,
        calloutZh: '沙漠热浪来袭！射速提升，别停在狙击线上！'
      };
    case 2: // frost — slower and actually armored; fire stays honest
      return {
        id: `frost-armor-${w}`,
        badge: '❄️',
        titleZh: '霜甲护体',
        titleEn: 'Frost Armor',
        descriptionZh: `霜甲拖慢敌军并提高生命，火力不减。集火拆掉重装。波次 ${w}`,
        enemySpeedMul: 0.88,
        enemyFireRateMul: 1.14,
        enemyHpMul: 1.14,
        scoreMul: 1.18 + w * 0.018,
        dropBonus: 0.14,
        bossEnrageThreshold: 0.56,
        calloutZh: '霜甲激活！敌人更慢更厚，集火拆甲！'
      };
    case 3: // iron citadel — faster cadence, sustain no longer the driest
      return {
        id: `iron-ricochet-${w}`,
        badge: '🔥',
        titleZh: '铁弹跳射',
        titleEn: 'Iron Ricochet',
        descriptionZh: `熔岩环境强化弹道与机动。注意跳弹和红桶连锁。波次 ${w}`,
        enemySpeedMul: 1.06 * i,
        enemyFireRateMul: 1.16,
        enemyHpMul: 1,
        scoreMul: 1.35 + w * 0.025,
        dropBonus: 0.14,
        bossEnrageThreshold: 0.62,
        calloutZh: '铁弹跳射开启！弹道更狠，红桶连锁机会大增！'
      };
    default: // stage 4 — peak pressure, boss enrages early in the HP bar
      return {
        id: `boss-overdrive-${w}`,
        badge: '💀',
        titleZh: 'Boss超载',
        titleEn: 'Boss Overdrive',
        descriptionZh: `最终阶段全面加压，Dreadnought更早狂暴。稳住走位再输出。波次 ${w}`,
        enemySpeedMul: 1.1 * i,
        enemyFireRateMul: 1.26,
        enemyHpMul: 1,
        scoreMul: 1.5 + w * 0.03,
        dropBonus: 0.16,
        bossEnrageThreshold: 0.7,
        calloutZh: 'Boss超载启动！Dreadnought提前狂暴，拉开距离输出！'
      };
  }
}

const OFFLINE_LINES: Record<TacticalEvent, string[]> = {
  stageStart: [
    '指挥官，阶段启动！坦克就位，准备开火！',
    '新阶段激活。敌人已进入视野，祝你好运。',
    'Grok战术频道：阶段开始，保持阵型。'
  ],
  waveMutator: [
    '突变器已加载，战术参数调整完毕。',
    '本波特殊规则生效，注意适应。'
  ],
  barrelChain: [
    '红桶连锁爆炸！漂亮一击！',
    'Barrel chain reaction confirmed — 完美！',
    '连锁引爆成功，区域已清理。'
  ],
  comboStreak: [
    '连击确认！火力全开！',
    'Combo streak rising — 继续输出！',
    '连击不断，敌人正在崩溃！'
  ],
  bossPhase2: [
    'Dreadnought进入第二阶段！狂暴模式激活！',
    'Boss Phase 2 — 全力倾泻火力！',
    '警告：Dreadnought超载，优先破坏弱点！'
  ],
  firstPersonOn: [
    '切换至第一人称炮手视角！',
    'Gunner view locked. 瞄准，开火。',
    '1P模式启动，精准打击模式。'
  ],
  victory: [
    '胜利！任务完成，坦克英雄凯旋！',
    'Victory confirmed. 干得漂亮，指挥官。',
    '全阶段清除。Grok战术频道：任务成功。'
  ]
};

function pickOffline(event: TacticalEvent, context?: CalloutContext): string {
  if (event === 'waveMutator' && context?.mutator?.calloutZh) {
    return context.mutator.calloutZh;
  }
  if (event === 'comboStreak' && context?.combo && context.combo >= 5) {
    return `连击 x${context.combo}！火力压制中！`;
  }
  const lines = OFFLINE_LINES[event];
  return lines[Math.floor(Math.random() * lines.length)] ?? lines[0];
}

export class GrokTacticalRadio {
  async getCallout(event: TacticalEvent, context?: CalloutContext): Promise<string> {
    const offline = pickOffline(event, context);
    const apiKey = this.readApiKey();
    if (!apiKey) return offline;

    try {
      const live = await this.fetchLive(event, context, apiKey);
      return live ?? offline;
    } catch {
      return offline;
    }
  }

  private readApiKey(): string | null {
    try {
      const key = localStorage.getItem(STORAGE_KEY);
      return key && key.trim().length > 0 ? key.trim() : null;
    } catch {
      return null;
    }
  }

  private async fetchLive(
    event: TacticalEvent,
    context: CalloutContext | undefined,
    apiKey: string
  ): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
      const prompt = this.buildPrompt(event, context);
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            {
              role: 'system',
              content:
                'You are Grok, the tactical radio officer of a chibi 3D tank battle game. Reply with ONE short, punchy Chinese battle callout (optionally mixing cool English terms). No quotes, no explanation, under 40 characters. Fun, confident, radio style.'
            },
            { role: 'user', content: prompt }
          ],
          max_tokens: 60,
          temperature: 0.85
        }),
        signal: controller.signal
      });

      clearTimeout(timer);
      if (!res.ok) return null;

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text && text.length > 0 ? text : null;
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  private buildPrompt(event: TacticalEvent, context?: CalloutContext): string {
    const parts: string[] = [`Event: ${event}`];
    if (context?.stageIndex !== undefined) parts.push(`Stage: ${context.stageIndex}`);
    if (context?.wave !== undefined) parts.push(`Wave: ${context.wave}`);
    if (context?.biome) parts.push(`Biome: ${context.biome}`);
    if (context?.combo !== undefined) parts.push(`Combo: ${context.combo}`);
    if (context?.mutator) {
      parts.push(`Mutator: ${context.mutator.titleEn} (${context.mutator.titleZh})`);
    }
    return parts.join('. ') + '. Generate the callout.';
  }
}
