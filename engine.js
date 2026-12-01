"use strict";

const categories = {
  "1": "Prose and poetry",
  "2": "Informational text",
  "3": "Across genres and vocabulary"
};

function stableOrder(size, seed) {
  const indices = Array.from({length: size}, (_, i) => i);
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  for (let i = size - 1; i > 0; i--) {
    hash = Math.imul(hash, 1664525) + 1013904223 | 0;
    const j = (hash >>> 0) % (i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function parseForm(source) {
  const passages = [];
  for (const line of source.trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line.startsWith("@")) {
      const [id, genre, title, credit] = line.slice(1).split("|");
      passages.push({id, genre, title, credit, blocks: [], items: []});
      continue;
    }
    const passage = passages.at(-1);
    if (!line.startsWith("?")) {
      const heading = line.startsWith("#");
      const num = heading ? null : passage.blocks.filter(block => block.num).length + 1;
      passage.blocks.push({num, text: heading ? line.slice(1) : line});
      continue;
    }
    const [benchmark, difficulty, stem, evidence, ...tail] = line.slice(1).split("|");
    const explanation = tail.pop();
    const id = passage.id + "-" + (passage.items.length + 1);
    const options = stableOrder(tail.length, id).map(i => ({
      text: tail[i].replace(/^\*/, ""),
      correct: tail[i].startsWith("*")
    }));
    const key = options.flatMap((option, i) => option.correct ? [i] : []);
    passage.items.push({id, passageId: passage.id, benchmark, difficulty: Number(difficulty),
      category: categories[benchmark.startsWith("V") ? "3" : benchmark[2]], stem,
      evidence: evidence.split(",").map(Number), options, key, explanation});
  }
  return passages;
}

function isCorrect(item, picks = []) {
  return picks.length === item.key.length && item.key.every(index => picks.includes(index));
}

const tiers = ["", "Foundation", "Standard", "Stretch"];
const adaptiveMix = [[6,0,2], [0,5,3], [5,0,3], [0,5,3], [1,1,6]];
function adaptiveItem(activity, run) {
  const index = run.route.length;
  if (index >= activity.total) return null;
  const block = Math.floor(index / 8);
  const passage = activity.passages[block];
  const categoryNames = Object.values(categories);
  const quota = [...adaptiveMix[block]];
  const used = new Set(run.route);
  for (const item of passage.items) {
    if (used.has(item.id)) quota[categoryNames.indexOf(item.category)]--;
  }
  const remaining = passage.items.filter(item => !used.has(item.id) && quota[categoryNames.indexOf(item.category)] > 0);
  return remaining.sort((a, b) => Math.abs(a.difficulty - run.level) - Math.abs(b.difficulty - run.level))[0];
}

function nextLevel(level, correct) {
  return Math.max(1, Math.min(3, level + (correct ? 1 : -1)));
}

if (typeof module !== "undefined") module.exports = {
  parseForm, isCorrect, adaptiveItem, nextLevel, categories
};

