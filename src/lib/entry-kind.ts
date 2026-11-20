// ============================================================================
// Mot ou phrase ? Une fiche peut être un mot / une expression courte (avec ses
// chunks, collocations et expressions) ou une phrase entière (sans éléments).
// ----------------------------------------------------------------------------

import type { EntryKind } from "./types";

export const MAX_WORD_LENGTH = 80;
export const MAX_SENTENCE_LENGTH = 300;

/** Nombre de mots d'un texte. */
export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/**
 * Devine si un texte est une phrase entière : au moins 5 mots, ou 4 mots avec
 * une ponctuation finale. « workout » ou « get down » restent des mots.
 */
export function looksLikeSentence(text: string): boolean {
  const t = text.trim();
  const n = wordCount(t);
  if (n >= 5) return true;
  return n >= 4 && /[.!?…]$/.test(t);
}

export function guessKind(text: string): EntryKind {
  return looksLikeSentence(text) ? "sentence" : "word";
}
