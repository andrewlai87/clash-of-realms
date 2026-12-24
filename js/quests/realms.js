"use strict";

/*
 * realms.js — the campaign as data: each realm's story, lesson, puzzles, boss
 * and prize. quests.js plays them. Lesson steps run in order; `play` makes a
 * move, `mark` lights up an idea ("fork", "trap", or "pin c6").
 */
const REALMS = [
  {
    id: "forks", kind: "fork", name: "The Twin Flames", idea: "Forks", teacher: ["n", "w"], who: "Sun Phoenix (Knight)",
    story: "The Vampire Lord (King) has seized the Twin Flames, home of the Sun Phoenix (Knight). She can win it back, with your help. Her secret: <b>never strike one enemy when you can strike two.</b>",
    puzzles: PUZZLES_FORKS,
    lesson: {
      title: "The Phoenix's Secret", what: "See how a fork works",
      fen: "4k3/p4ppp/q7/3N4/8/8/PPP2PPP/4K3 w - - 0 1",
      steps: [
        { say: "My secret is called a <b>fork</b>: one piece attacks <b>two targets at the same time</b>.", then: "Show me" },
        { hint: "d5c7", say: "I'm on d5, and I can jump to c7. Before I go, look: what could I attack from there?", then: "Jump!" },
        { play: "d5c7", mark: "fork", splash: "Fork!", say: "<b>Check!</b> And I'm attacking Nyx (Queen) too. Two targets, one Phoenix (Knight).", then: "What happens next?" },
        { play: "e8f8", mark: "fork", say: "A king in check must get safe first, so the Vampire Lord (King) ran. And Nyx (Queen) is still standing there…", then: "Take Nyx (Queen)" },
        { play: "c7a6", fight: true, say: "Remember this: <b>forks with check are the strongest</b>, because the enemy must deal with the check first. And I'm not the only one who can do it. Any piece can fork, even a pawn!", then: "My turn!" },
      ],
    },
    guided: {
      title: "First Flight", what: "Three puzzles with the Phoenix (Knight)",
      asks: ["Your move. The Phoenix (Knight) has one jump that attacks two targets. Find it!", "Your move. Where can the Phoenix (Knight) strike twice?", "Your move. Where can the Phoenix (Knight) strike twice?"],
      done: "The Phoenix (Knight) is impressed. Next come her trials: ten puzzles that adjust to you. Other pieces can fork too!",
    },
    trials: "Trials of Fire",
    boss: {
      piece: ["k", "b"], name: "The Vampire Lord", full: "the Vampire Lord (King)",
      taunt: "You learned one trick, little general? I have eight shields, and I won't tell you <i>which</i> trick breaks each one.",
      mix: [["fork", 4], ["hang", 2], ["mate1", 2]],
      won: "The Twin Flames are free!", lost: "He's still standing… for now",
    },
    prize: { key: "embers", label: "Phoenix embers", text: "<b>Phoenix embers</b> now drift around your battlefield." },
  },
  {
    id: "pins", kind: "pin", name: "The Frozen Pass", idea: "Pins", teacher: ["b", "w"], who: "Archmage of Light (Bishop)",
    story: "Nyx (Queen) and her Wyverns (Knights) rule the Frozen Pass. The Archmage (Bishop) can't outfly them, so he does something better: <b>he stops them from moving at all.</b>",
    puzzles: PUZZLES_PINS,
    lesson: {
      title: "The Archmage's Secret", what: "See how a pin works",
      fen: "4k3/5ppp/2n5/8/3P4/8/5PPP/5BK1 w - - 0 1",
      steps: [
        { say: "My secret is called a <b>pin</b>: freeze a piece in place, so it can't run away.", then: "Show me" },
        { hint: "f1b5", say: "I'm on f1, and I can reach b5. From there I'd look straight through the Wyvern (Knight), at the king behind it.", then: "Cast it!" },
        { play: "f1b5", mark: "pin c6", splash: "Pinned!", say: "The Wyvern (Knight) is chained! If it flew away, its king would be in check, and <b>that's against the rules</b>.", then: "What happens next?" },
        { play: "e8d7", mark: "pin c6", say: "The Vampire Lord (King) runs over to protect it. But the Wyvern (Knight) still can't move…", then: "Attack it!" },
        { play: "d4d5", mark: "pin c6", splash: "No escape!", say: "<b>When something is pinned, attack it again!</b> Even a little Halberdier (Pawn) will do.", then: "What happens next?" },
        { play: "h7h6", mark: "pin c6", say: "There's nothing they can do. It's stuck.", then: "Take the Wyvern (Knight)" },
        { play: "d5c6", fight: true, say: "Remember this: a pinned piece can't run, and it's <b>a terrible guard</b>, because it can't take back. Bishops, rooks and queens can all pin.", then: "My turn!" },
      ],
    },
    guided: {
      title: "First Sparks", what: "Three puzzles, three ways to use a pin",
      asks: ["Your move. Which enemy piece could you freeze in front of its king?", "Your move. One of their pieces is <b>already pinned</b>. Attack it!", "Your move. One of their guards is pinned, so it <b>can't take back</b>. What can you take?"],
      done: "The Archmage (Bishop) nods. You've used a pin all three ways: freeze it, attack it, and take what it can't protect. Next come his trials: ten puzzles that adjust to you.",
    },
    trials: "Trials of Lightning",
    boss: {
      piece: ["q", "b"], name: "Nyx, Queen of Night", full: "Nyx (Queen)",
      taunt: "My wings can carry me anywhere, little general. I have eight shields, and one trick won't be enough to hold me.",
      mix: [["pin", 4], ["fork", 2], ["hang", 2]],
      won: "The Frozen Pass is free!", lost: "She's still flying… for now",
    },
    prize: { key: "snow", label: "Mountain snow", text: "<b>Mountain snow</b> now falls around your battlefield." },
  },
  {
    id: "backrank", kind: "back", name: "The Fallen Keep", idea: "Back-rank mates", teacher: ["r", "w"], who: "Ancient Treant (Rook)",
    story: "The Golem (Rook) has walled up the old keep, and thinks it's safe inside. But the Ancient Treant (Rook) has seen a hundred castles fall. His secret: <b>a wall can keep a king in.</b>",
    puzzles: PUZZLES_BACKRANK,
    lesson: {
      title: "The Treant's Secret", what: "See how a back-rank mate works",
      fen: "6k1/5ppp/8/8/8/7P/1r3PP1/4R1K1 w - - 0 1",
      steps: [
        { say: "Walls keep enemies out. But they can also keep a king <b>in</b>.", then: "Show me" },
        { mark: "trap", say: "Look at the Vampire Lord (King). His own Legionnaires (Pawns) block every step forward. He can only shuffle along his back row.", then: "And then?" },
        { hint: "e1e8", say: "That row is called the <b>back rank</b>. Nobody is guarding it, and I can reach it from e1.", then: "Smash through!" },
        { play: "e1e8", mark: "trap", splash: "Checkmate!", crash: true, say: "<b>Checkmate!</b> He can't go forward, and I cover his whole row. This is a <b>back-rank mate</b>.", then: "How do I stay safe?" },
        { hint: "g1h2", say: "Now look at your own High King. One Halberdier (Pawn) stepped up to h3, so there's an open door at h2. <b>Give your king a way out</b>, and this can't happen to you.", then: "My turn!" },
      ],
    },
    guided: {
      title: "Breaking the Wall", what: "Three checkmates with the Treant (Rook)",
      asks: ["Your move. One move wins the battle. Can the Treant (Rook) reach the back row?", "Your move. Find the checkmate!", "Your move. This one takes <b>two moves</b>. Clear the way first!"],
      done: "The Treant (Rook) rumbles with joy. Next come his trials: ten puzzles that adjust to you. Watch out, because some take two or three moves.",
    },
    trials: "Trials of Stone",
    boss: {
      piece: ["r", "b"], name: "The Magma Golem", full: "the Golem (Rook)",
      taunt: "I AM the wall. Eight shields guard this keep, and knocking on the front door won't break them all.",
      mix: [["back", 4], ["fork", 2], ["hang", 2]],
      won: "The Fallen Keep is free!", lost: "The wall still stands… for now",
    },
    prize: { key: "leaves", label: "Forest leaves", text: "<b>Forest leaves</b> now swirl around your battlefield." },
  },
];

// Realms still to be built. The map shows them greyed out.
const COMING = [
  { name: "The Void Rift", idea: "Skewers", teacher: ["q", "b"] },
  { name: "The Hidden Blade", idea: "Discovered attacks", teacher: ["q", "w"] },
  { name: "The King's Gambit", idea: "Sacrifices", teacher: ["k", "w"] },
];
