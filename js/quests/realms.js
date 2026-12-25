"use strict";

/*
 * realms.js — the campaign as data: each realm's story, lesson, puzzles, boss
 * and prize. quests.js plays them. Lesson steps run in order; `play` lists the
 * moves to be made, `load` sets up a new position, and `mark` lights up an
 * idea (see Ideas.markFor). A realm is taught from its teacher's own side.
 *
 * The moves of the teacher's side are the player's to make. `turns` has one
 * entry for each: `ask` invites the move, `miss` says why another one misses
 * the point (looked up by move, then by the kind of piece moved, then "other"),
 * `or` is a second right answer, and `same` holds moves that are just as good
 * but would take the lesson somewhere else. Moves that lose a piece or the
 * game are shown on the board instead (see explainMiss).
 */
const REALMS = [
  {
    id: "forks", land: "attack", kind: "fork", name: "The Twin Flames", idea: "Forks", teacher: ["n", "w"], who: "Sun Phoenix (Knight)",
    story: "The Vampire Lord (King) has seized the Twin Flames, home of the Sun Phoenix (Knight). She can win it back, with your help. Her secret: <b>never strike one enemy when you can strike two.</b>",
    puzzles: PUZZLES_FORKS,
    lesson: {
      title: "The Phoenix's Secret", what: "See how a fork works",
      fen: "4k3/p4ppp/q7/3N4/8/8/PPP2PPP/4K3 w - - 0 1",
      turns: {
        d5c7: { ask: "<b class='q-go'>Your move: jump me to c7!</b>", miss: {
          n: "From there, I'm not attacking two big targets at once. Land me on <b>c7</b>!",
          other: "The fork is mine to make. Send <b>me</b>, the Phoenix (Knight), to <b>c7</b>!" } },
        c7a6: { ask: "<b class='q-go'>Take her!</b>", miss: {
          n: "Nyx (Queen) is still in danger, and I can reach her from here. Where is she standing?",
          other: "That gives Nyx (Queen) time to run! I'm attacking her right now. <b>Take her with me!</b>" } },
      },
      steps: [
        { say: "My secret is called a <b>fork</b>: one piece attacks <b>two targets at the same time</b>.", then: "Show me" },
        { hint: "d5c7", say: "I'm on d5, and I can jump to c7. Before I go, look: what could I attack from there?" },
        { play: "d5c7", mark: "fork", splash: "Fork!", say: "<b>Check!</b> And I'm attacking Nyx (Queen) too. Two targets, one Phoenix (Knight).", then: "What happens next?" },
        { play: "e8f8", mark: "fork", say: "A king in check must get safe first, so the Vampire Lord (King) ran. And Nyx (Queen) is still standing there…" },
        { play: "c7a6", fight: true, say: "Remember this: <b>forks with check are the strongest</b>, because the enemy must deal with the check first. And I'm not the only one who can do it. Any piece can fork, even a pawn!", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "First Flight", what: "Three puzzles with the Phoenix (Knight)",
      asks: ["Your move. The Phoenix (Knight) has one jump that attacks two targets. Find it!", "Your move. Where can the Phoenix (Knight) strike twice?", "Your move. Where can the Phoenix (Knight) strike twice?"],
      done: "The Phoenix (Knight) is impressed. Next come her trials: five puzzles that adjust to you. Other pieces can fork too!",
    },
    trials: "Trials of Fire",
    boss: {
      piece: ["k", "b"], name: "The Vampire Lord", full: "the Vampire Lord (King)",
      taunt: "You learned one trick, general? I have six shields, and I won't tell you <i>which</i> trick breaks each one.",
      mix: [["fork", 3], ["hang", 2], ["mate1", 1]],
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
      turns: {
        f1b5: { ask: "<b class='q-go'>Your move: send me to b5!</b>", miss: {
          d4d5: "Don't chase it yet, or it will just fly away. <b>Freeze it first</b>: send me to b5!",
          b: "From there, I'm not looking through the Wyvern (Knight) at its king. Line me up with both of them, on <b>b5</b>.",
          other: "The Wyvern (Knight) is still free to fly. Freeze it: send <b>me</b>, the Archmage (Bishop), to <b>b5</b>!" } },
        d4d5: { ask: "<b class='q-go'>Your move: attack it with somebody small!</b>", miss: {
          b5c6: "That's only a trade, because he takes me back. Keep the chain on, and let somebody <b>smaller</b> attack it!",
          b: "I'm already doing my part, holding it in place. Let somebody <b>smaller</b> attack it!",
          other: "The Wyvern (Knight) is stuck, so go after it! Which Halberdier (Pawn) can <b>attack</b> it?" } },
        d5c6: { ask: "<b class='q-go'>Take the Wyvern (Knight)!</b>", or: "b5c6", miss: {
          other: "Don't wait, or it might still get away! Who can <b>take</b> it right now?" } },
      },
      steps: [
        { say: "My secret is called a <b>pin</b>: freeze a piece in place, so it can't run away.", then: "Show me" },
        { hint: "f1b5", say: "I'm on f1, and I can reach b5. From there I'd look straight through the Wyvern (Knight), at the king behind it." },
        { play: "f1b5", mark: "pin c6", splash: "Pinned!", say: "The Wyvern (Knight) is chained! If it flew away, its king would be in check, and <b>that's against the rules</b>.", then: "What happens next?" },
        { play: "e8d7", mark: "pin c6", say: "The Vampire Lord (King) runs over to protect it. But the Wyvern (Knight) still can't move…" },
        { play: "d4d5", mark: "pin c6", splash: "No escape!", say: "<b>When something is pinned, attack it again!</b> Even a little Halberdier (Pawn) will do.", then: "What happens next?" },
        { play: "h7h6", mark: "pin c6", say: "There's nothing they can do. It's stuck." },
        { play: "d5c6", fight: true, say: "Remember this: a pinned piece can't run, and it's <b>a terrible guard</b>, because it can't take back. Bishops, rooks and queens can all pin.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "First Sparks", what: "Three puzzles, three ways to use a pin",
      asks: ["Your move. Which enemy piece could you freeze in front of its king?", "Your move. One of their pieces is <b>already pinned</b>. Attack it!", "Your move. One of their guards is pinned, so it <b>can't take back</b>. What can you take?"],
      done: "The Archmage (Bishop) nods. You've used a pin all three ways: freeze it, attack it, and take what it can't protect. Next come his trials: five puzzles that adjust to you.",
    },
    trials: "Trials of Lightning",
    boss: {
      piece: ["q", "b"], name: "Nyx, Queen of Night", full: "Nyx (Queen)",
      taunt: "My wings can carry me anywhere, general. I have six shields, and one trick won't be enough to hold me.",
      mix: [["pin", 3], ["fork", 2], ["hang", 1]],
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
      turns: {
        e1e8: { ask: "<b class='q-go'>Your move: smash through to e8!</b>", miss: {
          r: "I have to reach <b>the back row</b>, right beside him. Send me all the way to <b>e8</b>!",
          other: "That gives him time to open a door. Strike now: send <b>me</b>, the Treant (Rook), to <b>e8</b>!" } },
      },
      steps: [
        { say: "Walls keep enemies out. But they can also keep a king <b>in</b>.", then: "Show me" },
        { mark: "trap", say: "Look at the Vampire Lord (King). His own Legionnaires (Pawns) block every step forward. He can only shuffle along his back row.", then: "And then?" },
        { hint: "e1e8", say: "That row is called the <b>back rank</b>. Nobody is guarding it, and I can reach it from e1." },
        { play: "e1e8", mark: "trap", splash: "Checkmate!", crash: true, say: "<b>Checkmate!</b> He can't go forward, and I cover his whole row. This is a <b>back-rank mate</b>.", then: "How do I stay safe?" },
        { hint: "g1h2", say: "Now look at your own High King. One Halberdier (Pawn) stepped up to h3, so there's an open door at h2. <b>Give your king a way out</b>, and this can't happen to you.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "Breaking the Wall", what: "Three checkmates with the Treant (Rook)",
      asks: ["Your move. One move wins the battle. Can the Treant (Rook) reach the back row?", "Your move. Find the checkmate!", "Your move. This one takes <b>two moves</b>. Clear the way first!"],
      done: "The Treant (Rook) rumbles with joy. Next come his trials: five puzzles that adjust to you. Watch out, because some take two or three moves.",
    },
    trials: "Trials of Stone",
    boss: {
      piece: ["r", "b"], name: "The Magma Golem", full: "the Golem (Rook)",
      taunt: "I AM the wall. Six shields guard this keep, and knocking on the front door won't break them all.",
      mix: [["back", 3], ["fork", 2], ["hang", 1]],
      won: "The Fallen Keep is free!", lost: "The wall still stands… for now",
    },
    prize: { key: "leaves", label: "Forest leaves", text: "<b>Forest leaves</b> now swirl around your battlefield." },
  },
  {
    id: "skewers", land: "attack", kind: "skewer", name: "The Void Rift", idea: "Skewers", teacher: ["q", "b"], who: "Nyx, Queen of Night (Queen)",
    story: "Nyx (Queen) makes you an offer: lead her Legion for a day, and she'll teach you her favorite trick. Dare you enter the Void Rift? Her secret: <b>aim at the big one, and win the one behind.</b>",
    puzzles: PUZZLES_SKEWERS,
    lesson: {
      title: "Nyx's Secret", what: "See how a skewer works",
      fen: "3q4/5p1k/6pp/4K3/8/8/1Q3PPP/8 b - - 0 1",
      turns: {
        d8h8: { ask: "<b class='q-go'>Your move: strike from h8!</b>", miss: {
          q: "From there, I'm not aiming through him at the Seraph (Queen). Put me on <b>their line</b>, at h8.",
          other: "The skewer is mine to make. Send <b>me</b>, Nyx (Queen), to <b>h8</b>!" } },
        h8b2: { ask: "<b class='q-go'>Take her!</b>", miss: {
          q: "The Seraph (Queen) is still there, at the far end of my line. Take her on <b>b2</b>!",
          other: "Don't give her time to run! The Seraph (Queen) is at the far end of my line, on <b>b2</b>." } },
      },
      steps: [
        { say: "So, you came. Today you lead <b>my</b> army, general. Look closely: the High King and his Seraph (Queen) are standing <b>in one line</b>.", then: "I see it!" },
        { hint: "d8h8", say: "He's in front, and she's behind him. From h8, I can strike straight down that line." },
        { play: "d8h8", mark: "skewer h8b2", splash: "Skewer!", say: "<b>Check!</b> He's a king, so he <b>has</b> to move out of the way. And who is standing behind him?", then: "What happens next?" },
        { play: "e5e4", mark: "skewer h8b2", say: "He ran. And now there's nothing between me and the Seraph (Queen)." },
        { play: "h8b2", fight: true, say: "A <b>skewer</b> is a pin turned around. In a pin, the small piece is in front and it's stuck. In a skewer, <b>the big piece is in front, and it has to run</b>. Queens, rooks and bishops can all do it.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "Three Dark Lances", what: "Skewers with a queen, a rook and a bishop",
      asks: ["You lead the Legion now. The High King is standing in line with his Seraph (Queen). <b>Strike through him!</b>", "Now the Golem (Rook). Where can he check the king, with something behind to win?", "And now the Pyromancer (Bishop). Look along the <b>slanted lines</b>."],
      done: "Nyx (Queen) almost smiles. Next come her trials: five puzzles that adjust to you. Look for two enemies in one line!",
    },
    trials: "Trials of the Void",
    boss: {
      piece: ["b", "b"], name: "The Pyromancer", full: "the Pyromancer (Bishop)",
      taunt: "Nyx taught you HER tricks? Ha! I want that Rift for myself. Six shields of fire, general. Do you even know which way to aim?",
      mix: [["skewer", 3], ["pin", 2], ["fork", 1]], advice: "Look for two enemy pieces in one line, or one move that hits two targets.",
      won: "The Void Rift is safe!", lost: "The fire still burns… for now",
    },
    prize: { key: "void", label: "Void wisps", text: "<b>Void wisps</b> now drift around your battlefield." },
  },
  {
    id: "reveals", tricky: true, land: "attack", kind: "reveal", name: "The Hidden Blade", idea: "Discovered attacks", teacher: ["q", "w"], who: "Seraph of Light (Queen)",
    story: "Nobody has ever seen the Seraph (Queen) draw her flaming sword. By the time they notice, it's too late. Her secret: <b>hide behind a friend, and let your friend step aside.</b>",
    puzzles: PUZZLES_REVEALS,
    lesson: {
      title: "The Seraph's Surprise", what: "See how a discovered attack works",
      fen: "3qk3/p4ppp/8/4N3/8/8/P3QPPP/6K1 w - - 0 1",
      turns: {
        e5c6: { ask: "<b class='q-go'>Your move: find her best square!</b>", miss: {
          n: "That does give check. But from there she isn't attacking anything big. Where could she land to attack <b>Nyx (Queen)</b> too?",
          other: "My sword is still hidden. Let the <b>Phoenix (Knight)</b> jump out of my way!" } },
        c6d8: { ask: "<b class='q-go'>Take Nyx (Queen)!</b>", miss: {
          n: "The Phoenix (Knight) can do better than that. Nyx (Queen) is right there, on <b>d8</b>!",
          other: "That gives Nyx (Queen) time to run! The <b>Phoenix (Knight)</b> is attacking her right now." } },
      },
      steps: [
        { say: "I'm on e2, looking straight up at the Vampire Lord (King). But the Phoenix (Knight) is standing in my way. Or is she <b>hiding my sword?</b>", then: "Show me" },
        { say: "If she jumps away, I give check without moving at all. So she can land <b>anywhere she likes</b>. Where would she do the most damage?" },
        { play: "e5c6", mark: "reveal e5c6", splash: "Surprise!", say: "<b>Check</b>, from me! And look where the Phoenix (Knight) landed: she's attacking Nyx (Queen). <b>That's two attacks in one move.</b>", then: "What happens next?" },
        { play: "e8f8", mark: "fork", say: "The Vampire Lord (King) had to get out of check, so he had no time to save Nyx (Queen)." },
        { play: "c6d8", fight: true, say: "That's a <b>discovered attack</b>. When one piece is standing in front of another, ask: <b>what happens if it steps aside?</b> And watch out, because the enemy can hide a blade too.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "Drawing the Blade", what: "Three surprises to spring",
      asks: ["The Phoenix (Knight) is standing in front of your Archmage (Bishop). If she jumps away, it's check! <b>So where should she land?</b>", "This time your Treant (Rook) is in front of the Archmage (Bishop). Move him <b>with check</b>, and see who can't get away.", "Your Archmage (Bishop) is in front of a Treant (Rook). When he moves, it's check, so <b>he can take what he likes!</b>"],
      done: "The Seraph (Queen) sheathes her sword. Next come her trials: five puzzles that adjust to you. Look for your own pieces standing in each other's way!",
    },
    trials: "Trials of the Blade",
    boss: {
      piece: ["q", "b"], name: "Nyx in the Shadows", full: "Nyx (Queen)",
      taunt: "You think you're the only one who can hide, general? I AM the shadow. Six shields, and you won't see a single one coming.",
      mix: [["reveal", 3], ["fork", 2], ["hang", 1]], advice: "Ask what happens if one of your pieces steps aside. Then look at checks, captures and threats.",
      won: "The Hidden Blade is yours!", lost: "She melted back into the dark… for now",
    },
    prize: { key: "feathers", label: "Seraph feathers", text: "<b>Seraph feathers</b> now float around your battlefield." },
  },
  {
    id: "gifts", tricky: true, land: "attack", kind: "gift", name: "The King's Gambit", idea: "Sacrifices", teacher: ["k", "w"], who: "High King",
    story: "A greedy Wyvern (Knight) guards the king's stolen gold, and it swallows anything you put in front of it. The High King has a plan. His secret: <b>give up something good to win something better.</b>",
    puzzles: PUZZLES_GIFTS,
    lesson: {
      title: "The King's Secret", what: "See how a sacrifice works",
      fen: "1r3r1k/4Nppp/8/p6Q/1p6/3R4/PP3PPP/6K1 w - - 0 1",
      turns: {
        h5h7: { ask: "<b class='q-go'>Your move: be brave, and strike on h7!</b>", miss: {
          q: "That's a careful move, and he stays safe in his corner. This time, be brave: <b>h7</b>!",
          other: "That leaves him safe in his corner. This time, let the <b>Seraph (Queen)</b> be brave: <b>h7</b>!" } },
        d3h3: { ask: "<b class='q-go'>Find the checkmate!</b>", miss: {
          r: "The right piece, but not the right square. Which one puts him <b>in check</b>?",
          other: "He can still slip away. Your <b>Treant (Rook)</b> has a clear road. Where can he give check?" } },
      },
      steps: [
        { say: "The hardest thing a king ever does is let go of something he loves. Look at the Vampire Lord (King), tucked away in his corner. How do we get in?", then: "Break the door?" },
        { hint: "h5h7", say: "The Seraph (Queen) can take on h7. But then he takes <b>her</b>! That sounds terrible. So before we decide, let's look <b>one move further</b>." },
        { play: "h5h7", mark: "gift h7", splash: "Sacrifice!", say: "<b>Check!</b> She's giving herself up. He has no other move, so he <b>must</b> take her.", then: "What happens next?" },
        { play: "h8h7", say: "Now he's out in the open. The Phoenix (Knight) guards his way out, and his own Legionnaire (Pawn) blocks the rest. Who can reach him?" },
        { play: "d3h3", splash: "Checkmate!", crash: true, say: "<b>Checkmate!</b> We gave up our strongest piece and won the whole battle.", then: "Can I always do that?" },
        { say: "No! Giving away a piece for nothing is just losing a piece. First, ask: <b>if they take it, what do I get?</b> If you can see the answer, be brave. If you can't, wait.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "Three Brave Gifts", what: "Give something up, and win",
      asks: ["Would you give up your <b>Seraph (Queen)</b> to win the whole battle? Look at the enemy's back row.", "Now it's a Treant's (Rook's) turn to be brave. <b>Which wall can he smash?</b>", "Not every gift ends in checkmate. Give up your Treant (Rook), then look for a <b>fork</b>!"],
      done: "The High King bows to you. Next come his trials: five puzzles that adjust to you. Always look one move further!",
    },
    trials: "Trials of Courage",
    boss: {
      piece: ["n", "b"], name: "The Greedy Wyvern", full: "the Greedy Wyvern (Knight)",
      taunt: "Gold! Rooks! Queens! I eat them ALL. Go on, general, feed me something. I have six shields and a very big belly.",
      mix: [["gift", 3], ["back", 1], ["mate1", 2]], advice: "Look at every check, even the ones that seem too expensive. Then ask: if they take it, what do I get?",
      won: "The king's gold is won back!", lost: "It's still hungry… for now",
    },
    prize: { key: "gold", label: "Royal gold dust", text: "<b>Royal gold dust</b> now sparkles around your battlefield." },
  },
  {
    id: "threats", land: "defense", kind: "threat", name: "The Watchtower", idea: "Spot the threat", teacher: ["r", "w"], who: "Ancient Treant (Rook)",
    story: "Wyverns (Knights) are circling the Watchtower. The Ancient Treant (Rook) has guarded it for a thousand years, and he has never been surprised. His secret: <b>every time the enemy moves, ask what they want.</b>",
    puzzles: PUZZLES_THREATS,
    lesson: {
      title: "The Watcher's Secret", what: "See how to spot a threat",
      fen: "r5k1/5ppp/8/q7/6n1/2P5/PP3PPP/2B2RK1 b - - 0 1",
      turns: {
        g2g3: { ask: "<b class='q-go'>Your move: block her at g3!</b>", or: "f2f4", miss: {
          r: "That gives our king a way out, but she still crashes in on h2. Can you <b>shut her out</b> completely?",
          other: "She can still reach h2! Put a Halberdier (Pawn) in her way, on <b>g3</b>." } },
      },
      steps: [
        { say: "Every enemy move has a reason. So before you do anything, ask one question: <b>what do they want?</b>", then: "Show me" },
        { play: "a5c7", say: "Nyx (Queen) just slid over to c7. She didn't take anything. She didn't give check. So why did she move?", then: "What does she want?" },
        { mark: "threat! c7h2", splash: "Danger!", say: "There! She wants to strike at h2, right beside our king. The Wyvern (Knight) is backing her up, so it would be <b>checkmate</b>.", then: "What can we do?" },
        { hint: "g2g3", mark: "threat! c7h2", say: "There are three ways to stop a threat: <b>take</b> the attacker, <b>block</b> its path, or <b>move</b> out of danger. Here, a Halberdier (Pawn) can block." },
        { play: "g2g3", mark: "shield g1", splash: "Safe!", say: "Her path is closed. Remember: <b>look at their move before you think about yours</b>. It takes one second, and it wins battles.", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "First Watch", what: "Three threats to stop",
      asks: ["The Golem (Rook) just moved to e8. <b>What does he want to take?</b> There's more than one good answer.", "Nyx (Queen) just moved to c7. You've seen this trick before! <b>Stop the checkmate.</b>", "The Wyvern (Knight) just landed on e5. Where would it jump next? <b>Stop it!</b>"],
      done: "The Treant (Rook) nods slowly. Next come his trials: five sneaky threats. Each one comes from a real game where somebody missed the danger. Will you see it?",
    },
    trials: "Trials of the Watch", trialsWhat: "Five threats that adjust to you.",
    boss: {
      piece: ["n", "b"], name: "The Wyvern", full: "the Wyvern (Knight)",
      taunt: "You'll never see me coming. Sometimes I'm hunting you. Sometimes I've left something unguarded. Can you tell which?",
      mix: [["threat", 3], ["hang", 2], ["mate1", 1]], advice: "In every position, ask what they want first. Then look at your own checks and captures.",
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
      turns: {
        a4a5: { ask: "<b class='q-go'>Your move: march me to a5!</b>", miss: {
          k: "Your king is too far away to help. In a race, <b>every step counts</b>, so push me to <b>a5</b>!" } },
        a5a6: { ask: "<b class='q-go'>Your move: keep me running!</b>", miss: {
          k: "That's a step wasted, and now he can catch me! Push <b>me</b> forward." } },
        a6a7: { ask: "<b class='q-go'>Don't slow down! One more step.</b>", miss: {
          k: "That's a step wasted, and now he can catch me! Push <b>me</b> forward." } },
        a7a8q: { ask: "<b class='q-go'>Your move: take me to the far side!</b>", miss: {
          p: "I made it! But you can choose what I become, so pick <b>the strongest piece</b>: a Seraph (Queen).",
          k: "Don't stop now! I'm <b>one step</b> from the far side." } },
        e6d6: { ask: "<b class='q-go'>Your move: lead with your king, to d6!</b>", same: { e6f6: "It's the same trick on the other side of the road. Let's take <b>d6</b> this time, so I can show you the rest." }, miss: {
          k: "That's a step back, and he'll stay right there on my road. Your king has to walk <b>ahead of me</b>: d6!" } },
        e5e6: { ask: "Your king has cleared the way. Now bring me up to <b>e6</b>!", miss: {
          k: "Your king is already in the perfect place. It's <b>my</b> turn to step up beside him." } },
        e6e7: { ask: "Again! Push me to <b>e7</b>, and make him step aside.", miss: {
          k: "Keep your king there. Push <b>me</b> forward, and he'll have to step aside!" } },
        d6d7: { ask: "<b class='q-go'>Your move: guard my last square from d7!</b>", miss: {
          k: "Look out, now he takes me! From <b>d7</b>, your king guards me <b>and</b> my last square.",
          p: "He's still guarding that square, so he takes me. First, bring your king to <b>d7</b>." } },
      },
      steps: [
        { mark: "march a4", say: "I'm the smallest piece in the army. But if I reach the far side, I become a <b>Seraph (Queen)</b>!" },
        { play: "a4a5 f5e6", mark: "march a5", say: "Count with me. I need <b>three</b> steps to a8. Their king needs <b>four</b>. And it's my turn!" },
        { play: "a5a6 e6d7 a6a7 d7c7", mark: "march a7", say: "He's so close! But he's <b>one step too late</b>." },
        { play: "a7a8q", mark: "march a8", splash: "Promoted!", say: "I did it! In a race, <b>count the steps</b>: yours, then theirs. Then you know who wins before anyone moves.", then: "What if he's in the way?" },
        { load: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1", hint: "e6d6", say: "This time he's standing on my road. I can't push him away. So <b>my king goes first</b>." },
        { play: "e6d6 e8d8 e5e6 d8e8 e6e7 e8f7", hint: "d6d7", say: "See how my king walks beside me, and theirs has to step aside? One more step…" },
        { play: "d6d7", mark: "march e7", splash: "Unstoppable!", say: "My king guards the last square, so nobody can stop me. In the endgame, <b>your king is a fighter</b>. Use him!", then: "On to the puzzles!" },
      ],
    },
    guided: {
      title: "First Steps", what: "Three ways to win with pawns",
      asks: ["Your move. It's a race! Can you get to the far side first?", "Your move. Your pawn is stuck, because your own king is standing on its road! <b>Where should he go?</b>", "Your move. Now it's <b>their</b> pawn that's running. Send your king to catch it!"],
      done: "The Halberdier (Pawn) salutes you. Next come the trials: five endgames that adjust to you. Some take four moves, so count carefully.",
    },
    trials: "Trials of the Road",
    boss: {
      piece: ["p", "b"], name: "The Legion Captain", full: "the Legion Captain (Pawn)",
      taunt: "I started as a foot soldier too, general. Now a whole legion marches behind me. Six shields. Catch me if you can.",
      mix: [["pawn", 3], ["hang", 2], ["mate1", 1]], advice: "When only pawns are left, count the steps. When there's more on the board, look at checks, captures and threats.",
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
      turns: {
        h2f4: { ask: "<b class='q-go'>Your move: shrink it! Try standing a knight's jump away from him.</b>", miss: {
          q: "Now his box is <b>{box}</b> squares, and it can be smaller. Try a knight's jump away from him, on <b>f4</b>.",
          k: "Our king will help later. First, squeeze him with <b>me</b>, from <b>f4</b>." } },
        f4e4: { ask: "He ran to c5. <b>Follow him</b>, a knight's jump away!", miss: {
          q: "Now his box is <b>{box}</b> squares, and it can be smaller. Follow him to <b>e4</b>.",
          k: "Keep squeezing with <b>me</b>. Our king's turn will come. Follow him to <b>e4</b>!" } },
        e4d4: { ask: "Now he's on b5. <b>Follow him again!</b>", miss: {
          q: "Now his box is <b>{box}</b> squares, and it can be smaller. Follow him to <b>d4</b>.",
          k: "Keep squeezing with <b>me</b>. Our king's turn will come. Follow him to <b>d4</b>!" } },
        c5b6: { ask: "<b class='q-go'>Your move: leave me here, and bring our king to b6!</b>", or: "c5c6", miss: {
          d7c7: "That's the <b>stalemate</b>! He can't move, but he isn't in check, so it's a draw. Leave me on d7, and bring our king.",
          k: "Our king has to come <b>closer</b> to him, not further away. Bring him to <b>b6</b>!",
          q: "I'm holding him in from here, and I can't finish it alone. Bring <b>our king</b> to <b>b6</b>!" } },
        d7b7: { ask: "<b class='q-go'>Your move: finish it on b7!</b>", miss: {
          q: "He isn't checkmated yet. Strike <b>right next to him</b>, on b7!",
          k: "Our king is already in place. Let <b>me</b> finish it, on <b>b7</b>!" } },
      },
      steps: [
        { mark: "box", say: "He's all alone, but he can still run. Everything that glows is his <b>box</b>: every square he can reach." },
        { play: "h2f4", mark: "box", splash: "Smaller!", say: "I didn't chase him with checks. I just took squares away. And from <b>a knight's jump</b> away, he can't touch me.", then: "Keep going" },
        { play: "d5c5 f4e4 c5b5 e4d4", mark: "box", say: "Wherever he goes, I follow, a knight's jump away. His box keeps shrinking until he's stuck at the edge.", then: "And then?" },
        { load: "k7/3Q4/8/2K5/8/8/8/8 w - - 0 1", mark: "threat d7c7", say: "<b>Careful!</b> If I stepped to c7 now, he'd have no moves. But he wouldn't be in check. That's <b>stalemate</b>, and it's a draw!" },
        { play: "c5b6 a8b8", hint: "d7b7", say: "I leave him one square, and <b>our king walks up</b> to help. Now I can strike right next to him, because our king protects me." },
        { play: "d7b7", splash: "Checkmate!", crash: true, say: "<b>Checkmate!</b> Remember the plan: <b>box him in, bring the king, then strike.</b> And always leave him a square until the very end.", then: "On to the sieges!" },
      ],
    },
    guided: {
      title: "Three Sieges", what: "Play it out, with the Seraph (Queen) beside you",
      battles: [["rr", 4, 5], ["q", 4, 6], ["r", 5, 7]],
      asks: ["Two rooks! One holds a wall, the other gives check. Then <b>they swap jobs</b>, like climbing a ladder.", "Now just a queen. <b>Box him in, bring your king, then strike.</b> Watch out for stalemate!", "The hardest one: a single rook. Your king has to do half the work. <b>Take your time.</b>"],
      done: "The Seraph (Queen) lowers her flaming sword. You can finish a game with two rooks, a queen, or a single rook. Next come her trials, and this time his box won't glow.",
    },
    trials: "Trials of the Siege", trialsWhat: "Three sieges, played to the end.", rounds: 3, pass: 2,
    boss: {
      piece: ["k", "b"], name: "The Vampire Lord's Last Stand", full: "the Vampire Lord (King)",
      taunt: "Alone? I have been alone for six hundred years. Corner me if you can. One careless move, and I slip away forever.",
      mix: [["finish", 2], ["mate1", 2], ["pawn", 2]], advice: "When he's alone, box him in and bring your king. Otherwise, look at every check.",
      won: "The war is won!", lost: "He slipped away… for now",
    },
    prize: { key: "starlight", label: "Starlight", text: "<b>Starlight</b> now shines around your battlefield." },
  },
];

// The map, top to bottom.
const LANDS = [
  { id: "attack", name: "Attack", what: "Win pieces and trap kings" },
  { id: "defense", name: "Defense", what: "See danger coming" },
  { id: "endgame", name: "Endgame", what: "Turn a good game into a win" },
];
