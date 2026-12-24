"use strict";

/*
 * realms.js — the campaign as data: each realm's story, lesson, puzzles, boss
 * and prize. quests.js plays them. Lesson steps run in order; `play` makes a
 * move (or several), `load` sets up a new position, and `mark` lights up an
 * idea (see Ideas.markFor).
 */
const REALMS = [
  {
    id: "forks", land: "attack", kind: "fork", name: "The Twin Flames", idea: "Forks", teacher: ["n", "w"], who: "Sun Phoenix (Knight)",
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
    id: "pins", land: "attack", kind: "pin", name: "The Frozen Pass", idea: "Pins", teacher: ["b", "w"], who: "Archmage of Light (Bishop)",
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
    id: "backrank", land: "attack", kind: "back", name: "The Fallen Keep", idea: "Back-rank mates", teacher: ["r", "w"], who: "Ancient Treant (Rook)",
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
  {
    id: "threats", land: "defense", kind: "threat", name: "The Watchtower", idea: "Spot the threat", teacher: ["r", "w"], who: "Ancient Treant (Rook)",
    story: "Wyverns (Knights) are circling the Watchtower. The Ancient Treant (Rook) has guarded it for a thousand years, and he has never been surprised. His secret: <b>every time the enemy moves, ask what they want.</b>",
    puzzles: PUZZLES_THREATS,
    lesson: {
      title: "The Watcher's Secret", what: "See how to spot a threat",
      fen: "r5k1/5ppp/8/q7/6n1/2P5/PP3PPP/2B2RK1 b - - 0 1",
      steps: [
        { say: "Every enemy move has a reason. So before you do anything, ask one question: <b>what do they want?</b>", then: "Show me" },
        { play: "a5c7", say: "Nyx (Queen) just slid over to c7. She didn't take anything. She didn't give check. So why did she move?", then: "What does she want?" },
        { mark: "threat! c7h2", splash: "Danger!", say: "There! She wants to strike at h2, right beside our king. The Wyvern (Knight) is backing her up, so it would be <b>checkmate</b>.", then: "What can we do?" },
        { hint: "g2g3", mark: "threat! c7h2", say: "There are three ways to stop a threat: <b>take</b> the attacker, <b>block</b> its path, or <b>move</b> out of danger. Here, a Halberdier (Pawn) can block.", then: "Block it!" },
        { play: "g2g3", mark: "shield g1", splash: "Safe!", say: "Her path is closed. Remember: <b>look at their move before you think about yours</b>. It takes one second, and it wins battles.", then: "My turn!" },
      ],
    },
    guided: {
      title: "First Watch", what: "Three threats to stop",
      asks: ["The Golem (Rook) just moved to e8. <b>What does he want to take?</b> There's more than one good answer.", "Nyx (Queen) just moved to c7. You've seen this trick before! <b>Stop the checkmate.</b>", "The Wyvern (Knight) just landed on e5. Where would it jump next? <b>Stop it!</b>"],
      done: "The Treant (Rook) nods slowly. Next come his trials: ten sneaky threats. Each one comes from a real game where somebody missed the danger. Will you see it?",
    },
    trials: "Trials of the Watch", trialsWhat: "Ten threats that adjust to you.",
    boss: {
      piece: ["n", "b"], name: "The Wyvern", full: "the Wyvern (Knight)",
      taunt: "You'll never see me coming. Sometimes I'm hunting you. Sometimes I've left something unguarded. Can you tell which?",
      mix: [["threat", 4], ["hang", 2], ["mate1", 2]], advice: "In every position, ask what they want first. Then look at your own checks and captures.",
      won: "The Watchtower is free!", lost: "It's still circling… for now",
    },
    prize: { key: "fireflies", label: "Fireflies", text: "<b>Fireflies</b> now glow around your battlefield." },
  },
  {
    id: "pawns", land: "endgame", kind: "pawn", name: "The Long March", idea: "Pawn endgames", teacher: ["p", "w"], who: "Halberdier (Pawn)",
    story: "The great battle is over, and only a few soldiers are left. The road to the far side is long. But the smallest piece in the army has the biggest dream: <b>a pawn who gets there becomes a queen.</b>",
    puzzles: PUZZLES_PAWNS,
    lesson: {
      title: "The Halberdier's Secret", what: "See how a pawn becomes a queen",
      fen: "8/8/8/5k2/P7/8/8/6K1 w - - 0 1",
      steps: [
        { mark: "march a4", say: "I'm the smallest piece in the army. But if I reach the far side, I become a <b>Seraph (Queen)</b>!", then: "Can you make it?" },
        { play: "a4a5 f5e6", mark: "march a5", say: "Count with me. I need <b>three</b> steps to a8. Their king needs <b>four</b>. And it's my turn!", then: "Run!" },
        { play: "a5a6 e6d7 a6a7 d7c7", mark: "march a7", say: "He's so close! But he's <b>one step too late</b>.", then: "Go!" },
        { play: "a7a8q", mark: "march a8", splash: "Promoted!", say: "I did it! In a race, <b>count the steps</b>: yours, then theirs. Then you know who wins before anyone moves.", then: "What if he's in the way?" },
        { load: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", hint: "e6d6", say: "This time he's standing on my road. I can't push him away. So <b>my king goes first</b>.", then: "Lead the way!" },
        { play: "e6d6 e8d8 e5e6 d8e8 e6e7 e8f7", hint: "d6d7", say: "See how my king walks beside me, and theirs has to step aside? One more step…", then: "Hold the gate!" },
        { play: "d6d7", mark: "march e7", splash: "Unstoppable!", say: "My king guards the last square, so nobody can stop me. In the endgame, <b>your king is a fighter</b>. Use him!", then: "My turn!" },
      ],
    },
    guided: {
      title: "First Steps", what: "Three ways to win with pawns",
      asks: ["Your move. It's a race! Can you get to the far side first?", "Your move. Your pawn is stuck, because your own king is standing on its road! <b>Where should he go?</b>", "Your move. Now it's <b>their</b> pawn that's running. Send your king to catch it!"],
      done: "The Halberdier (Pawn) salutes you. Next come the trials: ten endgames that adjust to you. Some take four moves, so count carefully.",
    },
    trials: "Trials of the Road",
    boss: {
      piece: ["p", "b"], name: "The Legion Captain", full: "the Legion Captain (Pawn)",
      taunt: "I started as a foot soldier too, little general. Now a whole legion marches behind me. Eight shields. Catch me if you can.",
      mix: [["pawn", 5], ["hang", 2], ["mate1", 1]], advice: "When only pawns are left, count the steps. When there's more on the board, look at checks, captures and threats.",
      won: "The Long March is won!", lost: "The legion marches on… for now",
    },
    prize: { key: "blossom", label: "Spring blossom", text: "<b>Spring blossom</b> now drifts around your battlefield." },
  },
  {
    id: "finish", land: "endgame", kind: "finish", name: "The Final Siege", idea: "Finish the job", teacher: ["q", "w"], who: "Seraph of Light (Queen)",
    story: "The Vampire Lord (King) stands alone. The war is almost won, but many generals have let him slip away right here. The Seraph (Queen) knows how to end it: <b>build a box, and make it smaller and smaller.</b>",
    lesson: {
      title: "The Seraph's Secret", what: "See how to checkmate a lone king",
      fen: "8/8/8/3k4/8/8/7Q/K7 w - - 0 1",
      steps: [
        { mark: "box", say: "He's all alone, but he can still run. Everything that glows is his <b>box</b>: every square he can reach.", then: "Make it smaller!" },
        { play: "h2f4", mark: "box", splash: "Smaller!", say: "I didn't chase him with checks. I just took squares away. See? I'm <b>a knight's jump</b> from him, so he can't touch me.", then: "Keep going" },
        { play: "d5c5 f4e4 c5b5 e4d4", mark: "box", say: "Wherever he goes, I follow, a knight's jump away. His box keeps shrinking until he's stuck at the edge.", then: "And then?" },
        { load: "k7/3Q4/8/2K5/8/8/8/8 w - - 0 1", mark: "threat d7c7", say: "<b>Careful!</b> If I stepped to c7 now, he'd have no moves. But he wouldn't be in check. That's <b>stalemate</b>, and it's a draw. All that work for nothing!", then: "So what do we do?" },
        { play: "c5b6 a8b8", hint: "d7b7", say: "I leave him one square, and <b>our king walks up</b> to help. Now I can strike right next to him, because our king protects me.", then: "Finish it!" },
        { play: "d7b7", splash: "Checkmate!", crash: true, say: "<b>Checkmate!</b> Remember the plan: <b>box him in, bring the king, then strike.</b> And always leave him a square until the very end.", then: "My turn!" },
      ],
    },
    guided: {
      title: "Three Sieges", what: "Play it out, with the Seraph (Queen) beside you",
      battles: [["rr", 4, 5], ["q", 4, 6], ["r", 5, 7]],
      asks: ["Two rooks! One holds a wall, the other gives check. Then <b>they swap jobs</b>, like climbing a ladder.", "Now just a queen. <b>Box him in, bring your king, then strike.</b> Watch out for stalemate!", "The hardest one: a single rook. Your king has to do half the work. <b>Take your time.</b>"],
      done: "The Seraph (Queen) lowers her flaming sword. You can finish a game with two rooks, a queen, or a single rook. Next come her trials, and this time his box won't glow.",
    },
    trials: "Trials of the Siege", trialsWhat: "Five sieges, played to the end.", rounds: 5, pass: 3,
    boss: {
      piece: ["k", "b"], name: "The Vampire Lord's Last Stand", full: "the Vampire Lord (King)",
      taunt: "Alone? I have been alone for six hundred years. Corner me if you can. One careless move, and I slip away forever.",
      mix: [["finish", 3], ["mate1", 3], ["pawn", 2]], advice: "When he's alone, box him in and bring your king. Otherwise, look at every check.",
      won: "The war is won!", lost: "He slipped away… for now",
    },
    prize: { key: "starlight", label: "Starlight", text: "<b>Starlight</b> now shines around your battlefield." },
  },
];

// Realms still to be built. The map shows them greyed out.
const COMING = [
  { land: "attack", name: "The Void Rift", idea: "Skewers", teacher: ["q", "b"] },
  { land: "attack", name: "The Hidden Blade", idea: "Discovered attacks", teacher: ["q", "w"] },
  { land: "attack", name: "The King's Gambit", idea: "Sacrifices", teacher: ["k", "w"] },
];

// The map, top to bottom.
const LANDS = [
  { id: "attack", name: "Attack", what: "Win pieces and trap kings" },
  { id: "defense", name: "Defense", what: "See danger coming" },
  { id: "endgame", name: "Endgame", what: "Turn a good game into a win" },
];
