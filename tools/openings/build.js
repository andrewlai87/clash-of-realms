// Rebuilds js/openings.js from the Lichess openings list (CC0):
//   https://github.com/lichess-org/chess-openings  (a.tsv ... e.tsv)
// node tools/openings/build.js <folder with the .tsv files>
var fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "../..");
var E = global.Engine = require(ROOT + "/js/engine.js"), key = require(ROOT + "/js/openings.js").key;
var SKIP = /^(Bongcloud Attack|Formation|Paleface Attack|Lasker Simul Special|Global Opening)$/;      // jokes and leftovers
var DEEP = 20;                                       // half-moves; nobody needs to be told later than that
var families = {}, seen = {}, n = 0;

function find(g, san) {
  var s = san.replace(/[+#?!]/g, "");
  if (/^O-O/.test(s)) return g.legalMoves().filter(function (m) { return g.board[m.from][1] === "k" && m.to - m.from === (s === "O-O" ? 2 : -2); })[0];
  var m = s.match(/^([KQRBN]?)([a-h]?)([1-8]?)x?([a-h][1-8])(?:=([QRBN]))?$/);
  return g.legalMoves().filter(function (v) {
    var from = E.sqName(v.from);
    return g.board[v.from][1] === (m[1] || "P").toLowerCase() && E.sqName(v.to) === m[4] && (!m[2] || from[0] === m[2]) && (!m[3] || from[1] === m[3]) && (!m[5] || v.promo === m[5].toLowerCase());
  })[0];
}

"abcde".split("").forEach(function (f) {
  fs.readFileSync(path.join(process.argv[2], f + ".tsv"), "utf8").trim().split("\n").slice(1).forEach(function (row) {
    var cell = row.split("\t"), name = cell[1].split(":")[0].replace(/, .*/, "").replace(/ (Accepted|Declined)$/, ""), g = new E.Game();
    var moves = cell[2].split(" ").filter(function (w) { return !/^\d+\.$/.test(w); });
    if (SKIP.test(name) || moves.length > DEEP) return;
    moves.forEach(function (s) { var m = find(g, s); if (!m) throw new Error(row + " at " + s); g.make(m); });
    var k = key(g);
    if (seen[k] && seen[k] !== name) return;
    if (seen[k]) return;
    seen[k] = name; n++;
    (families[name] = families[name] || []).push(k);
  });
});

var file = ROOT + "/js/openings.js", src = fs.readFileSync(file, "utf8"), a = src.indexOf("/*LIST*/"), b = src.indexOf("/*END*/");
fs.writeFileSync(file, src.slice(0, a) + "/*LIST*/{\n" + Object.keys(families).sort().map(function (k) { return "    " + JSON.stringify(k) + ": \"" + families[k].join(" ") + "\""; }).join(",\n") + "\n  }" + src.slice(b));
console.log(n + " positions, " + Object.keys(families).length + " openings, " + Math.round(fs.statSync(file).size / 1024) + " KB");
