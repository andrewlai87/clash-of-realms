"use strict";

/*
 * ai-worker.js — runs the search from ai.js away from the page, so the board
 * keeps moving while a level (or a hint) is being thought out. See AI.bestMove and AI.weigh.
 */
importScripts("engine.js", "ai.js");

onmessage = async ({ data: { id, position, level, hintMs, move, ms } }) => {
  const game = Object.assign(new Engine.Game(), position);
  if (move) return postMessage({ verdict: AI.weigh(game, move, ms) });          // looking back at a finished game
  postMessage({ id, move: await AI.bestMove(game, level, hintMs) });
};
