// ============================================================================
// Calendrier de révision à intervalles fixes (remplace l'algorithme adaptatif
// SM-2) : chaque carte revient le jour même, puis 1, 3, 6, 10 et 17 jours
// après sa création, et toutes les semaines ensuite une fois « maîtrisée ».
// ----------------------------------------------------------------------------

import type { CardType } from "./types";
import { DAY_MS } from "./sm2";

/** Écart (en jours) entre deux révisions réussies consécutives. */
export const INTERVALS_DAYS = [1, 2, 3, 4, 7] as const;

/** Maîtrise maximale (correspond à la fin du calendrier fixe). */
export const MAX_MASTERY = INTERVALS_DAYS.length;

export interface ScheduleState {
  interval: number;
  repetitions: number;
  lastReviewed: number | null;
  nextReview: number;
}

/**
 * Avance une carte dans le calendrier fixe après une réponse.
 * quality < 3 : raté, la carte revient dès le lendemain, sans perdre le calendrier
 * déjà entamé (elle reprend à la même étape, pas depuis le début).
 */
export function scheduleNext(
  prev: ScheduleState,
  quality: number,
  now: number = Date.now()
): ScheduleState {
  if (quality < 3) {
    return { interval: 1, repetitions: prev.repetitions, lastReviewed: now, nextReview: now + DAY_MS };
  }
  const repetitions = prev.repetitions + 1;
  const step = Math.min(repetitions, INTERVALS_DAYS.length) - 1;
  const interval = INTERVALS_DAYS[step];
  return { interval, repetitions, lastReviewed: now, nextReview: now + interval * DAY_MS };
}

/** Niveau de maîtrise 0 (nouveau) à 5 (maîtrisé), déduit des répétitions. */
export function masteryFromRepetitions(repetitions: number): number {
  return Math.max(0, Math.min(MAX_MASTERY, repetitions));
}

/**
 * Décalage (en jours) avant la première apparition d'une carte, selon son
 * type : le mot est étudié le jour même, puis ses chunks le lendemain, ses
 * collocations 3 jours après, ses expressions 6 jours après. Cela étale les
 * 10 cartes d'une fiche au lieu de les proposer toutes le même jour.
 */
export function introOffsetDays(type: CardType): number {
  switch (type) {
    case "word":
      return 0;
    case "chunk":
      return 1;
    case "collocation":
      return 3;
    case "expression":
      return 6;
  }
}

export function initialNextReview(type: CardType, createdAt: number): number {
  return createdAt + introOffsetDays(type) * DAY_MS;
}
