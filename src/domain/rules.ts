// Die Zahlen aus dem Regelwerk "Unter 100". Einzige Quelle der Wahrheit –
// nirgendwo sonst stehen Punktwerte, Kosten oder Limits.

import type { StepGoal, TaskId, Tier, UnlockId } from './types'

/** Ein App-Tag läuft 04:00 bis 03:59 des Folgetages (§3.1). */
export const DAY_START_HOUR = 4

export const POINT_CAP = 40
export const MAX_DAILY_POINTS = 6

export const TIER1_PER_DAY = 1
export const TIER2_PER_WEEK = 2
export const TIER3_PER_WEEK = 1
export const FREE_DAYS_PER_WEEK = 1

export const UNDO_WINDOW_MS = 5 * 60 * 1000

/** Regel 10: 3x pro Woche Training. Reiner Anzeigewert, ohne Sanktion. */
export const WORKOUTS_PER_WEEK_TARGET = 3

export const WEIGHT_MIN_KG = 40
export const WEIGHT_MAX_KG = 250

/** Das Bonusziel liegt immer 4.000 Schritte über dem Basisziel (§3.8). */
export const STEP_BONUS_OFFSET = 4000

export const TASK_POINTS: Record<TaskId, number> = {
  steps_6k: 1,
  anchor_meal: 1,
  night_meal_list: 1,
  workout: 2,
  steps_10k: 1,
}

export const TASK_ORDER: readonly TaskId[] = [
  'steps_6k',
  'anchor_meal',
  'night_meal_list',
  'workout',
  'steps_10k',
]

export function stepThresholds(goal: StepGoal): { base: number; bonus: number } {
  return { base: goal, bonus: goal + STEP_BONUS_OFFSET }
}

function formatSteps(n: number): string {
  return n.toLocaleString('de-DE')
}

export function taskLabel(id: TaskId, goal: StepGoal): string {
  const { base, bonus } = stepThresholds(goal)
  switch (id) {
    case 'steps_6k':
      return `${formatSteps(base)}+ Schritte`
    case 'steps_10k':
      return `${formatSteps(bonus)}+ Schritte`
    case 'anchor_meal':
      return 'Anker-Mahlzeit gegessen'
    case 'night_meal_list':
      return 'Nachtessen von der Liste'
    case 'workout':
      return 'Trainingseinheit absolviert'
  }
}

export interface UnlockDef {
  id: UnlockId
  tier: Tier
  cost: number
  name: string
  note?: string
}

export const UNLOCKS: Record<UnlockId, UnlockDef> = {
  s1_beer: { id: 's1_beer', tier: 1, cost: 2, name: 'Ein Bier' },
  s1_sweets: {
    id: 's1_sweets',
    tier: 1,
    cost: 2,
    name: 'Eine Handvoll Süßes',
    note: '4–5 Stück Schokolade, ein Eis am Stiel oder ein Riegel',
  },
  s1_bread: {
    id: 's1_bread',
    tier: 1,
    cost: 2,
    name: 'Nutella- oder Marmeladenbrot',
    note: 'Als Nachtsnack, obendrauf auf die Nachtmahlzeit',
  },
  s1_chips: {
    id: 's1_chips',
    tier: 1,
    cost: 2,
    name: 'Eine Portion Chips',
    note: 'In eine Schüssel, nicht die Tüte',
  },
  s1_dessert: { id: 's1_dessert', tier: 1, cost: 2, name: 'Nachtisch nach dem Abendessen' },
  s1_second_night: {
    id: 's1_second_night',
    tier: 1,
    cost: 2,
    name: 'Zweite Portion der Nachtmahlzeit',
    note: 'Von der Liste aus Regel 4',
  },

  s2_beers: { id: 's2_beers', tier: 2, cost: 5, name: 'Zwei bis drei Bier an einem Abend' },
  s2_sweets_night: {
    id: 's2_sweets_night',
    tier: 2,
    cost: 5,
    name: 'Süßkram-Abend ohne Portionsgrenze',
  },
  s2_restaurant_dessert: {
    id: 's2_restaurant_dessert',
    tier: 2,
    cost: 5,
    name: 'Dessert beim Essengehen',
  },
  s2_extra_portion: {
    id: 's2_extra_portion',
    tier: 2,
    cost: 5,
    name: 'Extraportion vom Abendessen',
  },
  s2_free_night_meal: {
    id: 's2_free_night_meal',
    tier: 2,
    cost: 5,
    name: 'Nachtmahlzeit frei wählen',
    note: 'Tellerportion, kein Lieferdienst, keine ganze Pizza. Der Punkt für die Nachtliste entfällt heute.',
  },

  s3_pizza: { id: 's3_pizza', tier: 3, cost: 25, name: 'TK-Pizza im Bett', note: 'Das volle Programm' },
  s3_mcmenu: { id: 's3_mcmenu', tier: 3, cost: 20, name: 'McMenü komplett', note: 'Mit Pommes und Dessert' },
  s3_party: { id: 's3_party', tier: 3, cost: 25, name: 'Party ohne jedes Limit' },
}

export const UNLOCKS_BY_TIER: Record<Tier, readonly UnlockDef[]> = {
  1: Object.values(UNLOCKS).filter((u) => u.tier === 1),
  2: Object.values(UNLOCKS).filter((u) => u.tier === 2),
  3: Object.values(UNLOCKS).filter((u) => u.tier === 3),
}

export const WEEKLY_LIMIT: Record<Tier, number> = {
  1: Number.POSITIVE_INFINITY,
  2: TIER2_PER_WEEK,
  3: TIER3_PER_WEEK,
}

/** Regel 4 – die Nachtmahlzeit-Liste, als Spickzettel auf dem Heute-Tab. */
export const NIGHT_MEAL_LIST: readonly string[] = [
  'Skyr oder Magerquark mit Obst und etwas Honig',
  'Hüttenkäse mit Tomate oder Obst',
  '2–3 Scheiben Putenbrust oder Schinken, dazu Gurke oder ein Ei',
  'Kleine Portion vom Abendessen-Rest (Fleisch + Gemüse, ohne Beilage)',
  'Proteinshake oder -pudding',
]

/** Regel 8b – der Freifahrschein. Gehört neben die Nachtliste. */
export const FREE_PASS: readonly string[] = [
  'Rohes Gemüse (Gurke, Paprika, Möhren, Tomate): immer und unbegrenzt',
  'Obst: rund 3 Portionen am Tag, die Morgen-Banane zählt mit',
  'Nachts Obst nur mit Eiweiß kombinieren – sonst liegst du in einer Stunde wieder wach',
]
