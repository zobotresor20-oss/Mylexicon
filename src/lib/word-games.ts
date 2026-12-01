// ============================================================================
// Jeux de mots : mots mêlés (grille) et mélange de lettres (anagramme).
// Tout se fait sur l'appareil, sans internet ni IA.
// ----------------------------------------------------------------------------

import type { Word } from "./types";

/** Lettres A-Z en majuscules, sans accents, tirets ni apostrophes. */
export function normalizeLetters(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z]/g, "")
    .toUpperCase();
}

/** Longueur maximale (en lettres) d'un mot utilisable dans une grille de mots mêlés. */
export const MAX_SEARCH_WORD_LEN = 14;

/** Mot simple (sans espace) utilisable dans une grille de mots mêlés. */
export function isSearchWord(w: Word): boolean {
  const t = w.word.trim();
  if (!w.translation.trim()) return false;
  if (/\s/.test(t) || !/^[A-Za-zÀ-ÿ'’-]+$/.test(t)) return false;
  const n = normalizeLetters(t).length;
  return n >= 3 && n <= MAX_SEARCH_WORD_LEN;
}

/** Mot utilisable dans le jeu du mélange de lettres. */
export function isScrambleWord(w: Word): boolean {
  const t = w.word.trim();
  if (!w.translation.trim() || !/^[A-Za-z]+$/.test(t)) return false;
  return t.length >= 4 && t.length <= 12 && new Set(t.toLowerCase()).size >= 3;
}

// ---------------------------------------------------------------------------
// Mots mêlés
// ---------------------------------------------------------------------------

export type Level = "easy" | "medium" | "hard";

type Dir = [number, number];

export interface SearchLevelConfig {
  label: string;
  size: number;
  count: number;
  dirs: Dir[];
  help: string;
}

const LEVEL_LABELS: Record<Level, string> = {
  easy: "Facile",
  medium: "Moyen",
  hard: "Difficile",
};

const LEVEL_DIRS: Record<Level, Dir[]> = {
  easy: [
    [0, 1],
    [1, 0],
  ],
  medium: [
    [0, 1],
    [1, 0],
    [1, 1],
  ],
  hard: [
    [0, 1],
    [1, 0],
    [1, 1],
    [-1, 1],
    [0, -1],
    [-1, 0],
    [-1, -1],
    [1, -1],
  ],
};

/** Taille de grille minimale et maximale (au-delà, la grille devient difficile à lire sur téléphone). */
export const MIN_GRID_SIZE = 8;
export const MAX_GRID_SIZE = 18;

// Part de la grille occupée par des lettres de mots plutôt que du remplissage
// aléatoire : plus ce taux est bas, plus les mots sont faciles à placer.
const FILL_RATIO = 0.4;

function gridSizeForCount(count: number, avgLen: number, longest: number): number {
  if (count <= 0) return MIN_GRID_SIZE;
  const area = (count * avgLen) / FILL_RATIO;
  const side = Math.ceil(Math.sqrt(area));
  return Math.min(Math.max(side, longest, MIN_GRID_SIZE), MAX_GRID_SIZE);
}

function helpFor(level: Level, size: number, count: number): string {
  const mots = count > 1 ? "mots" : "mot";
  const dir =
    level === "easy"
      ? "de gauche à droite et de haut en bas"
      : level === "medium"
      ? "avec des diagonales"
      : "dans tous les sens (même à l'envers)";
  return `Grille ${size} × ${size}, ${count} ${mots}, ${dir}`;
}

/**
 * Calcule la taille de grille et le nombre de mots de chaque niveau d'après
 * le dictionnaire : le niveau difficile utilise tout le vocabulaire utilisable
 * (dans la limite où la grille reste jouable sur téléphone), le niveau moyen
 * la moitié, le niveau facile la moitié du niveau moyen.
 */
export function buildSearchLevels(words: Word[]): Record<Level, SearchLevelConfig> {
  const seen = new Set<string>();
  const eligible = words.filter(isSearchWord).filter((w) => {
    const letters = normalizeLetters(w.word);
    if (seen.has(letters)) return false;
    seen.add(letters);
    return true;
  });
  const total = eligible.length;
  const lens = eligible.map((w) => normalizeLetters(w.word).length);
  const avgLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 5;
  const longest = lens.length ? Math.max(...lens) : MIN_GRID_SIZE;

  // Au-delà de cette taille de grille, un mot de plus ne tiendrait plus
  // raisonnablement : c'est ce qui plafonne le niveau difficile.
  const maxFeasible = Math.max(
    3,
    Math.floor((MAX_GRID_SIZE * MAX_GRID_SIZE * FILL_RATIO) / avgLen)
  );

  const hardCount = Math.max(Math.min(3, total), Math.min(total, maxFeasible));
  const mediumCount = Math.max(Math.min(3, hardCount), Math.min(hardCount, Math.round(hardCount / 2)));
  const easyCount = Math.max(Math.min(3, mediumCount), Math.min(mediumCount, Math.round(mediumCount / 2)));
  const counts: Record<Level, number> = { easy: easyCount, medium: mediumCount, hard: hardCount };

  const out = {} as Record<Level, SearchLevelConfig>;
  for (const level of ["easy", "medium", "hard"] as Level[]) {
    const count = counts[level];
    const size = gridSizeForCount(count, avgLen, longest);
    out[level] = {
      label: LEVEL_LABELS[level],
      size,
      count,
      dirs: LEVEL_DIRS[level],
      help: helpFor(level, size, count),
    };
  }
  return out;
}

export interface Placement {
  id: string;
  wordId: string;
  /** Mot tel qu'il est écrit dans la fiche. */
  word: string;
  /** Lettres du mot, en majuscules, telles qu'elles sont dans la grille. */
  letters: string;
  translation: string;
  cells: [number, number][];
}

export interface WordSearch {
  size: number;
  grid: string[][];
  placements: Placement[];
}

// Lettres de remplissage, pondérées pour ressembler à de l'anglais.
const FILL = "EEEEEEEEAAAAAIIIIOOOONNNRRRTTTSSSLLDDCUMPHGBFYWKVXZJQ";

function randInt(n: number): number {
  return Math.floor(Math.random() * n);
}

/**
 * Construit une grille avec jusqu'à `cfg.count` mots parmi `candidates`.
 * Renvoie null si moins de 3 mots ont pu être placés.
 */
export function buildWordSearch(
  candidates: Word[],
  cfg: Pick<SearchLevelConfig, "size" | "count" | "dirs">
): WordSearch | null {
  const { size, dirs } = cfg;

  // Mots uniques (par lettres), du plus long au plus court : plus facile à placer.
  const seen = new Set<string>();
  const items = candidates
    .map((w) => ({ w, letters: normalizeLetters(w.word) }))
    .filter((x) => x.letters.length >= 3 && x.letters.length <= size)
    .filter((x) => (seen.has(x.letters) ? false : (seen.add(x.letters), true)))
    .sort((a, b) => b.letters.length - a.letters.length);

  const grid: (string | null)[][] = Array.from({ length: size }, () =>
    Array<string | null>(size).fill(null)
  );
  const placements: Placement[] = [];

  for (const item of items) {
    if (placements.length >= cfg.count) break;
    const len = item.letters.length;
    let placed = false;
    for (let attempt = 0; attempt < 300 && !placed; attempt++) {
      const [dr, dc] = dirs[randInt(dirs.length)];
      const r0 = randInt(size);
      const c0 = randInt(size);
      const rEnd = r0 + dr * (len - 1);
      const cEnd = c0 + dc * (len - 1);
      if (rEnd < 0 || rEnd >= size || cEnd < 0 || cEnd >= size) continue;
      const cells: [number, number][] = [];
      let ok = true;
      for (let i = 0; i < len; i++) {
        const r = r0 + dr * i;
        const c = c0 + dc * i;
        const cur = grid[r][c];
        if (cur !== null && cur !== item.letters[i]) {
          ok = false;
          break;
        }
        cells.push([r, c]);
      }
      if (!ok) continue;
      cells.forEach(([r, c], i) => {
        grid[r][c] = item.letters[i];
      });
      placements.push({
        id: `${item.w.id}-${placements.length}`,
        wordId: item.w.id,
        word: item.w.word,
        letters: item.letters,
        translation: item.w.translation,
        cells,
      });
      placed = true;
    }
  }

  if (placements.length < 3) return null;

  const filled = grid.map((row) =>
    row.map((ch) => ch ?? FILL[randInt(FILL.length)])
  );
  return { size, grid: filled, placements };
}

/** Cases alignées entre deux cases (ligne, colonne, diagonale), ou null. */
export function lineCells(
  start: [number, number],
  end: [number, number]
): [number, number][] | null {
  const dr = end[0] - start[0];
  const dc = end[1] - start[1];
  if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return null;
  const n = Math.max(Math.abs(dr), Math.abs(dc));
  const sr = Math.sign(dr);
  const sc = Math.sign(dc);
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) out.push([start[0] + sr * i, start[1] + sc * i]);
  return out;
}

// ---------------------------------------------------------------------------
// Mélange de lettres
// ---------------------------------------------------------------------------

/** Mélange les lettres d'un mot, en évitant de renvoyer le mot lui-même. */
export function shuffleLetters(letters: string): string[] {
  const original = letters.split("");
  for (let attempt = 0; attempt < 30; attempt++) {
    const a = [...original];
    for (let i = a.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    if (a.join("") !== letters) return a;
  }
  return [...original].reverse();
}

/** Remplace le mot (et ses formes proches) par des tirets dans une phrase d'exemple. */
export function maskInSentence(sentence: string, word: string): string {
  const stem = word.toLowerCase().replace(/e$/, "");
  if (stem.length < 2) return sentence;
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return sentence.replace(new RegExp(`\\b${escaped}[a-z]{0,5}\\b`, "gi"), "_____");
}
