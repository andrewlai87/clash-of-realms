"use strict";

/*
 * ai-worker.js — runs the search from ai.js away from the page, so the board
 * keeps moving while a level (or a hint) is being thought out. See AI.bestMove.
 */
importScripts("engine.js", "ai.js");

onmessage = async ({ data: { id, position, level, hintMs } }) => {
  const game = Object.assign(new Engine.Game(), position);
  postMessage({ id, move: await AI.bestMove(game, level, hintMs) });
};
