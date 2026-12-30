// Dev tool (issue 10: other versions of the game): carries stunts/map.json, which is made from the Restunts
// disassembly and so fits Stunts 1.1 only, over to another version's program, and says in a plain-text report how far
// that went. Nothing here is shipped to players and no other version's map is kept in the repository (a candidate map
// is made from the player's own files, like map.json's addresses; keep it and the report outside the checkout).
//   node tools/mapxfer.js <map.json> <1.1: a folder of the game's files, or a GAME.EXE> <other version: the same>
//        <out candidate map.json> [<out report.txt>]
// How (the contributor's method in issue 10): every procedure of 1.1 is read as its instructions with the numbers
// (addresses, immediates) left out, and looked for in the other program; where it is found whole it is "exact" and its
// instructions and labels move over one for one. Order (procedures keep their order) and the call graph (a call in a
// placed procedure says where its callee starts) settle the ones found more than once, and say where a changed one
// starts; a changed one is lined up instruction by instruction (what matches moves over, what the other version adds
// is decoded and given new labels, what it drops is listed; one that hardly lines up at all is taken whole as this
// version has it, under its name). Data symbols move by the numbers of matched instructions (each instruction that
// has a symbol's place is one confirmation; symbols do move one by one between versions, so one nobody confirms is
// only as good as its neighbours), segment starts by the relocated words and far calls, jump tables are read back
// from the other program and checked against the labels their lines name.
// The candidate map may also carry "ver": what the host does by number in 1.1 (see translate.js and dos.js).
// (Self-check: 1.1 carried onto itself must give the same map and the same translation checksum; the tool says so
// and exits with 1 if not. MAPXFER_NOSUM=1 leaves out the translation; MAPXFER_CODE=file writes it, to run headless:
//   CODE=file DATA=<the version's files> LIMIT=12000 EVERY=1000 node tools/run.js <outdir> [keys.json]
// MAPXFER_PROC=name and MAPXFER_SYM=name print how one changed procedure was lined up and who says where a symbol is.)
// For the older versions (issue 10: 4D Sports Driving of December 1990, Stunts 1.0), which link their object files in
// another order and lack or rewrite some procedures, the tool also: finds a procedure 1.1 has in its caller's segment
// and this version elsewhere (the calls 1.1 drops and this version adds in the same gap; "offset name" in an
// instruction given as text; far pointers in the code segments' data); follows this version's own code from its
// jumps and reads its jump tables as it has them; makes a procedure (zz_ver_XXXXX) of every called place that is in
// none of 1.1's, and a segment (segver_XXXX) of every far-call segment value that is none of 1.1's; lays out the
// records (structs) and the code segments' data again where they differ; and writes into "ver" what this version
// lacks (absent, nosym) and where the page's own numbers are (off, stk). The report says each of these, and for every
// procedure not found whether anything placed can reach it. MAPXFER_PAIRS=file writes every matched instruction pair.
// For Stunts 1.0 (issue 10), whose seg012 has its sprite routines in another order, compiled with another prologue,
// and whose renderer is an older writing, the tool also: sets a start right where the calls of placed procedures say
// a procedure is elsewhere than the first place it fitted, and places everything again with that given (the review,
// FORCE); takes a call to one of 1.1's far-jump thunks as a say for the procedure behind it; leaves a start found
// only by a procedure's first instructions to a longer procedure that is there, and looks on for where the procedure
// lines up best; lines a procedure written otherwise up as a whole, loosely (alignWhole); ends the code after a call
// that does not come back; gives a procedure of this version's own its segment's file and a jump where it runs on;
// takes a few places by hand (HINTS, by the program's checksum, each with why); gives a piece of a code segment's
// data the length it has in this version (seg012's table of slopes is four times as long in 1.0); and leaves a
// field out of a record where a field that is read has its place (1.0 has no car_gearratioshr8).
// MAPXFER_SEG=<1.1 paragraph> prints who says where a segment is, MAPXFER_SIM=<lo,hi,lo,hi> where else the procedures
// of a range line up, MAPXFER_DBG=1 the review.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
globalThis.X86Dec = require(path.join(ROOT, 'x86dec.js'));
const StuntsExe = require(path.join(ROOT, 'exefile.js')), translate = require(path.join(ROOT, 'translate.js'));
const dec = globalThis.X86Dec.decode;
// (the procedures' own variables the page reads from their stack frames, by their [bp+-number] in 1.1:
// hires-capture.js: transformed_shape_op's matrix, vector, drawn flag and the two cull masks; update_frame's camera. And the track editor's:
// the side and the line the keys are on, qol.js, and whether it goes on, worker.js)
const FRAMES = { transformed_shape_op: [-1116, -1066, -20, -10, -4], update_frame: [-88], load_tracks_menu_shapes: [-52, -383, -392] };

// ---------------------------------------------------------------- reading the programs
// (a folder of the game's files, as the page gets them from the player's zip, or one GAME.EXE)
function loadProg(p) {
  const files = {};
  if (fs.statSync(p).isDirectory()) { for (const f of fs.readdirSync(p)) if (/^(GAME\.EXE|EGA\.CMN|MCGA\.(HDR|DIF|COD))$/i.test(f)) files[f.toUpperCase()] = new Uint8Array(fs.readFileSync(path.join(p, f))); }
  else files['GAME.EXE'] = new Uint8Array(fs.readFileSync(p));
  const prog = StuntsExe.fromFiles(files);
  if (!prog) throw new Error('no program in ' + p + ' (GAME.EXE, or EGA.CMN with MCGA.HDR, MCGA.DIF and MCGA.COD)');
  return prog;
}
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const hx = (v, n = 5) => v == null ? '-' : v.toString(16).toUpperCase().padStart(n, '0');

// ---------------------------------------------------------------- instructions without their numbers
const NUMRE = /\b0?[0-9A-F]+h\b|\b\d+\b/g;
const sigIds = new Map();
function sigOf(d) {
  // (a displacement off bx, si or di has no sign here: a place past 8000h in the data reads as a negative one)
  const s = d.op + ' ' + d.args.map(a => a.replace(NUMRE, '#').replace(/\[((?:bx|si|di)(?:\+(?:si|di))?)-#\]/, '[$1+#]')).join(',') + (d.rel != null ? ' R' : '') + (d.far ? ' F' : '');
  let v = sigIds.get(s); if (v == null) { v = sigIds.size + 1; sigIds.set(s, v); } return v;
}
// (issue 10, Stunts 1.0: the same instruction with a variable kept elsewhere: Stunts 1.0's transformed_shape_op has
// in its own frame ([bp-682h]) what 1.1 has in the data segment ([610Ch]). The loose signature takes the two for one)
function sigLoose(d) {
  const s = 'L ' + d.op + ' ' + d.args.map(a => a.replace(NUMRE, '#').replace(/\[bp[+-]#\]|\[#\]/, 'M').replace(/\[((?:bx|si|di)(?:\+(?:si|di))?)-#\]/, '[$1+#]')).join(',') + (d.rel != null ? ' R' : '') + (d.far ? ' F' : '');
  let v = sigIds.get(s); if (v == null) { v = sigIds.size + 1; sigIds.set(s, v); } return v;
}
const sameKinds = (A, B) => A.length === B.length && A.every((o, k) => o.kind === B[k].kind);
const numOf = t => /h$/.test(t) ? parseInt(t.slice(0, -1), 16) : parseInt(t, 10);
// the numbers of one instruction, each with what it is: 'mem' ([1234h]: a place in the data), 'idx' ([bx+1234h]: a
// table in the data, or a field), 'stk' ([bp+6]), 'imm' (a plain number); seg: its segment prefix if it has one
function operands(d) {
  const out = [];
  for (const a of d.args) {
    const br = a.indexOf('['), seg = (/\b(es|cs|ss|ds):/.exec(a) || [])[1] || null;
    let m; NUMRE.lastIndex = 0;
    while ((m = NUMRE.exec(a))) {
      const v = numOf(m[0]);
      if (br < 0 || m.index < br) { out.push({ kind: 'imm', v, seg: null }); continue; }
      const inner = a.slice(br + 1, a.indexOf(']'));
      if (/bp/.test(inner)) out.push({ kind: 'stk', v, seg });
      else if (/^[0-9]/.test(inner)) out.push({ kind: 'mem', v, seg });
      else out.push({ kind: 'idx', v: a[m.index - 1] === '-' ? 0x10000 - v : v, seg });
    }
  }
  return out;
}

// (issue 10, Stunts 1.0: a few procedures cannot be told by the program's order and the first place they fit: this
// version links seg012's sprite routines in another order, has them compiled with another prologue, and has many
// that look alike (the three ways into each drawing routine). HINTS says where such a one is, by the program's
// checksum: [1.1 name, this version's address, why]. Keep it short: what the calls themselves say is found by the
// tool (see "starts set right" below), and only what no call says belongs here.)
// An entry's first word says what it places: a procedure of 1.1 (its start), a code label of 1.1 (the instruction it
// is on: the page's probes), a data symbol of 1.1 (its place in the data segment), or "symbol@procedure" (a variable
// that 1.1 keeps in the data segment and this version in that procedure's frame: its [bp+number], written to
// ver.inframe for the page).
const HINTS = {
  // Stunts 1.0 (October 1990). Its transformed_shape_op is an older writing of 1.1's (1324 instructions for 1386, a
  // third of them the same in the same order): its working variables are in its own frame, and it puts each polygon
  // into the sorted list itself, at its end, where 1.1 calls insert_newest_poly_in_poly_linked_list_40ED6.
  edf522c957c42296: [
    ['loc_250A3', 0x142AA, "the page's probe after the shape's matrix and the two cull masks are made: in 1.1 the line after var_A is set (mov [bp+var_A+2], dx; loc_250A3:); here var_A is [bp-0Eh], set at 142A4/142A7, and 142AA is where both ways on from there meet. Lined up loosely the label came out three instructions later, on one arm of a branch"],
    ['loc_25801', 0x14762, "the page's probe at the end of every primitive: in 1.1 'mov ax, transshapeprimptr / mov transshapeprimitives, ax ... cmp [bp+var_4], 0'; here the same lines with the frame's own variables: mov ax, [bp-14h] / mov [bp-424h], ax ... cmp [bp-8], 0 (14762..14770)"],
    ['transshapeprimptr@transformed_shape_op', -0x14, "where the next primitive starts, read by the page at loc_25801: 1.1 keeps it in the data segment; here it is made at 1459C..145A8 (the primitive's start + its vertex count + the paint jobs + 2, as in 1.1) and kept in [bp-14h]:[bp-12h]"],
    ['poly_linked_list_40ED6', 0x5596, "the sorted list of polygons the page walks in get_a_poly_info: here transformed_shape_op writes it itself, at 14F7B..14F92 (mov bx, polyinfonumpolys / shl bx, 1 / mov [bx+5596h], ax, the lines of 1.1's insert_newest_poly), and its 400th word, 58B6, is 1.1's word_411F6, the head, as in 1.1. No instruction that lined up reads it, and the one number that 'confirmed' it elsewhere (538h in main) is not an address"],
  ],
};
function main(FORCE, round = 0) {
  const [mapF, srcF, tgtF, outF, repF] = process.argv.slice(2);
  if (!outF) { console.error('usage: node tools/mapxfer.js <map.json> <1.1 files or GAME.EXE> <other version files or GAME.EXE> <out map.json> [report.txt]'); process.exit(2); }
  const MAP = JSON.parse(fs.readFileSync(mapF, 'utf8')), S = loadProg(srcF), T = loadProg(tgtF);
  const SREL = new Set(S.relocs), TREL = new Set(T.relocs), NT = T.img.length;
  const R = [];   // (the report's lines)
  const say = (...a) => R.push(a.join(' '));
  const same = S.img.length === T.img.length && Buffer.compare(Buffer.from(S.img), Buffer.from(T.img)) === 0;

  // ---- 1.1: every procedure's instructions, in the order of the program
  const sdec = new Map(), sd = a => { let d = sdec.get(a); if (!d) { d = dec(S.img, a); d.sig = sigOf(d); sdec.set(a, d); } return d; };
  const procs = MAP.procs.map((p, order) => {
    const ins = [];
    p.items.forEach((it, k) => { if (it[0] === 'i') { const d = sd(it[1]); ins.push({ a: it[1], len: d.len, sig: d.sig, d, k }); } });
    return { p, order, name: p.name, ins, start: ins.length ? ins[0].a : null, end: ins.length ? ins[ins.length - 1].a + ins[ins.length - 1].len : null, tmap: null, exact: false };
  });
  const coded = procs.filter(q => q.ins.length).sort((a, b) => a.start - b.start);
  coded.forEach((q, i) => { q.idx = i; });
  // ---- the other program: an instruction read at every byte (which bytes are instructions is not known yet)
  const tsig = new Int32Array(NT), tlen = new Uint8Array(NT), tdc = new Map();
  for (let a = 0; a < NT; a++) { const d = dec(T.img, a); tsig[a] = sigOf(d); tlen[a] = d.len; }
  const td = a => { let d = tdc.get(a); if (!d) { d = dec(T.img, a); tdc.set(a, d); } return d; };
  const bySig = new Map();
  for (let a = 0; a < NT; a++) { let l = bySig.get(tsig[a]); if (!l) bySig.set(tsig[a], l = []); l.push(a); }
  // (the signatures the lining up goes by: the strict ones, or for one procedure at a time the loose ones)
  let TS = tsig, LOOSE = false, tsigL = null; const SG = x => LOOSE ? (x.sigL || (x.sigL = sigLoose(x.d))) : x.sig;
  const loosely = f => { if (!tsigL) { tsigL = new Int32Array(NT); for (let a = 0; a < NT; a++) tsigL[a] = sigLoose(td(a)); } TS = tsigL; LOOSE = true; try { return f(); } finally { TS = tsig; LOOSE = false; } };
  const gapAfter = (q, i) => q.ins[i + 1].a - (q.ins[i].a + q.ins[i].len);   // (bytes that are not instructions: tables, padding)
  // the whole procedure at t0, instruction for instruction with the same gaps -> its instructions' places, or null
  // (padding: the compiler puts a nop before some labels to keep them on even addresses, so where the code has
  // moved by an odd number of bytes a nop comes or goes; one such byte more or less between two instructions is
  // still the same code)
  const NOP = sigOf(dec(new Uint8Array([0x90, 0x90]), 0));
  function step(q, i, t) {   // (where the i-th instruction is, given the one before it ended at t; -1: not there)
    const g = i ? gapAfter(q, i - 1) : 0, sg = SG(q.ins[i]);
    if (t + g >= 0 && t + g < NT && TS[t + g] === sg) return t + g;
    if (!i || sg === NOP) return -1;
    if (g === 0 && T.img[t] === 0x90 && TS[t + 1] === sg) return t + 1;
    if (g === 1 && S.img[q.ins[i].a - 1] === 0x90 && TS[t] === sg) return t;
    // (issue 10: two such bytes in 1.1 and none here. A jump the assembler made short after leaving room for a near
    // one is followed by two nops; December 1990's run_game has a short one from the start before loc_21D2C, and the
    // three instructions there, the page's own camera at the start of a replay among them, were not lined up)
    if (g === 2 && S.img[q.ins[i].a - 1] === 0x90 && S.img[q.ins[i].a - 2] === 0x90 && TS[t] === sg) return t;
    return -1;
  }
  function tryAt(q, t0) {
    let t = t0; const out = new Array(q.ins.length);
    for (let i = 0; i < q.ins.length; i++) {
      t = step(q, i, t); if (t < 0) return null;
      out[i] = t; t += tlen[t];
    }
    return out;
  }
  function chain(q, i, t, k) {   // (k instructions from the i-th match at t)
    for (let j = 0; j < k; j++) {
      if (j) { t = step(q, i + j, t); if (t < 0) return false; }
      else if (t < 0 || t >= NT || TS[t] !== SG(q.ins[i])) return false;
      t += tlen[t];
    }
    return true;
  }
  for (const q of coded) { q.cand = (bySig.get(q.ins[0].sig) || []).filter(t => tryAt(q, t)); q.whole = q.cand.length; }

  // ---- where 1.1 addresses are in the other program, as said by matched instructions: jump and call targets, far
  // calls, jump tables read through cs (votes: 1.1 address -> other address -> how many say so)
  const votes = new Map(), gapVotes = new Map(), segVotes = new Map(), paraS = a => { let p = null; for (const [s0, pp] of MAP.segs) if (s0 <= a) p = pp; return p; };
  const vote = (m, k, v) => { let x = m.get(k); if (!x) m.set(k, x = new Map()); x.set(v, (x.get(v) || 0) + 1); };
  const best = (m, k) => { const x = m.get(k); if (!x) return null; let b = null, n = 0, tot = 0; for (const [v, c] of x) { tot += c; if (c > n) { n = c; b = v; } } return { v: b, n, tot }; };
  const tFar = new Map();   // (this version's segment values in far calls -> the lowest place called there)
  const notOurs = new Set();
  const csRefs = [];
  const nameSa = new Map(Object.entries(MAP.a2l).map(([x, n]) => [n, +x])), offPending = [];
  function offVotes() {   // (cast once the segment's value in this version is known)
    for (let i = offPending.length - 1; i >= 0; i--) { const [sa, ps, off, off1] = offPending[i], b = best(segVotes, ps); if (!b || ps * 16 + off1 !== sa) continue; vote(votes, sa, b.v * 16 + off); offPending.splice(i, 1); }
  }
  // (issue 10, Stunts 1.0: 1.1 reaches some procedures of other segments through a far jump in seg012 (the
  // file_load_shape2d_*_thunk ones); Stunts 1.0 has no such jumps and calls the procedures themselves. A call to a
  // thunk in 1.1 that lines up with a call to a place that is no far jump here says where the procedure behind the
  // thunk is, and which segment it is in: not the thunk, and not seg012)
  const thunkTo = new Map();
  for (const q of coded) if (q.ins.length === 1 && q.ins[0].d.op === 'jmp' && q.ins[0].d.far) thunkTo.set(q.start, q.ins[0].d.far[0] * 16 + q.ins[0].d.far[1]);
  const behind = (sa, tb) => { if (!thunkTo.has(sa) || tb < 0 || tb >= NT) return null; const d = td(tb); return d.op === 'jmp' && d.far ? null : thunkTo.get(sa); };
  const tCalls = new Set();   // (where this version's calls go, from every placed instruction)
  const tblSites = [];   // (jumps through a table in the code segment: [1.1 instruction, other instruction])
  const SEGDBG = process.env.MAPXFER_SEG ? parseInt(process.env.MAPXFER_SEG, 16) : null;   // (debugging: who says where a segment of 1.1 is)
  function castVotes(q, from = 0) {
    if (SEGDBG != null) { const before = new Map(segVotes.get(SEGDBG) || []); castVotes0(q, from); for (const [v, c] of segVotes.get(SEGDBG) || []) if (c !== (before.get(v) || 0)) console.log('[seg]', hx(SEGDBG, 4), '->', hx(v, 4), '+' + (c - (before.get(v) || 0)), 'by', q.name, 'at', hx(q.t0)); return; }
    castVotes0(q, from);
  }
  function castVotes0(q, from = 0) {
    for (let i = from; i < q.ins.length; i++) {
      const t = q.tmap[i]; if (t == null) continue;
      const s = q.ins[i], a = s.d, b = td(t);
      if (a.rel != null && b.rel != null) vote(votes, a.rel, b.rel);
      { const ta = a.rel != null ? a.rel : a.far ? a.far[0] * 16 + a.far[1] : null, tb = b.rel != null ? b.rel : b.far ? b.far[0] * 16 + b.far[1] : null; if (ta != null && tb != null && (MAP.a2l[ta] == null || q.p.items[s.k].length > 2)) notOurs.add(tb); }   // (a place the 1.1 map itself has no procedure at)
      const thx = a.far && b.far ? behind(a.far[0] * 16 + a.far[1], b.far[0] * 16 + b.far[1]) : null;
      if (thx != null) { vote(votes, thx, b.far[0] * 16 + b.far[1]); if (paraS(thx) != null) vote(segVotes, paraS(thx), b.far[0]); }
      else if (a.far && b.far) { vote(votes, a.far[0] * 16 + a.far[1], b.far[0] * 16 + b.far[1]); vote(segVotes, a.far[0], b.far[0]); }
      // (relocated words: segment values, at the same place counted from the instruction's end)
      if (thx == null) for (let k = 1; k < s.len; k++) if (SREL.has(s.a + k) && TREL.has(t + b.len - (s.len - k))) {
        const u = t + b.len - (s.len - k); vote(segVotes, S.img[s.a + k] | S.img[s.a + k + 1] << 8, T.img[u] | T.img[u + 1] << 8);
      }
      if (a.op === 'jmp' && a.indirect && /cs:\[\w+\+/.test(a.args[0])) tblSites.push([s.a, t]);
      // (issue 10: a place in the code segment's own data that the instruction reads through cs: where 1.1 has it
      // and where this version has it)
      { const A = operands(a), B = operands(b), ps = paraS(s.a); if (ps != null && sameKinds(A, B)) A.forEach((o, k) => { if (o.seg === 'cs' && (o.kind === 'idx' || o.kind === 'mem') && o.v >= 0x40) csRefs.push([ps * 16 + o.v, ps, B[k].v]); }); }
      // (issue 10: an instruction the map gives as text with "offset name": a procedure handed on as a number. This
      // version's number there is where that procedure is in its segment: a say as good as a call's)
      const it = q.p.items[s.k], mo = it.length > 2 && /\boffset\s+([A-Za-z_]\w*)\s*$/.exec(it[2]);
      if (mo && nameSa.has(mo[1]) && !/byte ptr/.test(it[2])) { const A = operands(a), B = operands(b), k = A.findIndex(x => x.kind === 'imm' && x.v >= 0x40); if (k >= 0 && sameKinds(A, B) && paraS(nameSa.get(mo[1])) != null) offPending.push([nameSa.get(mo[1]), paraS(nameSa.get(mo[1])), B[k].v, A[k].v]); }
    }
    // (issue 10, object files linked in another order: a procedure of 1.1's own segment is called there with
    // "push cs, call near"; where this version has it in another segment the call is a far one, and the two do not
    // line up. The calls 1.1 drops and the calls this version adds between the same two matched instructions, when
    // they are as many, are taken to be the same calls: a weaker say, kept apart, and asked only for a procedure
    // that nothing else places)
    for (const t of (q.added || []).concat(q.tmap.filter(x => x != null))) { const d = td(t); if (d.op === 'call' && (d.rel != null || d.far)) tCalls.add(d.rel != null ? d.rel : d.far[0] * 16 + d.far[1]); if (d.far) { const l = d.far[0] * 16 + d.far[1]; if (!(tFar.get(d.far[0]) <= l)) tFar.set(d.far[0], l); } }
    if (q.added && q.added.length) {
      const ad = q.added.slice().sort((x, y) => x - y), n = q.ins.length, isCall = d => d.op === 'call' && (d.rel != null || d.far), tg = d => d.rel != null ? d.rel : d.far[0] * 16 + d.far[1];
      for (let i = 0; i < n;) {
        if (q.tmap[i] != null) { i++; continue; }
        let j = i; while (j < n && q.tmap[j] == null) j++;
        let lo = -1; for (let k = i - 1; k >= 0 && lo < 0; k--) if (q.tmap[k] != null) lo = q.tmap[k];
        const hi = j < n ? q.tmap[j] : Infinity;
        const A = q.ins.slice(i, j).filter(s => isCall(s.d)), B = ad.filter(t => t > lo && t < hi).map(td).filter(isCall);
        if (A.length && A.length === B.length) A.forEach((s, k) => { const x = behind(tg(s.d), tg(B[k])); vote(gapVotes, x != null ? x : tg(s.d), tg(B[k])); });
        i = j;
      }
    }
  }
  const place = (q, tmap, exact) => { q.tmap = tmap; q.exact = exact; q.t0 = tmap.find(x => x != null); if (q.added && q.added.length && (q.t0 == null || q.added[0] < q.t0)) q.t0 = Math.min(...q.added); let e = null; tmap.forEach(x => { if (x != null) e = x + tlen[x]; }); q.tEnd = Math.max(e, q.tExtra || 0); castVotes(q); };

  // ---- starts set right (issue 10, Stunts 1.0). The placing below goes by the program's order and takes the first
  // place that fits; where the calls of placed procedures say afterwards that a procedure starts elsewhere (the
  // review after the placing), the whole placing is done again with that start given: FORCE, name -> address, with
  // the hand-made HINTS for this program in it from the start. A procedure given so is placed first, lined up from
  // its address (as it is there, under its name, if hardly anything lines up), is no neighbour to go by for the
  // others (it may be out of the program's order), and its bytes are no one else's.
  const hints = same ? [] : HINTS[sha(T.img).slice(0, 16)] || [];
  if (!FORCE) { FORCE = new Map(); for (const [n, a] of hints) if (coded.some(q => q.name === n)) FORCE.set(n, a); }
  const forced = [];   // ([start, end] of each)
  const inForced = t => forced.some(([a, b]) => t >= a && t < b), forcedAfter = t => { let h = NT; for (const [a] of forced) if (a > t && a < h) h = a; return h; };
  {
    const starts = [...FORCE.values()].filter(x => x >= 0).sort((x, y) => x - y);
    for (const q of coded) {
      const t0 = FORCE.get(q.name); if (t0 == null) continue;
      if (t0 < 0) { q.cand = []; q.gone = 'the only places it fits are inside other procedures'; continue; }   // (set so by the review)
      const ex = tryAt(q, t0); let hi = NT; for (const a of starts) if (a > t0 && a < hi) hi = a;
      if (ex) { q.moved = true; place(q, ex, true); forced.push([t0, q.tEnd]); continue; }
      let al = align(q, t0, Math.min(hi, t0 + 3 * (q.end - q.start) + 400), false), how = 'the calls of placed procedures (the first place it fitted was not it)';
      if (al.matched < Math.max(1, q.ins.length * 0.3)) { al = { tmap: new Array(q.ins.length).fill(null), added: [], notes: [], matched: 0 }; tail(t0, Math.min(hi, t0 + 3 * (q.end - q.start) + 400), al.added, al.notes); how += '; WRITTEN ANEW in this version'; }
      if (!al.matched && !al.added.length) continue;
      q.added = al.added; q.notes = al.notes; q.how = how; q.tExtra = al.added.length ? Math.max(...al.added.map(x => x + tlen[x])) : 0; q.moved = true;
      place(q, al.tmap, false); forced.push([t0, q.tEnd]);
    }
    if (forced.length) for (const q of coded) if (!q.tmap) q.cand = q.cand.filter(t => !inForced(t));
  }
  // ---- placing: first the long procedures found exactly once, in order (the longest run of them that keeps the
  // order: a stray match elsewhere is dropped)
  {
    const A = coded.filter(q => !q.tmap && q.ins.length >= 6 && q.cand.length === 1), L = A.map(() => 1), P = A.map(() => -1);
    let bi = -1;
    for (let i = 0; i < A.length; i++) { for (let j = 0; j < i; j++) if (A[j].cand[0] < A[i].cand[0] && L[j] + 1 > L[i]) { L[i] = L[j] + 1; P[i] = j; } if (bi < 0 || L[i] > L[bi]) bi = i; }
    for (let i = bi; i >= 0; i = P[i]) place(A[i], tryAt(A[i], A[i].cand[0]), true);
  }
  const windowOf = q => {
    let lo = 0, hi = NT;
    for (let i = q.idx - 1; i >= 0; i--) if (coded[i].tmap && !coded[i].moved) { lo = coded[i].tEnd; break; }
    for (let i = q.idx + 1; i < coded.length; i++) if (coded[i].tmap && !coded[i].moved) { hi = coded[i].t0; break; }
    return [lo, hi];
  };
  // then the rest that are found whole: where a call says, or the only place between the neighbours, or right after
  // (before) a placed neighbour with the same gap
  function exactPass() {
    offVotes();
    for (let again = true; again;) {
      again = false;
      for (const q of coded) {
        if (q.tmap || !q.cand.length) continue;
        let [lo, hi] = windowOf(q), c = q.cand.filter(t => t >= lo && t < hi);
        // (issue 10, Stunts 1.0: a thunk is one far jump, and far jumps are found all over; it is only where its jump
        // goes to the procedure behind it, once that one is placed)
        if (thunkTo.has(q.start)) { const X = coded.find(x => x.start === thunkTo.get(q.start)); if (X) c = X.tmap ? c.filter(t => { const d = td(t); return d.far && d.far[0] * 16 + d.far[1] === X.t0; }) : []; }
        // (nor is a procedure inside one that is placed: of the many that look alike, one "fitted" on the first
        // lines of another way into sprite_putimage_transparent, which has its ways in within it)
        if (c.length && q.whole > 1) c = c.filter(t => !coded.some(x => x.tmap && x.exact && t >= x.t0 && t < x.tEnd));
        if (!c.length) continue;
        const v = best(votes, q.start), prev = coded[q.idx - 1], next = coded[q.idx + 1];
        let t = null;
        if (v && c.includes(v.v)) t = v.v;
        else if (c.length === 1 && (!v || q.ins.length >= 6)) t = c[0];
        else if (prev && prev.tmap && c.includes(prev.tEnd + q.start - prev.end)) t = prev.tEnd + q.start - prev.end;
        else if (next && next.tmap && c.includes(next.t0 - (next.start - q.start))) t = next.t0 - (next.start - q.start);
        if (t == null) continue;
        place(q, tryAt(q, t), true); again = true;
      }
    }
  }
  exactPass();

  // ---- a changed procedure, lined up from its start: instructions that match move over; where they stop matching,
  // the nearest place further on where a run of them matches again is looked for (in both programs), what 1.1 has in
  // between is dropped and what the other version has in between is decoded as added instructions
  function sweep(from, to, max) {   // (instruction after instruction from a place: their addresses, up to a byte that is none)
    const U = []; let u = from;
    while (u < to && U.length < max) { const d = td(u); if (d.bad) break; U.push(u); u += d.len; }
    return U;
  }
  function tail(t, hi, added, notes) {   // (what this version has after the last instruction that lined up, to the next procedure)
    const U = sweep(t, hi, 4000); let e = U.length;
    while (e && !/^(ret[nf]?|iret|jmp)$/.test(td(U[e - 1]).op)) e--;   // (padding, or a table's bytes read as code, after the last return or jump)
    for (let k = 0; k < e; k++) added.push(U[k]);
    if (e) notes.push(e + ' instructions after the last one that lined up, to ' + hx(U[e - 1] + tlen[U[e - 1]]) + ', taken as they are');
  }
  function align(q, t0, hi, ownTail) {
    const n = q.ins.length, tmap = new Array(n).fill(null), added = [], notes = [];
    let i = 0, t = t0;
    while (i < n) {
      const u = i ? step(q, i, t) : (TS[t] === SG(q.ins[0]) ? t : -1);
      if (u >= 0 && u < hi) { tmap[i] = u; t = u + tlen[u]; i++; continue; }
      // (1.1 has a table here, not padding: the other version's is taken to be as long, and if nothing lines up
      // after that, to be of another length or gone)
      const g = i ? gapAfter(q, i - 1) : 0;
      let data = g > 2; for (let k = 1; k <= g && !data; k++) if (S.img[q.ins[i].a - k] !== 0x90) data = true;
      let b = null;
      for (const K of [6, 4, 3]) {
        for (const st of data ? [t + g, t] : [t]) {
          const U = sweep(st, hi, 1500);
          for (let di = 0; di < n - i && (!b || di < b.cost); di++) {
            const k = Math.min(K, n - (i + di));
            for (let j = 0; j < U.length && (!b || di + j < b.cost); j++)
              if (TS[U[j]] === SG(q.ins[i + di]) && chain(q, i + di, U[j], k)) { b = { di, j, U, st, cost: di + j }; break; }
          }
          if (b) break;
        }
        if (b) break;
      }
      if (!b) break;
      for (let k = 0; k < b.j; k++) added.push(b.U[k]);
      if (data && b.st === t) notes.push('1.1 has a table of ' + g + ' bytes before ' + hx(q.ins[i].a) + '; here the bytes at ' + hx(t) + ' were read as instructions');
      i += b.di; tmap[i] = b.U[b.j]; t = tmap[i] + tlen[tmap[i]]; i++;
    }
    // (more of this version's code after the last instruction that lined up: its own too, unless 1.1 has a table
    // after the procedure's last instruction, which this version then has as well)
    const nx = coded[q.idx + 1];
    if (ownTail && (i < n || (nx && nx.start - q.end <= 2))) tail(t, hi, added, notes);
    return { tmap, added, notes, matched: tmap.filter(x => x != null).length };
  }
  // (issue 10, Stunts 1.0: a place found only by a procedure's first instructions must look like a start: after a
  // return, a jump or padding, or where a call goes. 1.1's do_mer_restext, which Stunts 1.0 does not have, "fitted"
  // on a dialog call in the middle of load_tracks_menu_shapes and took 1500 of its instructions with it)
  const startLike = t => t < 3 || [0xC3, 0xCB, 0xCF, 0x90, 0x00].includes(T.img[t - 1]) || T.img[t - 2] === 0xEB || [0xE9, 0xC2, 0xCA].includes(T.img[t - 3]) || tCalls.has(t) || segsLike.has(t);
  const segsLike = new Set();
  // (issue 10, Stunts 1.0: a procedure written otherwise in this version. The lining up above goes forward and takes
  // the nearest place where a run matches again; in a procedure whose parts were moved about or rewritten in between
  // (Stunts 1.0's transformed_shape_op is an older writing of 1.1's, with its working variables in its own frame)
  // it loses its way after the first rewritten stretch. Here the two are lined up as wholes: the longest sequence of
  // instructions both have in the same order (by the loose signatures), of which only runs of three or more one
  // after the other in both are kept. Asked only where the forward lining up found less than a third.)
  function alignWhole(q, t0, hi) {
    const U = []; for (let u = t0; u < hi && U.length < 6000;) { const d = td(u); if (d.bad) { u++; continue; } U.push(u); u += d.len; }
    let e = U.length; while (e && !/^(ret[nf]?|iret|jmp)$/.test(td(U[e - 1]).op)) e--; U.length = e;
    const n = q.ins.length, m = U.length, tmap = new Array(n).fill(null), notes = [];
    if (!m || n * m > 3e7) return { tmap, added: [], notes, matched: 0 };
    if (!tsigL) loosely(() => 0);
    const A = q.ins.map(x => x.sigL || (x.sigL = sigLoose(x.d))), B = U.map(u => tsigL[u]), W = m + 1, L = new Uint16Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = A[i] === B[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    const pr = []; for (let i = 0, j = 0; i < n && j < m;) { if (A[i] === B[j] && L[i * W + j] === L[(i + 1) * W + j + 1] + 1) { pr.push([i, j]); i++; j++; } else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) i++; else j++; }
    for (let k = 0; k < pr.length;) { let e2 = k + 1; while (e2 < pr.length && pr[e2][0] === pr[e2 - 1][0] + 1 && pr[e2][1] === pr[e2 - 1][1] + 1) e2++; if (e2 - k >= 3) for (let x = k; x < e2; x++) tmap[pr[x][0]] = U[pr[x][1]]; k = e2; }
    const got = new Set(tmap.filter(x => x != null)), added = U.filter(u => !got.has(u));
    return { tmap, added, notes, matched: got.size };
  }
  const WHOLE = '; lined up as a WHOLE, loosely (written otherwise in this version: a variable in the data in 1.1 and in the frame here counts as the same)';
  // changed procedures, in the program's order: each starts where a call into it says, else right after the one
  // before it (the same gap), else at the first place between its neighbours where its first instructions are
  const missing = [];
  for (;;) {
    let did = false;
    for (const q of coded) {
      if (q.tmap || q.gone) continue;
      const [lo, hi] = windowOf(q), v = best(votes, q.start), prev = coded[q.idx - 1];
      let t0 = null, how = '';
      if (v && v.v >= lo && v.v < hi) { t0 = v.v; how = 'a call'; }
      else if (prev && prev.tmap) {
        const g = prev.tEnd + (q.start - prev.end);
        for (const d of [0, 1, -1, 2, -2]) if (t0 == null && g + d >= lo && g + d < hi && !inForced(g + d) && chain(q, 0, g + d, Math.min(3, q.ins.length))) { t0 = g + d; how = 'the procedure before it'; }
      }
      if (t0 == null && hi - lo < 40000) for (let t = lo; t < hi && t0 == null; t++) if (chain(q, 0, t, Math.min(4, q.ins.length)) && startLike(t) && !inForced(t)) { t0 = t; how = 'its first instructions'; }
      if (t0 == null || inForced(t0)) continue;
      // (issue 10, Stunts 1.0: a start that no call says is only the first place where the procedure's first
      // instructions are, and many procedures start alike. Where another procedure of 1.1 that is not placed yet
      // and lies between the same placed neighbours lines up better from that place, the place is left to it (1.1's
      // seven-instruction nopsub_33006 took preRender_sphere's start); and where this procedure lines up better
      // from a later start-like place before the next placed one, that one is its start (Stunts 1.0 has a procedure
      // of its own right before shape_op_explosion that starts as it does))
      if (how !== 'a call') {
        const score = (x, t) => align(x, t, Math.min(hi, forcedAfter(t), t + 3 * (x.end - x.start) + 400), false).matched, mine = score(q, t0);
        let rival = false;
        const lead = (x, t) => { let n = 0; while (n < x.ins.length && n < 24 && chain(x, 0, t, n + 1)) n++; return n; }, ml = lead(q, t0);   // (how many of its first instructions are there, one after the other)
        if (ml < Math.min(24, q.ins.length)) for (let k = q.idx + 1; k < coded.length && !(coded[k].tmap && !coded[k].moved) && !rival; k++) { const x = coded[k]; if (!x.tmap && !x.gone && x.ins.length > q.ins.length && lead(x, t0) > Math.max(5, ml)) rival = true; }
        if (rival) { q.wait = (q.wait || 0) + 1; if (q.wait < 3) continue; }
        let bt = t0, bs = mine;
        for (let t = t0 + 1; t < Math.min(hi, t0 + 4096) && mine < q.ins.length; t++) if (chain(q, 0, t, Math.min(3, q.ins.length)) && startLike(t) && !inForced(t)) { const sc = score(q, t); if (sc > bs) { bs = sc; bt = t; } }
        if (bt !== t0) { t0 = bt; how += ', and where it lines up best'; }
      }
      // (the bytes up to the next procedure are this one's own when the next one of 1.1 is placed right there)
      // (and it ends no later than where a call says a following one, not placed yet, starts)
      let end = Math.min(hi, forcedAfter(t0));
      for (let k = q.idx + 1; k < coded.length && !coded[k].tmap; k++) {
        const w = best(votes, coded[k].start); if (w && w.v > t0 && w.v < end) end = w.v;
        if (coded[k].ins.length >= 6 && coded[k].cand.length === 1 && coded[k].cand[0] > t0 && coded[k].cand[0] < end) end = coded[k].cand[0];   // (or where a following one is found whole)
      }
      const nx = coded[q.idx + 1], nv = nx && best(votes, nx.start), ownTail = !nx || (((nx.tmap && nx.t0 === end) || (nv && nv.v === end)) && end - t0 < 3 * (q.end - q.start) + 400);
      let al = align(q, t0, end, ownTail);
      if (al.matched < Math.max(1, q.ins.length * 0.3) && q.ins.length >= 40) { const l = alignWhole(q, t0, end); if (l.matched >= q.ins.length * 0.3 && l.matched > al.matched) { al = l; how += WHOLE; } }
      if (al.matched < Math.max(1, q.ins.length * 0.3)) {
        // (hardly anything lines up: written anew in this version. Where a call says it starts and the next one is
        // placed, its instructions are taken as they are, under its name)
        if (how !== 'a call' || !ownTail) { q.gone = 'only ' + al.matched + ' of ' + q.ins.length + ' instructions line up at ' + hx(t0); continue; }
        al = { tmap: new Array(q.ins.length).fill(null), added: [], notes: [], matched: 0 }; tail(t0, end, al.added, al.notes);
        if (!al.added.length) { q.gone = 'nothing readable at ' + hx(t0); continue; }
        how = 'a call; WRITTEN ANEW in this version';
      }
      q.added = al.added; q.notes = al.notes; q.how = how; q.tExtra = al.added.length ? Math.max(...al.added.map(x => x + tlen[x])) : 0;
      if (process.env.MAPXFER_PROC === q.name) {   // (debugging: how one changed procedure was lined up)
        const ev = []; q.ins.forEach((s, i) => { if (al.tmap[i] == null) ev.push([i, '- ' + hx(s.a) + ' ' + s.d.op + ' ' + s.d.args.join(', ')]); });
        for (const x of al.added) { let i = al.tmap.findIndex(y => y != null && y > x); if (i < 0) i = q.ins.length; ev.push([i - 0.5, '+ ' + hx(x) + ' ' + td(x).op + ' ' + td(x).args.join(', ')]); }
        ev.sort((x, y) => x[0] - y[0]); for (const e of ev) console.log('[proc]', e[1]);
      }
      place(q, al.tmap, false); did = true;
      exactPass(); break;
    }
    if (!did) break;
  }
  function makeMap() {
  const imap = new Map(), pairs = [];
  for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => { if (q.tmap[i] != null) { imap.set(s.a, q.tmap[i]); pairs.push([s.a, q.tmap[i]]); } });
  pairs.sort((a, b) => a[0] - b[0]);
  function mapAddr(a) {
    if (imap.has(a)) return { t: imap.get(a), sure: true };
    const v = best(votes, a); if (v && v.n * 2 > v.tot) return { t: v.v, sure: true };
    let lo = 0, hi = pairs.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[mid][0] <= a) lo = mid + 1; else hi = mid; }
    const p = pairs[lo - 1], n = pairs[lo];
    if (!p && !n) return { t: a, sure: false };
    if (!p) return { t: n[1] - (n[0] - a), sure: false };
    const t = p[1] + (a - p[0]), t2 = n ? n[1] - (n[0] - a) : t;
    // (the two neighbours disagree: the one that keeps the address's place within its paragraph is taken, as
    // segments start on paragraphs)
    if (t2 !== t && (t2 & 15) === (a & 15) && (t & 15) !== (a & 15)) return { t: t2, sure: false };
    return { t, sure: t2 === t };
  }
  return { imap, pairs, mapAddr };
  }
  // (issue 10: far pointers to procedures kept in the code segments' own data (the unpackers file_decomp calls by
  // the kind of packing, seg012): where such a table is in this version, by the placed code around it, its
  // pointer says where that procedure is here. Asked once the procedures in the program's order are placed)
  {
    const { mapAddr } = makeMap(), u16 = (b, o) => b[o] | b[o + 1] << 8;
    for (const d of Object.values(MAP.csdata)) {
      const dist = new Map(); for (const c of d.copy) dist.set(c[1] - c[0], (dist.get(c[1] - c[0]) || 0) + 1);
      const top = [...dist].sort((x, y) => y[1] - x[1])[0]; if (!top || top[1] < 2 || top[1] < d.copy.length * 0.8) continue;
      for (const rl of S.relocs) {
        const a = rl - 2; if (a < top[0] || a >= top[0] + d.size || sdec.has(a) || sdec.has(a - 1)) continue;   // (not the far calls and jumps among them)
        const sa = u16(S.img, a + 2) * 16 + u16(S.img, a), q = MAP.a2l[sa] != null && coded.find(x => x.start === sa); if (!q || q.tmap) continue;
        let ta = null, near = 64;
        for (const [ra, ps, tv] of csRefs) { const sb = best(segVotes, ps); if (sb && ra <= a && a - ra < near) { near = a - ra; ta = sb.v * 16 + tv + (a - ra); } }
        if (ta == null) { const m = mapAddr(a); if (m.sure) ta = m.t; }
        if (process.env.MAPXFER_DBG) console.log('[ptr]', hx(a), hx(sa), q.name, ta && hx(ta), ta && TREL.has(ta + 2), csRefs.length);
        if (ta == null || !TREL.has(ta + 2)) continue;
        vote(votes, sa, u16(T.img, ta + 2) * 16 + u16(T.img, ta));
      }
    }
  }
  // ---- procedures this version has at another place in the program's order (its files were linked in another
  // order): no neighbours to go by, so only where the procedure is found whole at one free place, or where calls
  // from placed procedures say it starts
  {
    const freeAt = t => !coded.some(x => x.tmap && t >= x.t0 && t < x.tEnd);
    const nextUp = t => { let h = NT; for (const x of coded) if (x.tmap && x.t0 > t && x.t0 < h) h = x.t0; return h; };
    // (issue 10: where the code after a start ends when no placed procedure is near: at the next place a call from
    // placed code goes to)
    const nextStart = t => { let h = nextUp(t); for (const m of [votes, gapVotes]) for (const x of m.values()) for (const v of x.keys()) if (v > t && v < h && freeAt(v)) h = v; for (const v of tCalls) if (v > t && v < h) h = v; return h; };
    for (let again = true; again;) {
      again = false;
      for (const q of coded) {
        if (q.tmap) continue;
        const vs = best(votes, q.start), v = vs || best(gapVotes, q.start), c = q.cand.filter(freeAt);
        const t = v && c.includes(v.v) ? v.v : c.length === 1 && q.ins.length >= 6 ? c[0] : null;
        if (t != null) { q.moved = true; q.gone = null; place(q, tryAt(q, t), true); again = true; continue; }
        // (where calls say it starts; else right after, or before, a neighbour that was itself found out of the
        // program's order: the files of one object keep their order)
        if (process.env.MAPXFER_PROC === q.name) console.log('[proc] out of order:', q.name, 'votes', JSON.stringify([...(votes.get(q.start) || [])].map(([x, c]) => [hx(x), c])), 'weaker', JSON.stringify([...(gapVotes.get(q.start) || [])].map(([x, c]) => [hx(x), c])), 'free', v && freeAt(v.v));
        let t0 = v && v.n * 2 > v.tot && freeAt(v.v) ? v.v : null, how = vs ? 'a call (out of the program\'s order)' : 'a call 1.1 makes otherwise (out of the program\'s order)';
        const prev = coded[q.idx - 1], next = coded[q.idx + 1];
        if (t0 == null && prev && prev.tmap && prev.moved) {
          const g = prev.tEnd + (q.start - prev.end);
          for (const d of [0, 1, -1, 2, -2]) if (t0 == null && freeAt(g + d) && chain(q, 0, g + d, Math.min(3, q.ins.length))) { t0 = g + d; how = 'the procedure before it (out of the program\'s order)'; }
        }
        if (t0 == null) continue;
        let al = align(q, t0, nextStart(t0), false);
        if (al.matched < Math.max(1, q.ins.length * 0.3) && q.ins.length >= 40) { const l = alignWhole(q, t0, nextStart(t0)); if (l.matched >= q.ins.length * 0.3 && l.matched > al.matched) { al = l; how += WHOLE; } }
        if (al.matched < Math.max(1, q.ins.length * 0.3)) {
          // (hardly anything lines up where calls from matched instructions say it starts: written anew in this
          // version, and its instructions are taken as they are, to the last return before the next start)
          if (!vs || t0 !== vs.v) { q.gone = 'only ' + al.matched + ' of ' + q.ins.length + ' instructions line up at ' + hx(t0); continue; }
          al = { tmap: new Array(q.ins.length).fill(null), added: [], notes: [], matched: 0 }; tail(t0, nextStart(t0), al.added, al.notes);
          if (!al.added.length) { q.gone = 'nothing readable at ' + hx(t0) + ', where calls say it starts'; continue; }
          how = 'a call (out of the program\'s order); WRITTEN ANEW in this version';
        }
        q.added = al.added; q.notes = al.notes; q.how = how; q.tExtra = al.added.length ? Math.max(...al.added.map(x => x + tlen[x])) : 0; q.moved = true; q.gone = null;
        place(q, al.tmap, false); again = true;
      }
    }
  }
  // ---- the review (issue 10, Stunts 1.0): what the calls say against what was placed. A procedure that most calls
  // of placed procedures put at another place than it was given (or that was given none), and that lines up there
  // about as well, is set there, and the placing is done again from the start with it given (FORCE above).
  if (!same && round < 6) {
    const fix = new Map(FORCE);
    for (const q of coded) {
      if (fix.has(q.name) || thunkTo.has(q.start)) continue;
      const vs = best(votes, q.start), v = vs || (q.tmap && /call/.test(q.how || '') ? null : best(gapVotes, q.start));
      if (!v || v.n * 2 <= v.tot || (q.tmap && q.t0 === v.v) || v.v < 0 || v.v >= NT || inForced(v.v)) continue;
      const n = q.ins.length, cur = q.tmap ? q.tmap.filter(x => x != null).length : 0;
      const sc = tryAt(q, v.v) ? n : align(q, v.v, Math.min(NT, v.v + 3 * (q.end - q.start) + 400), false).matched;
      if (process.env.MAPXFER_DBG) console.log('[review]', q.name, 'placed', q.tmap ? hx(q.t0) + ' (' + cur + ' of ' + n + (q.exact ? ', exact' : '') + ')' : 'nowhere', 'calls say', hx(v.v), '(' + v.n + ' of ' + v.tot + (vs ? '' : ', weaker') + ') lines up', sc);
      // (one found whole at one place only in all the program stays there; one of several that look alike goes where
      // the calls say; a changed one moves only to where more of it lines up)
      if (sc >= Math.max(2, n * 0.5) && (q.exact ? q.whole > 1 : sc > cur)) fix.set(q.name, v.v);
    }
    // (and one of several that look alike, placed where a longer procedure found whole was placed over it afterwards,
    // is not there: 1.1's nopsub_33B98 on one of the ways into sprite_putimage_transparent)
    for (const q of coded) if (q.tmap && q.exact && q.whole > 1 && !fix.has(q.name) && coded.some(x => x !== q && x.tmap && x.exact && x.ins.length > q.ins.length && q.t0 >= x.t0 && q.t0 < x.tEnd)) fix.set(q.name, -1);
    if (fix.size > FORCE.size) return main(fix, round + 1);
  }
  for (const q of coded) if (!q.tmap) missing.push(q);
  if (process.env.MAPXFER_SIM) {   // (debugging: where else each procedure of a range lines up best)
    const [lo1, hi1, lo2, hi2] = process.env.MAPXFER_SIM.split(',').map(x => parseInt(x, 16)), PB = sigOf(dec(new Uint8Array([0x55, 0x8B, 0xEC]), 0)), starts = [];
    for (let t = lo2; t < hi2; t++) if (tsig[t] === PB && T.img[t + 1] === 0x8B && T.img[t + 2] === 0xEC) starts.push(t);
    for (const q of coded) if (q.start >= lo1 && q.start < hi1) {
      const sc = starts.map(t => [align(q, t, Math.min(hi2, t + 3 * (q.end - q.start) + 400), false).matched, t]).sort((x, y) => y[0] - x[0]).slice(0, 4);
      console.log('[sim]', q.name.padEnd(36), hx(q.start), String(q.ins.length).padStart(4), q.tmap ? (q.exact ? 'exact ' : 'chg   ') + hx(q.t0) : 'MISSING    ', ' best:', sc.map(x => hx(x[1]) + ':' + x[0]).join(' '), ' as a whole:', sc.slice(0, 1).map(x => hx(x[1]) + ':' + alignWhole(q, x[1], Math.min(hi2, x[1] + 3 * (q.end - q.start) + 400)).matched).join(' '));
    }
  }

  // ---- every matched instruction: 1.1 address -> other address; any other address goes by the nearest matched
  // instruction before it (and is "sure" when the nearest after it says the same)
  const { imap, pairs, mapAddr } = makeMap();
  // ---- segments: each relocated segment value of 1.1 -> the other program's (by the votes; one without a vote goes
  // by where its first byte lands)
  const segMap = new Map(), segNotes = [];
  for (const [vs, name] of Object.entries(MAP.segname)) {
    const b = best(segVotes, +vs);
    if (b) { segMap.set(+vs, b.v); if (b.n !== b.tot) segNotes.push(name + ': ' + (b.tot - b.n) + ' of ' + b.tot + ' relocated words disagree'); }
  }
  const dsegS = +Object.keys(MAP.segname).find(k => MAP.segname[k] === 'dseg');
  if (segMap.has(dsegS)) pairs.push([dsegS * 16, segMap.get(dsegS) * 16]);   // (the data segment's start: what lies between the last code and it goes by it too)
  for (const [vs, name] of Object.entries(MAP.segname)) if (!segMap.has(+vs)) {
    const m = mapAddr(+vs * 16);
    segMap.set(+vs, m.t >> 4); segNotes.push(name + ': no relocated word in a matched instruction, placed by its neighbours at ' + hx(m.t >> 4, 4) + (m.t & 15 ? ' (not on a paragraph: wrong)' : ''));
  }
  const paraT = p => segMap.has(p) ? segMap.get(p) : p;
  // (a segment of 1.1 can go by a second value in the other version: Feb 1991 has kb_shift_checking1, the first
  // procedure of seg018, a paragraph before the rest (2671:000E, the others from 2672:0000), and the one relocated
  // word with that value, the callback call_read_line hands to read_line, was left a bare number: the high-score
  // name could not be typed (a far call to 2671:0500, not code). A value the relocated words of matched
  // instructions give a segment besides its own, that is no segment's own, is that segment's too)
  const segAlso = new Map();
  { const own = new Set(segMap.values());
    for (const [vs, name] of Object.entries(MAP.segname)) for (const [v, c] of segVotes.get(+vs) || []) if (v !== segMap.get(+vs)) {
      if (own.has(v) || (segAlso.has(v) && segAlso.get(v) !== name)) segNotes.push(name + ': ' + c + ' relocated word' + (c === 1 ? '' : 's') + ' with ' + hx(v, 4) + ', another segment\'s value: left as the map has it');
      else { segAlso.set(v, name); segNotes.push(name + ': also goes by ' + hx(v, 4) + ' in this version (' + c + ' relocated word' + (c === 1 ? '' : 's') + '): named in the map too'); }
    } }
  const dsegT = paraT(dsegS);
  // (jump tables read through cs: the table's address, from the instruction's own number)
  for (const [sa, ta] of tblSites) {
    const a = sd(sa), b = td(ta), ps = paraS(sa), o = operands(a).find(x => x.kind === 'idx'), o2 = operands(b).find(x => x.kind === 'idx');
    if (ps != null && o && o2) vote(votes, ps * 16 + o.v, paraT(ps) * 16 + o2.v);
  }

  // (issue 10: and every other place in a code segment's own data that a matched instruction reads through cs)
  for (const [ra, ps, tv] of csRefs) if (!sdec.has(ra)) vote(votes, ra, paraT(ps) * 16 + tv);
  // ---- this version's own code (issue 10). A changed procedure so far has the instructions that lined up and
  // the ones swept up between them; what this version reaches only by a jump (code after a table, a case of a
  // switch 1.1 does not have) is followed from the jumps and taken in too, jump tables are read as this version
  // has them (as many entries as the compare before the jump allows), and a place that is called but belongs to
  // no procedure of 1.1 becomes a procedure of its own, named by its place (zz_ver_XXXXX).
  // (this version's segments: 1.1's, moved, and one more for each segment value its far calls use that is none
  // of those: a procedure of 1.1 can be in a segment of its own here)
  const segsT = MAP.segs.map(([s0, pp, f]) => { const P = paraT(pp); let t = mapAddr(s0).t; if (t < P * 16 - 15 && P * 16 < NT) t = P * 16; if (t > P * 16 + 15 && segVotes.has(pp)) t = P * 16; return [t, P, f]; });   // (issue 10, Stunts 1.0: nor is one more than a paragraph after it, where the relocated words say what its value is: its first procedure was found elsewhere, or not at all)   // (a start more than a paragraph before the segment's own value is its neighbour's guess)
  const segNew = [];
  const ownB = new Int32Array(NT).fill(-1), holders = [];
  const mark = (h, t) => { const n = tlen[t]; for (let k = 0; k < n; k++) ownB[t + k] = h.hid; h.set.add(t); };
  const hold = h => { h.hid = holders.length; holders.push(h); h.set = new Set(); h.tables = []; h.fnotes = []; return h; };
  for (const q of coded) if (q.tmap) { hold(q); for (const t of q.tmap) if (t != null) mark(q, t); for (const t of q.added || []) mark(q, t); }
  { const have = new Set(segsT.map(x => x[1]));
    for (const [P, low] of [...tFar].sort((x, y) => x[0] - y[0])) {
      if (have.has(P) || segAlso.has(P) || P === dsegT) continue;
      let s0 = low; while (s0 > P * 16 && ownB[s0 - 1] < 0) s0--;   // (from the end of the placed code before the first place called there)
      segsT.push([s0, P, 'segver_' + hx(P, 4) + '.asm']); segNew.push([P, s0, low]); segNotes.push('a segment 1.1 does not have: ' + hx(P, 4) + ' (far calls go there, the lowest to ' + hx(low) + '): named segver_' + hx(P, 4));
    }
    segsT.sort((x, y) => x[0] - y[0]); }
  const paraAt = a => { let p = null; for (const [s0, pp] of segsT) if (s0 <= a) p = pp; return p; };
  const tblJmp = d => d.op === 'jmp' && d.indirect && /cs:\[\w+\+/.test(d.args[0]);
  const s2t = new Map(tblSites.map(([sa, ta]) => [ta, sa]));
  const tblLines = new Map();   // (1.1: a table's address -> the labels its lines name)
  for (const p of MAP.procs) for (let k = 0; k < p.items.length; k++) {
    const m = p.items[k][0] === 't' && /^\s*(\w+)\s+dw\s+offset\s+(\w+)\s*$/.exec(p.items[k][1]); if (!m) continue;
    const labs = [m[2]]; for (let j = k + 1; j < p.items.length; j++) { const e = p.items[j][0] === 't' && /^\s*dw\s+offset\s+(\w+)\s*$/.exec(p.items[j][1]); if (!e) break; labs.push(e[1]); }
    tblLines.set(m[1], labs); k += labs.length - 1;
  }
  const sName = new Map(Object.entries(MAP.a2l).map(([a, n]) => [+a, n]));
  const tablesT = [];
  // (a jump through a table at t: where the table is, and how many entries: what the compare before it allows,
  // else as many as 1.1's, and never into bytes that are instructions)
  function tableOf(h, t) {
    let rec = h.tables.find(x => x.at === t); if (rec) return rec;
    const d = td(t), o = operands(d).find(x => x.kind === 'idx'), P = paraAt(t); if (!o || P == null) return null;
    const ta = P * 16 + o.v; rec = { h, at: t, ta, sa: null, name: null, n1: 0, n: 0, how: '' };
    const sa = s2t.get(t);
    if (sa != null) { const so = operands(sd(sa)).find(x => x.kind === 'idx'), ps = paraS(sa); if (so && ps != null) { rec.sa = ps * 16 + so.v; rec.name = sName.get(rec.sa) || null; rec.n1 = (tblLines.get(rec.name) || []).length; } }
    const before = [...h.set].filter(x => x < t).sort((x, y) => y - x).slice(0, 8);
    let lim = null;
    for (let k = 0; k + 1 < before.length + 1 && lim == null; k++) {
      const c = td(before[k]), j = k ? td(before[k - 1]) : null;
      if (c.op !== 'cmp' || !/^0?[0-9A-F]+h$|^\d+$/.test(c.args[1])) continue;
      const v = numOf(c.args[1]);
      // (issue 10, Stunts 1.0: or the compare lets the good ones through, "cmp ax, 4Ah / jbe": build_track_object's
      // table of 75 was read as 64, and the race stopped at the first track piece past the 64th kind)
      for (let i = k - 1; i >= 0; i--) { const x = td(before[i]); if (x.op === 'ja' || x.op === 'jnbe' || (i === k - 1 && (x.op === 'jbe' || x.op === 'jna'))) lim = v + 1; else if (x.op === 'jnb' || x.op === 'jae' || x.op === 'jnc' || (i === k - 1 && (x.op === 'jb' || x.op === 'jnae' || x.op === 'jc'))) lim = v; if (lim != null) break; }
    }
    rec.n = lim != null ? lim : rec.n1; rec.how = lim != null ? 'the compare before the jump' : 'as many as 1.1';
    if (!rec.n) { rec.n = 512; rec.how = 'to the first word that is no place in the code'; }   // (not 64: a table can be longer, and it ends at the first word that is no place in its procedure, or at an instruction)
    rec.targets = [];
    for (let e = 0; e < rec.n; e++) {
      const w = ta + e * 2, tg = P * 16 + (T.img[w] | T.img[w + 1] << 8);
      if (h.set.has(w) || tg >= NT || (ownB[tg] >= 0 && ownB[tg] !== h.hid) || td(tg).bad) { if (rec.n === 512) { rec.n = e; break; } h.fnotes.push('the table at ' + hx(ta) + ' has ' + e + ' entries that are places in this procedure, not the ' + rec.n + ' expected (' + rec.how + ')'); rec.n = e; break; }
      rec.targets.push(tg);
    }
    for (let k = 0; k < rec.n * 2; k++) if (ownB[ta + k] < 0) ownB[ta + k] = -2;   // (a table's bytes are not code)
    h.tables.push(rec); tablesT.push(rec); return rec;
  }
  // (issue 10, Stunts 1.0: a call that does not come back ends the code as a return does. 1.1 says which procedures
  // those are: the ones a procedure of 1.1 ends on a call to (fatal_error; after sprite_make_wnd's call to it come the
  // window table's bytes, which read as a thousand instructions))
  const noReturnT = new Set();
  for (const q of coded) { const l = q.ins[q.ins.length - 1].d; if (l.op !== 'call') continue; const sa = l.rel != null ? l.rel : l.far ? l.far[0] * 16 + l.far[1] : null, c = sa != null && coded.find(x => x.start === sa); if (c && c.tmap) noReturnT.add(c.t0); }
  // (following the code from a place: every instruction up to a return or a jump, and on from every jump's target)
  function flow(h, start) {
    const work = [start], got = [];
    while (work.length) {
      let u = work.pop();
      for (;;) {
        if (u < 0 || u >= NT || h.set.has(u)) break;
        if (ownB[u] !== -1) { if (ownB[u] < -1 || !holders[ownB[u]].set.has(u)) h.fnotes.push('code at ' + hx(u) + ' runs into ' + (ownB[u] < -1 ? 'a jump table, or bytes that are no code' : 'the middle of an instruction of ' + holders[ownB[u]].name)); else if (got.length && got[got.length - 1] + tlen[got[got.length - 1]] === u) h.into = u; break; }
        const d = td(u); let ok = !d.bad; for (let k = 1; ok && k < d.len; k++) if (ownB[u + k] !== -1) ok = false;
        if (!ok) { h.fnotes.push('bytes at ' + hx(u) + ' that are no instruction, or overlap one'); break; }
        mark(h, u); got.push(u);
        if (d.rel != null && d.op !== 'call' && ownB[d.rel] === -1 && !tCalls.has(d.rel)) work.push(d.rel);
        if (tblJmp(d)) { const rec = tableOf(h, u); if (rec) for (const tg of rec.targets) work.push(tg); }
        if (d.op === 'call' && (d.rel != null || d.far)) tCalls.add(d.rel != null ? d.rel : d.far[0] * 16 + d.far[1]);
        if (/^(ret[nf]?|iret|jmp)$/.test(d.op)) break;
        if (d.op === 'call' && noReturnT.has(d.rel != null ? d.rel : d.far ? d.far[0] * 16 + d.far[1] : -1)) break;
        u += d.len;
      }
    }
    return got;
  }
  // (a changed procedure's instructions that lined up are sure; from them the code is followed: on to the next
  // instruction, and to every jump's and table's target. What was swept up between them before stays where it
  // does not overlap what was reached this way: bytes after a jump read from the wrong place are dropped so)
  let flowed = 0, unswept = 0;
  for (const q of coded) if (q.tmap && !q.exact) {
    const old = (q.added || []).slice().sort((x, y) => x - y), sure = q.tmap.filter(t => t != null);
    for (const t of old) if (q.set.has(t)) { q.set.delete(t); for (let k = 0; k < tlen[t]; k++) if (ownB[t + k] === q.hid) ownB[t + k] = -1; }
    for (const t of sure) mark(q, t);   // (again: one swept instruction may have overlapped it)
    const more = [];
    if (!sure.length && old.length) more.push(...flow(q, old[0]));
    for (const t of sure) {
      const d = td(t);
      if (!/^(ret[nf]?|iret|jmp)$/.test(d.op) && !(d.op === 'call' && noReturnT.has(d.rel != null ? d.rel : d.far ? d.far[0] * 16 + d.far[1] : -1))) more.push(...flow(q, t + d.len));
      if (d.rel != null && d.op !== 'call' && ownB[d.rel] === -1 && !tCalls.has(d.rel)) more.push(...flow(q, d.rel));
      if (tblJmp(d)) { const rec = tableOf(q, t); if (rec) for (const tg of rec.targets) more.push(...flow(q, tg)); }
    }
    const was = new Set(old); let fresh = 0, lost = 0;
    for (const t of more) if (!was.has(t)) fresh++;
    for (const t of old) if (!q.set.has(t)) { let ok = true; for (let k = 0; k < tlen[t]; k++) if (ownB[t + k] !== -1) ok = false; if (ok) mark(q, t); else lost++; }
    const tm = new Set(sure); q.added = [...q.set].filter(t => !tm.has(t)).sort((x, y) => x - y);
    flowed += fresh; unswept += lost;
    if (fresh) q.notes.push(fresh + ' instructions reached only by jumps, followed from them');
    if (lost) q.notes.push(lost + ' of the instructions swept up before were bytes read from the wrong place: dropped');
    q.tExtra = q.added.length ? Math.max(...q.added.map(x => x + tlen[x])) : 0; q.tEnd = Math.max(q.tEnd, q.tExtra);
    for (const n of new Set(q.fnotes)) q.notes.push(n);
  }
  // (procedures of this version's own: every place placed code calls that is in no procedure)
  const newProcs = [];
  for (let again = true; again;) {
    again = false;
    for (const tg of [...tCalls].sort((x, y) => x - y)) {
      if (tg < 0 || tg >= NT || ownB[tg] !== -1 || notOurs.has(tg)) continue;
      // (named to sort after every name of 1.1: the translator numbers the procedures in the order of their names,
      // and the map's data holds those numbers for 1.1's procedures)
      const h = hold({ name: 'zz_ver_' + hx(tg), t0: tg, isNew: true }); h.ins = flow(h, tg);
      if (!h.ins.length) { holders.pop(); ownB[tg] = -3; continue; }
      h.far = [...h.set].some(t => td(t).op === 'retf'); newProcs.push(h); again = true;
    }
  }

  // ---- data symbols: the numbers of matched instructions that are places in the data segment
  const dnames = Object.entries(MAP.dsym).sort((a, b) => a[1] - b[1]);
  const symAt = v => { let lo = 0, hi = dnames.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (dnames[mid][1] <= v) lo = mid + 1; else hi = mid; } return lo ? lo - 1 : -1; };
  const dv = dnames.map(() => new Map()), dvIn = dnames.map(() => new Map()), sameNum = dnames.map(() => 0);   // (per symbol: shift -> weight, and how many instructions said it)
  let constDiff = 0; const constProcs = new Set();
  for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => {
    const t = q.tmap[i]; if (t == null) return;
    if (q.p.items[s.k].length > 2) return;   // (given as text in the map: its number is a code address, or already named)
    const A = operands(s.d), B = operands(td(t)); if (!sameKinds(A, B)) return;
    let rel = false; for (let k = 0; k < s.len; k++) if (SREL.has(s.a + k)) rel = true;
    A.forEach((o, k) => {
      const w = B[k].v;
      if (o.kind === 'stk') { if (o.v !== w) { constDiff++; constProcs.add(q.name); } return; }
      if (o.seg === 'es' || o.seg === 'cs' || rel) return;
      if (o.kind === 'imm' && (o.v === w || o.v < 0x40)) {
        if (o.v !== w) { constDiff++; constProcs.add(q.name); }
        else if (o.v >= 0x40) { const si = symAt(o.v); if (si >= 0 && dnames[si][1] === o.v) sameNum[si]++; }
        return;
      }
      if (o.kind === 'idx' && o.v < 0x80) return;
      const si = symAt(o.v); if (si < 0) return;
      // (a number that is the symbol's own offset counts for it; one inside it may be another, unnamed thing after
      // it, and only counts where nothing says where the symbol itself is)
      const d = w - o.v, m = o.v === dnames[si][1] ? dv[si] : dvIn[si], e = m.get(d) || { w: 0, n: 0 };
      e.w += o.kind === 'mem' ? 3 : o.kind === 'idx' ? 2 : 1; e.n++; m.set(d, e);
      if (process.env.MAPXFER_SYM === dnames[si][0]) console.log('[sym]', q.name, hx(s.a), '->', hx(t), s.d.op, s.d.args.join(', '), ' | ', td(t).args.join(', '), ' shift', d);   // (debugging: who says where a symbol is)
    });
  });
  // (a symbol is confirmed by the shift most of its instructions say; the others take their neighbours' shift when
  // the confirmed symbols on both sides agree, and are left "between two shifts" when they do not)
  const dshift = dnames.map((_, i) => {
    for (const [m, how] of [[dv[i], 'confirmed'], [dvIn[i], 'confirmed inside']]) { let b = null, tot = 0; for (const [d, e] of m) { tot += e.n; if (!b || e.w > b.w) b = { d, w: e.w, n: e.n }; } if (b) return { d: b.d, n: b.n, w: b.w, against: tot - b.n, how }; }
    return null;
  });
  // (issue 10, Stunts 1.0: a symbol's place given by hand, HINTS above, where no instruction that lined up says it)
  const hinted = [];
  for (const [n, a, why] of hints) { const i = dnames.findIndex(x => x[0] === n); if (i >= 0) { dshift[i] = { d: a - dnames[i][1], n: 0, w: 99, against: 0, how: 'confirmed by hand (HINTS in tools/mapxfer.js)' }; hinted.push([n, hx(a, 4), why]); } }
  // (one stray vote against well-confirmed neighbours on both sides is a number that only looks like an address)
  for (let i = 0; i < dnames.length; i++) {
    const c = dshift[i]; if (!c || c.w > 1) continue;   // (one plain number only: [1234h] in an instruction is not doubted)
    let a = null, b = null;
    for (let k = i - 1; k >= 0 && !a; k--) if (dshift[k] && dshift[k].n >= 2) a = dshift[k];
    for (let k = i + 1; k < dnames.length && !b; k++) if (dshift[k] && dshift[k].n >= 2) b = dshift[k];
    if (a && b && a.d === b.d && c.d !== a.d) dshift[i] = { d: a.d, n: 0, against: c.n + c.against, how: 'by its neighbours (its own one instruction says otherwise)' };
  }
  for (let i = 0; i < dnames.length; i++) {
    if (dshift[i]) continue;
    let a = null, b = null;
    for (let k = i - 1; k >= 0 && !a; k--) if (dshift[k] && /^confirmed/.test(dshift[k].how)) a = dshift[k];
    for (let k = i + 1; k < dnames.length && !b; k++) if (dshift[k] && /^confirmed/.test(dshift[k].how)) b = dshift[k];
    if (a && b && a.d === b.d) dshift[i] = { d: a.d, n: 0, against: 0, how: 'by its neighbours' };
    else if (a || b) dshift[i] = { d: (a || b).d, n: 0, against: 0, how: a && b ? 'UNSURE: between a shift of ' + a.d + ' and one of ' + b.d : 'UNSURE: past the last confirmed symbol' };
    else dshift[i] = { d: 0, n: 0, against: 0, how: 'UNSURE: nothing confirmed' };
  }
  const dsymT = {}, dinfo = {};
  dnames.forEach(([n], i) => { dinfo[n] = dshift[i]; });
  for (const n of Object.keys(MAP.dsym)) dsymT[n] = MAP.dsym[n] + dinfo[n].d;
  const dataAddr = pos => { const i = symAt(pos); return i < 0 ? pos : pos + dshift[i].d; };   // (any place in the data segment)
  // (issue 10: a variable this version does not have. 1.1 reads framespersec in 56 instructions of 22 procedures;
  // December 1990, which always runs 20 frames a second, has none of them. A symbol that three or more placed
  // procedures read in 1.1, and no matched instruction reads here, is not given a place by its neighbours:
  // the map leaves it out (ver.nosym names them), so the page reads nothing rather than some other variable)
  const nosym = [];
  { const refs1 = dnames.map(() => 0), by = dnames.map(() => new Set());
    for (const q of coded) if (q.tmap) for (const x of q.ins) for (const o of operands(x.d)) if (o.kind === 'mem' && o.seg !== 'es' && o.seg !== 'cs') { const si = symAt(o.v); if (si >= 0 && dnames[si][1] === o.v) { refs1[si]++; by[si].add(q.name); } }
    if (!same) dnames.forEach(([n], i) => { if (by[i].size >= 3 && !/^confirmed/.test(dshift[i].how)) { nosym.push(n); dshift[i].how = 'NOT IN THIS VERSION: ' + refs1[i] + ' instructions of ' + by[i].size + ' placed procedures read it in 1.1, none that lined up here (' + dshift[i].how.replace(/^UNSURE: /, '') + ')'; } }); }

  // ---- records (issue 10): the map's structs are 1.1's layouts, and the page reads the game's state by them (the
  // car's place, the frame counter). An older version lays some out otherwise (Dec 1990's car state is 24 bytes
  // shorter, so everything after the player's car in the game state sits lower). Each record's fields are placed
  // again by the matched instructions that read a named record in the data segment (state, the game's settings,
  // the cars' data): a number inside the record in 1.1 and the number this version has there say where the field
  // is; a record inside a record (the two cars in the game state) hands its instructions on to its own kind.
  // A field nobody reads takes the shift of the field before it.
  const structsT = JSON.parse(JSON.stringify(MAP.structs)), structNotes = [];
  {
    const ST = MAP.structs, V = new Map(), addV = (T, off, toff, w) => { if (!V.has(T)) V.set(T, new Map()); const m = V.get(T); if (!m.has(off)) m.set(off, new Map()); m.get(off).set(toff, (m.get(off).get(toff) || 0) + w); };
    const inst = Object.entries(MAP.dtype || {}).filter(([n, t]) => ST[t] && MAP.dsym[n] != null).map(([n, t]) => ({ n, t, a: MAP.dsym[n], b: dsymT[n], size: ST[t].size })).sort((x, y) => x.a - y.a);
    for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => {
      const t = q.tmap[i]; if (t == null || q.p.items[s.k].length > 2) return;
      const A = operands(s.d), B = operands(td(t)); if (!sameKinds(A, B)) return;
      let rel = false; for (let k = 0; k < s.len; k++) if (SREL.has(s.a + k)) rel = true; if (rel) return;
      A.forEach((o, k) => {
        if (o.kind === 'stk' || o.seg === 'es' || o.seg === 'cs' || (o.kind === 'idx' && o.v < 0x400) || (o.kind === 'imm' && o.v < 0x400)) return;
        const r = inst.find(x => o.v >= x.a && o.v < x.a + x.size); if (r) addV(r.t, o.v - r.a, B[k].v - r.b, o.kind === 'imm' ? 1 : 3);
      });
    });
    const depth = T => 1 + Math.max(0, ...Object.values(ST[T].fields).filter(f => ST[f[2]]).map(f => depth(f[2])));
    const order = Object.keys(ST).sort((x, y) => depth(y) - depth(x));   // (the ones that hold others first)
    for (const T of order) {
      const m = V.get(T); if (!m) continue;
      const F = Object.entries(ST[T].fields).sort((x, y) => x[1][0] - y[1][0]), sh = F.map(() => null), cnt = F.map(() => 0);
      F.forEach(([n, f], i) => {
        const end = i + 1 < F.length ? F[i + 1][1][0] : ST[T].size, offs = [...m.keys()].filter(o => o >= f[0] && o < end).sort((x, y) => x - y); if (!offs.length) return;
        const bestAt = o => { let b = null; for (const [t, w] of m.get(o)) if (!b || w > b.w) b = { t, w }; return b; };
        if (ST[f[2]]) { sh[i] = bestAt(offs[0]).t - offs[0]; for (const o of offs) for (const [t, w] of m.get(o)) addV(f[2], o - f[0], t - (f[0] + sh[i]), w); }   // (the record inside starts where its first read field says)
        else { const d = new Map(); for (const o of offs) { const b = bestAt(o); d.set(b.t - o, (d.get(b.t - o) || 0) + b.w); } sh[i] = [...d].sort((x, y) => y[1] - x[1])[0][0]; }
        cnt[i] = offs.length;
      });
      // (a field nobody reads: the shift of the field before it; after a record inside, of the next read field)
      for (let i = 0; i < F.length; i++) if (sh[i] == null) {
        let nx = null; for (let k = i + 1; k < F.length && nx == null; k++) nx = sh[k];
        const pv = i ? sh[i - 1] : 0; sh[i] = i && ST[F[i - 1][1][2]] && nx != null ? nx : pv;
        if (nx != null && nx !== pv) structNotes.push(T + '.' + F[i][0] + ': no instruction reads it; it lies between a shift of ' + pv + ' and one of ' + nx + ': taken as ' + sh[i]);
      }
      let ch = 0; F.forEach(([n], i) => { if (sh[i]) { structsT[T].fields[n][0] += sh[i]; ch++; } });
      // (issue 10, Stunts 1.0: a field nobody reads that comes out on the very place of a field matched instructions do
      // read is not in this version: its place is the other's. 1.0's car state has no car_gearratioshr8, it shifts
      // car_gearratio by 8 where it needs it (update_car_speed: mov ax, [bx+30h] / mov cl, 8 / shr ax, cl where 1.1
      // reads [bx+32h]), and car_knob_x is at 50 there; and neither 1.0 nor December 1990, which run at 20 frames a
      // second only, has game_framespersec in the game's settings, where game_recordedframes is. Such a field is left
      // out of this version's record, so nothing reads another field under its name)
      F.forEach(([n, f], i) => { if (cnt[i] || !sh.some(x => x) || ST[f[2]]) return; const at = structsT[T].fields[n][0], by = F.find(([m], j) => j !== i && cnt[j] && structsT[T].fields[m] && structsT[T].fields[m][0] === at);
        if (by) { delete structsT[T].fields[n]; structNotes.push(T + '.' + n + ': not in this version: no instruction reads it, and ' + by[0] + ', which ' + cnt[F.indexOf(by)] + ' place' + (cnt[F.indexOf(by)] === 1 ? '' : 's') + ' of matched instructions read, is where it would be (' + at + ')'); } });
      // (its length: where the next field of the record that holds it starts; else by its last field)
      let size = ST[T].size + sh[F.length - 1];
      for (const U of Object.keys(ST)) { const G = Object.entries(ST[U].fields).sort((x, y) => x[1][0] - y[1][0]); G.forEach(([n, f], i) => { if (f[2] === T && i + 1 < G.length && V.has(U) && G[i + 1][1][0] - f[0] === ST[T].size && structsT[U].fields[G[i + 1][0]]) { const d = structsT[U].fields[G[i + 1][0]][0] - structsT[U].fields[n][0]; if (d > 0 && d !== ST[T].size) size = d; } }); }
      if (ch || size !== ST[T].size) { structsT[T].size = size; for (const U of Object.keys(ST)) for (const f of Object.values(structsT[U].fields)) if (f[2] === T && f[1] === ST[T].size) f[1] = size;
        structNotes.unshift(T + ': ' + ch + ' of ' + F.length + ' fields elsewhere, ' + ST[T].size + ' -> ' + size + ' bytes (' + cnt.filter(x => x).length + ' fields read by matched instructions)'); }
    }
  }

  // ---- labels: each 1.1 label's place in the other program
  const labelSa = new Map(Object.entries(MAP.a2l).map(([a, n]) => [n, +a])), labT = new Map(), labLine = new Map(), labNote = new Map();
  const isLabel = l => { const m = /^(\w+):$/.exec(l.trim()) || /^(\w+)\s+label\s+(near|far|byte|word|dword)\s*$/i.exec(l.trim()); return m && !/^(es|ds|ss|cs)$/i.test(m[1]) ? m[1] : null; };
  for (const q of procs) {
    // (a label's instruction is the next one in the procedure's lines; if that one was dropped, the next that stayed)
    const its = q.p.items; let pend = [];
    const kToI = new Map(q.ins.map((s, i) => [s.k, i]));
    for (let k = 0; k < its.length; k++) {
      if (its[k][0] === 't') { const n = isLabel(its[k][1]); if (n) pend.push(n); continue; }
      const i = kToI.get(k);
      for (const n of pend) {
        if (q.tmap && q.tmap[i] != null) labT.set(n, q.tmap[i]);
        else if (q.tmap) { const v = best(votes, q.ins[i].a); let j = i; while (j < q.ins.length && q.tmap[j] == null) j++; if (v) labT.set(n, v.v); else if (j < q.ins.length) { labT.set(n, q.tmap[j]); labNote.set(n, 'its instruction is not in this version: put at the next one that is'); } else labNote.set(n, 'nothing after it is in this version'); }
        else labNote.set(n, 'its procedure was not found');
        // (a label on padding before its instruction: its line stays with the instruction, its address is its own)
        if (labT.has(n)) { labLine.set(n, labT.get(n)); const sa = labelSa.get(n); if (sa != null && sa !== q.ins[i].a) labT.set(n, labT.get(n) - (q.ins[i].a - sa)); }
      }
      pend = [];
    }
    for (const n of pend) labNote.set(n, 'at the end of its procedure');
  }
  // (issue 10, Stunts 1.0: a label's place given by hand, HINTS above: the page's probes in a procedure written
  // otherwise, where no lining up can say which instruction is the one)
  for (const [n, a, why] of hints) if (labelSa.has(n) && !coded.some(q => q.name === n) && holders[ownB[a]] && holders[ownB[a]].set.has(a)) { labT.set(n, a); labLine.set(n, a); labNote.delete(n); hinted.push([n, hx(a), why]); }
  for (const [n, sa] of labelSa) if (!labT.has(n) && !labNote.has(n)) {   // (procedure names, and labels on data in the code segments)
    const q = procs.find(x => x.name === n);
    if (q && q.ins.length) { if (q.tmap) labT.set(n, q.t0); continue; }
    const m = mapAddr(sa); labT.set(n, m.t); if (!m.sure) labNote.set(n, 'placed by one neighbour only (the matched instructions before and after it disagree)');
  }

  // ---- the other version's procedures: an exact one keeps its lines with the addresses moved; a changed one is put
  // together again from the instructions that stayed and the ones added, labels by their places
  const outProcs = [], changed = [], exact = [];
  const overrides = [];   // ([procedure, 1.1 address, text, other address or null, note])
  // (an instruction the map gives as text: its numbers that are addresses in 1.1 become the other version's)
  function overrideText(text, sa, ta) {
    if (ta == null) return text;
    const A = operands(sd(sa)), B = operands(td(ta)); let out = text;
    if (sameKinds(A, B)) A.forEach((o, k) => { if (o.v !== B[k].v && o.v >= 0x40) out = out.replace(new RegExp('(?<![\\w$])0?' + o.v.toString(16).toUpperCase() + 'h(?!\\w)', 'i'), (/^[A-F]/.test(B[k].v.toString(16).toUpperCase()) ? '0' : '') + B[k].v.toString(16).toUpperCase() + 'h'); });
    return out;
  }
  for (const q of procs) {
    const p = q.p, o = { name: p.name, kind: p.kind, file: p.file, next: p.next, items: [] };
    outProcs.push(o);
    if (!q.ins.length) { o.items = p.items; continue; }
    if (!q.tmap) {
      // (not found: its labels stay, so the numbering of code labels holds, and running into it stops with its name)
      for (const it of p.items) if (it[0] === 't' && isLabel(it[1])) o.items.push(it);
      o.items.push(['t', '    not_in_this_version']);
      p.items.forEach(it => { if (it.length > 2) overrides.push([p.name, it[1], it[2], null, 'its procedure was not found']); });
      continue;
    }
    if (q.exact) {
      exact.push(q); const kToI = new Map(q.ins.map((s, i) => [s.k, i]));
      o.items = p.items.map((it, k) => {
        if (it[0] !== 'i') return it;
        const t = q.tmap[kToI.get(k)];
        if (it.length > 2) { const tx = overrideText(it[2], it[1], t); overrides.push([p.name, it[1], tx, t, '']); return ['i', t, tx]; }
        return ['i', t];
      });
      continue;
    }
    changed.push(q);
    const kToI = new Map(q.ins.map((s, i) => [s.k, i])), at = new Map();   // (other address -> its item and the lines before it)
    let pend = [], danglers = [];
    // (issue 10: a jump table's lines stay only where this version's table is 1.1's, label for label; else they are
    // written again from this version's own table, after the labels are known)
    const dropT = new Set();
    for (const [name, labs] of tblLines) {
      if (!p.items.some(it => it[0] === 't' && new RegExp('^\\s*' + name + '\\s+dw\\s').test(it[1]))) continue;
      const rec = q.tables.find(x => x.name === name);
      if (rec && rec.n === labs.length && labs.every((l, e) => labLine.get(l) === rec.targets[e] || labT.get(l) === rec.targets[e])) { rec.keep = true; continue; }
      dropT.add(name); if (!rec) q.notes.push('the jump table ' + name + ' of 1.1: no jump reads it in this version');
    }
    let inT = null;
    p.items.forEach((it, k) => {
      if (it[0] === 't') {
        const mt = /^\s*(\w+)\s+dw\s+offset\s+\w+\s*$/.exec(it[1]);
        if (mt) inT = dropT.has(mt[1]) ? mt[1] : null; else if (!/^\s*dw\s+offset\s+\w+\s*$/.test(it[1])) inT = null;
        if (inT) return;
        const n = isLabel(it[1]); if (n) { if (!labLine.has(n)) danglers.push(it); } else pend.push(it); return; }
      inT = null;
      const t = q.tmap[kToI.get(k)];
      if (t == null) { if (it.length > 2) overrides.push([p.name, it[1], it[2], null, 'its instruction is not in this version']); return; }
      let item = ['i', t];
      // (a text of 1.1 stays only on the same instruction: one that lined up loosely has its variable elsewhere here)
      if (it.length > 2 && tsig[t] !== q.ins[kToI.get(k)].sig) overrides.push([p.name, it[1], it[2], null, 'its instruction is another here (lined up loosely)']);
      else if (it.length > 2) { const tx = overrideText(it[2], it[1], t); overrides.push([p.name, it[1], tx, t, '']); item = ['i', t, tx]; }
      at.set(t, { pre: pend, item }); pend = [];
    });
    for (const t of q.added) if (!at.has(t)) at.set(t, { pre: [], item: ['i', t] });
    const byPlace = new Map();
    for (const it of p.items) if (it[0] === 't') { const n = isLabel(it[1]); if (n && labLine.has(n)) { const t = labLine.get(n); if (!byPlace.has(t)) byPlace.set(t, []); byPlace.get(t).push(it); } }
    for (const t of [...at.keys()].sort((a, b) => a - b)) {
      const e = at.get(t);
      for (const x of e.pre) o.items.push(x);
      for (const x of byPlace.get(t) || []) o.items.push(x);
      byPlace.delete(t); o.items.push(e.item);
    }
    for (const x of pend) o.items.push(x);
    for (const [t, ls] of byPlace) for (const x of ls) { danglers.push(x); labNote.set(isLabel(x[1]), 'its place ' + hx(t) + ' is not an instruction of its procedure in this version'); labT.delete(isLabel(x[1])); labLine.delete(isLabel(x[1])); }
    for (const x of danglers) o.items.push(x);   // (kept so their names stay known; nothing in this version jumps to them)
  }

  // (this version's own procedures: their instructions as they are)
  // (issue 10, Stunts 1.0: such a procedure is in one of the program's segments, and takes that segment's file: what
  // it reads through cs (seg012's sprite record, its line table) is that segment's data, as for its neighbours)
  const fileAt = a => { let f = 'ver.asm'; for (const [s0, , ff] of segsT) if (s0 <= a) f = ff; return /^seg\d+\.asm$/.test(f) ? f : 'ver.asm'; };
  for (const h of newProcs) outProcs.push(h.o = { name: h.name, kind: h.far ? 'far' : 'near', file: fileAt(h.t0), next: null, items: [...h.set].sort((x, y) => x - y).map(t => ['i', t]) });
  // ---- the address -> label list, then a new label for every jump or call target that has none
  const a2lT = {}, itemAt = new Map();
  outProcs.forEach(o => o.items.forEach((it, k) => { if (it[0] === 'i') itemAt.set(it[1], o); }));
  for (const [sa, n] of Object.entries(MAP.a2l)) { const t = labT.get(n); if (t != null && a2lT[t] == null) a2lT[t] = n; }
  // (issue 10, Stunts 1.0: a procedure's start is called by the procedure's name. 1.1 names the padding byte before
  // update_rpm_from_speed (algn_19DC5); Stunts 1.0 has no padding there, the name landed on the procedure's first
  // byte, and the two far calls to it were calls to a name that is no code)
  for (const q of coded) if (q.tmap && q.t0 != null && a2lT[q.t0] !== q.name && !coded.some(x => x.name === a2lT[q.t0])) { const lines = new Set(); for (const x of procs) for (const it of x.p.items) if (it[0] === 't') { const n = isLabel(it[1]); if (n) lines.add(n); } if (!lines.has(a2lT[q.t0]) && labT.get(q.name) === q.t0) a2lT[q.t0] = q.name; }
  for (const h of newProcs) a2lT[h.t0] = h.name;
  const newLabels = [], nowhere = [];
  for (const o of outProcs) for (let k = 0; k < o.items.length; k++) {
    const it = o.items[k]; if (it[0] !== 'i') continue;
    const d = td(it[1]), tg = d.rel != null ? d.rel : d.far ? d.far[0] * 16 + d.far[1] : null;
    if (tg == null || a2lT[tg] != null) continue;
    if (it.length > 2) continue;   // (given as text: the text names its target, the bytes are not used)
    const host = itemAt.get(tg);
    if (!host) { a2lT[tg] = 'nowhere_' + hx(tg); nowhere.push([o.name, it[1], tg, d.op]); continue; }
    const n = 'new_' + hx(tg); a2lT[tg] = n; newLabels.push([host.name, tg]);
    const hk = host.items.findIndex(x => x[0] === 'i' && x[1] === tg);
    host.items.splice(hk, 0, ['t', n + ':']); if (host === o && hk <= k) k++;
  }

  // (issue 10, Stunts 1.0: a procedure of this version's own that runs on into another's code (the three
  // instructions Stunts 1.0 has before polyinfo_reset) ends with a jump there, written as a line: without it the
  // translation returned where the code goes on)
  for (const h of newProcs) if (h.into != null) {
    let lab = a2lT[h.into]; const host = itemAt.get(h.into);
    if (lab == null && host) { lab = 'new_' + hx(h.into); a2lT[h.into] = lab; newLabels.push([host.name, h.into]); host.items.splice(host.items.findIndex(x => x[0] === 'i' && x[1] === h.into), 0, ['t', lab + ':']); }
    if (lab != null) h.o.items.push(['t', '    jmp ' + lab]);
  }
  // (issue 10: this version's own jump tables, written as lines: a label for every entry, new where there is none)
  const tables = [];
  for (const rec of tablesT) {
    if (rec.keep || rec.h.exact) continue;
    const o = rec.h.isNew ? rec.h.o : outProcs.find(x => x.name === rec.h.name), name = rec.name || 'newtbl_' + hx(rec.ta);
    const r = { proc: o.name, name, n: rec.n, sa: rec.sa, ta: rec.ta, bad: 0, fixed: 0, how: 'read from this version (' + rec.how + ')' + (rec.n1 && rec.n1 !== rec.n ? '; 1.1 has ' + rec.n1 + ' entries' : '') };
    tables.push(r);
    for (const a of Object.keys(a2lT)) if (a2lT[a] === name && +a !== rec.ta) delete a2lT[a];
    a2lT[rec.ta] = name; labT.set(name, rec.ta);
    const labs1 = tblLines.get(name) || [];
    rec.targets.forEach((tg, e) => {
      let lab = a2lT[tg];
      if (lab == null && itemAt.get(tg) === o) { lab = 'new_' + hx(tg); a2lT[tg] = lab; newLabels.push([o.name, tg]); o.items.splice(o.items.findIndex(x => x[0] === 'i' && x[1] === tg), 0, ['t', lab + ':']); }
      const inProc = lab != null && o.items.some(x => x[0] === 't' && isLabel(x[1]) === lab);
      if (!inProc) { r.bad++; lab = lab || 'nowhere_' + hx(tg); } else if (labs1[e] !== lab) r.fixed++;
      o.items.push(['t', e ? '    dw offset ' + lab : name + '     dw offset ' + lab]);
    });
  }
  // ---- jump tables in the lines ("name dw offset label", then "dw offset label"): each entry read from the other
  // program must be the place of the label the line names; where it is not, the line is given the label that is there
  const nameAt = t => a2lT[t];
  for (const o of outProcs) {
    const oq = procs.find(q => q.name === o.name); if (!oq) continue;
    const ps = paraS(oq.start || 0);
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k], m = it[0] === 't' && /^\s*(\w+)\s+dw\s+offset\s+(\w+)\s*$/.exec(it[1]);
      if (!m) continue;
      const ents = [[k, m[2]]];
      for (let j = k + 1; j < o.items.length; j++) { const e = o.items[j][0] === 't' && /^\s*dw\s+offset\s+(\w+)\s*$/.exec(o.items[j][1]); if (!e) break; ents.push([j, e[1]]); }
      if (tables.some(x => x.proc === o.name && x.name === m[1])) { k += ents.length - 1; continue; }   // (written above)
      const sa = labelSa.get(m[1]), tv = sa != null ? best(votes, sa) : null, ta = tv ? tv.v : sa != null ? mapAddr(sa).t : null;
      const rec = { proc: o.name, name: m[1], n: ents.length, sa, ta, bad: 0, fixed: 0, how: tv ? 'by the jump that reads it' : 'by its neighbours' };
      tables.push(rec);
      if (ta == null || ps == null) { rec.bad = ents.length; continue; }
      if (labT.get(m[1]) !== ta) { if (a2lT[labT.get(m[1])] === m[1]) delete a2lT[labT.get(m[1])]; labT.set(m[1], ta); a2lT[ta] = m[1]; }
      ents.forEach(([j, lab], e) => {
        const want = paraT(ps) * 16 + (T.img[ta + e * 2] | T.img[ta + e * 2 + 1] << 8);
        if (labT.get(lab) === want) return;
        const there = nameAt(want);
        if (there && !/^nowhere_/.test(there)) { o.items[j] = ['t', o.items[j][1].replace(/offset\s+\w+/, 'offset ' + there)]; rec.fixed++; }
        else rec.bad++;
      });
      k += ents.length - 1;
    }
  }

  // ---- the numbering of code labels the translator gives (0xC000 + the label's count, in the order of the lines):
  // tables of code addresses kept as data hold these numbers, so they are written again for the other version
  const gaddr = ps => { const g = new Map(); let c = 0; for (const p of ps) for (const it of p.items) if (it[0] === 't') { const n = isLabel(it[1]); if (n) g.set(n, 0xC000 + c++); } return g; };
  const GS = gaddr(MAP.procs), GT = gaddr(outProcs), GSinv = new Map([...GS].map(([n, v]) => [v, n]));

  // (the 1.1 map has a few byte-sized numbers written as "offset label": the label's number there happens to have
  // the wanted low byte (dashb_toggle, 0, of tools/asm2js.py's FIXUPS, is one). With other labels numbered here the
  // low byte is another, so the number itself is written)
  const byteLabels = [];
  for (const o of outProcs) for (const it of o.items) {
    const m = it.length > 2 && /^(.*\bbyte ptr\b.*,\s*)offset\s+(\w+)\s*$/.exec(it[2]);
    if (!m || !GS.has(m[2]) || (GT.get(m[2]) & 255) === (GS.get(m[2]) & 255)) continue;
    byteLabels.push([o.name, it[1], it[2]]); it[2] = m[1] + (GS.get(m[2]) & 255);
    for (const ov of overrides) if (ov[0] === o.name && ov[3] === it[1]) ov[2] = it[2];
  }

  // ---- code-segment data: where each block's bytes come from in the other program; a block laid out by the
  // program's own offsets (seg012: its code reads its tables by number) is laid out again by the other version's
  const csdataT = {}, csymT = {}, csNotes = [];
  // (issue 10: a place in a code segment's data, where the matched instructions before and after it disagree (this
  // version has its procedures in another order): it goes with the nearest label before it that was placed with its
  // procedure's lines, when that label is nearer than the last matched instruction)
  const labPairs = [...labelSa].filter(([n]) => labT.has(n) && !labNote.has(n)).map(([n, sa]) => [sa, labT.get(n)]).sort((x, y) => x[0] - y[0]);
  const dAddr = a => {
    const m = mapAddr(a); if (m.sure) return m;
    let lo = 0, hi = labPairs.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (labPairs[mid][0] <= a) lo = mid + 1; else hi = mid; }
    const L = labPairs[lo - 1]; lo = 0; hi = pairs.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[mid][0] <= a) lo = mid + 1; else hi = mid; }
    const p = pairs[lo - 1];
    if (L && (!p || L[0] >= p[0])) return { t: L[1] + (a - L[0]), sure: L[0] === a };
    return m;
  };
  const fileOfSeg = new Map(Object.entries(MAP.codeseg_of).map(([f, v]) => [v, f])), paraOfFile = new Map(MAP.segs.map(([s0, pp, f]) => [f, pp]));
  for (const [n, v] of Object.entries(MAP.csym)) csymT[n] = v.slice();
  for (const [seg, d] of Object.entries(MAP.csdata)) {
    // (laid out by the program's offsets: nearly all its pieces are at the same distance from where they are in the
    // program; a piece that is not was found elsewhere in the program by its bytes)
    const dist = new Map(); for (const c of d.copy) dist.set(c[1] - c[0], (dist.get(c[1] - c[0]) || 0) + 1);
    const top = [...dist].sort((a, b) => b[1] - a[1])[0], base = top && top[1] >= 2 && top[1] >= d.copy.length * 0.8 ? top[0] : null;
    // (the block's start: its segment's start, by the segment's paragraph in this version)
    const baseT = base == null ? null : base % 16 === 0 && segMap.has(base >> 4) ? segMap.get(base >> 4) * 16 : mapAddr(base).t, off = o => base != null ? dAddr(base + o).t - baseT : o;
    const nd = { size: off(d.size), copy: [], fill: d.fill.map(([o, n, v]) => [off(o), n, v]), fix: d.fix.map(([o, b]) => [off(o), b.slice()]) };
    let differ = 0, unsure = 0;
    for (const [o, a, n] of d.copy) {
      // (issue 10, Stunts 1.0: a piece can be longer in this version. Its seg012 has the table of slopes that
      // draw_line_related reads (cs:[bx+9E4h]) for lines up to 100 long, 9904 bytes, where 1.1 has it up to 50, 2454:
      // with 1.1's length the rows from 50 on were left empty, every edge that long came out with no slope, and the
      // original's own picture (OG mode, the track menu's overview) had polygons torn at the screen's edges. A piece
      // whose start and whose end (what follows it in 1.1) are both placed for sure is as long as lies between them)
      const m = dAddr(a), e2 = dAddr(a + n), n2 = m.sure && e2.sure && e2.t > m.t && e2.t - m.t !== n ? e2.t - m.t : n;
      if (n2 !== n) csNotes.push('segment ' + seg + ' (' + (fileOfSeg.get(+seg) || '?') + '): the piece at ' + hx(a) + ' (' + n + ' bytes in 1.1) is ' + n2 + ' bytes here, at ' + hx(m.t) + ': what follows it in 1.1 is at ' + hx(e2.t));
      nd.copy.push([base != null && a - o === base ? m.t - baseT : off(o), m.t, n2]);
      if (!m.sure) unsure++;
      if (Buffer.compare(Buffer.from(S.img.subarray(a, a + n)), Buffer.from(T.img.subarray(m.t, m.t + n)))) differ++;
    }
    if (base != null) for (const [n, v] of Object.entries(MAP.csym)) if (String(v[0]) === seg) csymT[n][1] = off(v[1]);
    if (differ || unsure) csNotes.push('segment ' + seg + ' (' + (fileOfSeg.get(+seg) || '?') + '): ' + d.copy.length + ' pieces, ' + differ + ' with other bytes than 1.1' + (unsure ? ', ' + unsure + ' placed by the instruction before them only' : ''));
    // (the block as the translator builds it in 1.1, to find the words that are label numbers)
    const B = new Uint8Array(d.size), fromImg = new Uint8Array(d.size);
    for (const [o, a, n] of d.copy) { B.set(S.img.subarray(a, a + n), o); fromImg.fill(1, o, o + n); }
    for (const [o, n, v] of d.fill) B.fill(v, o, o + n);
    for (const [o, b] of d.fix) B.set(b, o);
    const syms = Object.entries(MAP.csym).filter(([, v]) => String(v[0]) === seg).sort((a, b) => a[1][1] - b[1][1]);
    syms.forEach(([n, v], i) => {
      if (v[2] !== 2) return;
      const end = i + 1 < syms.length ? syms[i + 1][1][1] : d.size;
      for (let o = v[1]; o + 1 < end; o += 2) {
        if (fromImg[o] || fromImg[o + 1]) continue;
        const w = B[o] | B[o + 1] << 8, lab = GSinv.get(w); if (!lab) continue;
        const nw = GT.get(lab); if (nw === w) continue;
        if (nw == null) { csNotes.push('segment ' + seg + ' ' + n + '+' + (o - v[1]) + ': label ' + lab + ' is not in this version'); continue; }
        // (written into the fix that covers the byte, or as a new fix)
        [nw & 255, nw >> 8].forEach((bv, j) => {
          const po = off(o + j), f = nd.fix.find(x => x[0] <= po && po < x[0] + x[1].length);
          if (f) f[1][po - f[0]] = bv; else { nd.fix.push([po, [bv]]); nd.fix.sort((x, y) => x[0] - y[0]); }
        });
      }
    });
    csdataT[seg] = nd;
  }
  // (issue 10: a word of a code segment's data that the lines give as "name dw offset other", both of them named
  // places in that data (seg012's next_wnd_def, which starts as the address of wnd_defs): where the other has moved
  // within the block in this version, the word is written again with its new place)
  for (const p of MAP.procs) for (const it of p.items) {
    const m = it[0] === 't' && /^\s*(\w+)\s+dw\s+offset\s+(\w+)\s*$/.exec(it[1]); if (!m || !MAP.csym[m[1]] || !MAP.csym[m[2]] || MAP.csym[m[1]][0] !== MAP.csym[m[2]][0]) continue;
    if (!MAP.procs.some(q => q.items.some(x => x[0] === 'i' && x.length > 2 && new RegExp('\\bcs:' + m[1] + '\\b').test(x[2])))) continue;   // (a variable instructions read by name, not a jump table)
    const to = csymT[m[2]][1]; if (to === MAP.csym[m[2]][1]) continue;
    const nd = csdataT[MAP.csym[m[1]][0]]; nd.fix.push([csymT[m[1]][1], [to & 255, to >> 8]]); csNotes.push(m[1] + ': holds the place of ' + m[2] + ', which is at ' + hx(to, 4) + ' of the block here (1.1: ' + hx(MAP.csym[m[2]][1], 4) + ')');
  }
  // (a table in the lines must also be the labels its lines name, after the lines were corrected above)
  for (const rec of tables) {
    const v = MAP.csym[rec.name]; if (!v) continue;
    const o = outProcs.find(x => x.name === rec.proc), k0 = o.items.findIndex(it => it[0] === 't' && new RegExp('^\\s*' + rec.name + '\\s+dw\\s').test(it[1])), nd = csdataT[v[0]];
    for (let e = 0; e < rec.n; e++) {
      const lab = /offset\s+(\w+)/.exec(o.items[k0 + e][1])[1], nw = GT.get(lab); if (nw == null) continue;
      [nw & 255, nw >> 8].forEach((bv, j) => {
        const po = csymT[rec.name][1] + e * 2 + j, f = nd.fix.find(x => x[0] <= po && po < x[0] + x[1].length);
        if (f) f[1][po - f[0]] = bv; else if (bv) { nd.fix.push([po, [bv]]); nd.fix.sort((x, y) => x[0] - y[0]); }
      });
    }
  }

  // ---- the data segment: where it starts, how long it is, and the pointer values the translator writes into it
  const lastSym = dnames[dnames.length - 1]; let dsizeT = MAP.dseg.size + dinfo[lastSym[0]].d;
  let fixRel = 0, fixRelBad = 0;
  const dfixT = MAP.dseg.fix.map(([pos, b]) => {
    const np = dataAddr(pos);
    if (SREL.has(MAP.dseg.at + pos)) { fixRel++; if (!TREL.has(dsegT * 16 + np)) fixRelBad++; }
    return [np, b];
  });
  // ---- the things the host does by number that the map can carry (issue 10): the part of the data segment the C
  // start-up clears (read from its own instructions in start), and the copy-protection question's switch
  const ver = {}, verNotes = [];
  {
    const st = procs.find(q => q.name === 'start');
    const i0 = st ? st.ins.findIndex((s, i) => s.d.op === 'mov' && s.d.args[0] === 'di' && /^0?[0-9A-F]+h$/.test(s.d.args[1]) && st.ins[i + 1] && st.ins[i + 1].d.op === 'mov' && st.ins[i + 1].d.args[0] === 'cx' && st.ins[i + 2] && st.ins[i + 2].d.op === 'sub') : -1;
    if (i0 >= 0 && st.tmap && st.tmap[i0] != null && st.tmap[i0 + 1] != null) {
      const a = [numOf(st.ins[i0].d.args[1]), numOf(st.ins[i0 + 1].d.args[1])], b = [numOf(td(st.tmap[i0]).args[1]), numOf(td(st.tmap[i0 + 1]).args[1])];
      if (a[0] !== b[0] || a[1] !== b[1]) ver.bss = b;
      if (MAP.dseg.size === a[1]) dsizeT = b[1];   // (the data segment ends where the cleared part does, in 1.1; so here too)
      verNotes.push('the part of the data the C start-up clears: ' + hx(b[0], 4) + '..' + hx(b[1], 4) + ' (1.1: ' + hx(a[0], 4) + '..' + hx(a[1], 4) + '), read from start');
    } else verNotes.push('the part of the data the C start-up clears: NOT FOUND (start was not placed)');
    // (the switch: "mov passed_security, 0" at the start of main, which the Restunts copy has as 1)
    const pa = 0x2A8, ps = MAP.dsym.passed_security, sdx = sd(pa), want = ps != null && sdx.op === 'mov' && operands(sdx)[0] && operands(sdx)[0].v === ps;
    const pt = imap.get(pa);
    if (want && pt != null) {
      const d = td(pt), ob = operands(d);
      if (T.img[pt + d.len - 1] === 0) { ver.patch = [[pt + d.len - 1, 1]]; verNotes.push('copy-protection switch: the instruction at ' + hx(pt) + ' (1.1: 002A8) sets ' + hx(ob[0].v, 4) + ' to 0 in these files: the map says to make it 1'); }
      else verNotes.push('copy-protection switch: the instruction at ' + hx(pt) + ' already sets it to ' + T.img[pt + d.len - 1]);
      if (dsymT.passed_security !== ob[0].v) verNotes.push('  BUT passed_security is placed at ' + hx(dsymT.passed_security, 4) + ', not ' + hx(ob[0].v, 4));
    } else verNotes.push('copy-protection switch: NOT FOUND (the instruction at 1.1 002A8 has no match)');
  }

  // ---- what this version does not have (issue 10): a procedure of 1.1 that was not found is left as a stub that
  // stops the game when run. For each, whether anything placed could get there: the procedure before it running on
  // into it, an instruction the map gives as text naming it, a far pointer in 1.1's data to it. One that nothing
  // reaches is absent for good (ver.absent names them: the page's hooks and tools/vermaps.js ask)
  const reached = new Map();
  const frameNotes = [];
  {
    const inIns = new Uint8Array(S.img.length); for (const q of coded) for (const x of q.ins) inIns.fill(1, x.a, x.a + x.len);
    const u16 = (b, o) => b[o] | b[o + 1] << 8, ptrTo = new Map();
    for (const r of S.relocs) if (r >= 2 && !inIns[r] && !inIns[r - 2]) { const sa = u16(S.img, r) * 16 + u16(S.img, r - 2); if (!ptrTo.has(sa)) ptrTo.set(sa, r - 2); }
    for (const q of missing) {
      const why = [];
      const pv = procs.find(x => x.p.next === q.name);
      if (pv && pv.tmap) { const o = outProcs.find(x => x.name === pv.name), last = o.items.filter(it => it[0] === 'i').sort((x, y) => x[1] - y[1]).pop(); if (!last || !/^(ret[nf]?|iret|jmp)$/.test(td(last[1]).op)) why.push('the procedure before it, ' + pv.name + ', runs on into it'); }
      for (const o of outProcs) if (o.name !== q.name) for (const it of o.items) if (it[0] === 'i' && it.length > 2 && new RegExp('\\b' + q.name + '\\b').test(it[2])) why.push('an instruction of ' + o.name + ' names it (' + it[2].trim() + ')');
      if (ptrTo.has(q.start)) why.push('a far pointer in 1.1\'s data at ' + hx(ptrTo.get(q.start)) + ' goes to it');
      reached.set(q.name, why);
    }
    if (nosym.length) ver.nosym = nosym;
    if (missing.length && !same) ver.absent = missing.filter(q => !reached.get(q.name).length).map(q => q.name);
    // (and where the fields of the records are, for the page's own numbers: each record laid out otherwise as a list
    // of [1.1 offset from which, how much lower or higher], the records inside it counted in)
    const flat = (T, base, baseT, out) => { for (const [n, f] of Object.entries(MAP.structs[T].fields).sort((x, y) => x[1][0] - y[1][0])) { if (!structsT[T].fields[n]) continue; const ft = structsT[T].fields[n][0]; if (MAP.structs[f[2]]) flat(f[2], base + f[0], baseT + ft, out); else out.push([base + f[0], baseT + ft - base - f[0]]); } return out; };
    const off = {};
    for (const T of Object.keys(MAP.structs)) { const l = flat(T, 0, 0, []), br = []; let d = 0; for (const [o, x] of l) if (x !== d) { br.push([o, x]); d = x; } if (br.length || structsT[T].size !== MAP.structs[T].size) off[T] = br; }
    if (Object.keys(off).length) ver.off = off;
    // (and the procedures' own variables the page reads from their frames, FRAMES above: where a matched instruction
    // has that [bp+-number] in 1.1, this version's number; one no matched instruction has goes with the nearest
    // below it that one has. Only what differs is written, as [1.1 offset, this version's])
    const stk = {};
    for (const [name, offs] of Object.entries(FRAMES)) {
      const q = coded.find(x => x.name === name); if (!q || !q.tmap) { frameNotes.push(name + ': NOT FOUND, the page cannot read ' + offs.join(', ')); continue; }
      const v = new Map();
      q.ins.forEach((x, i) => { const t = q.tmap[i]; if (t == null) return; const A = operands(x.d), B = operands(td(t)); if (!sameKinds(A, B)) return;
        A.forEach((o, k) => { if (o.kind !== 'stk') return; const sg = y => /bp-/.test(y) ? -1 : 1, a1 = x.d.args.find(y => /\[bp[+-]/.test(y)), b1 = td(t).args.find(y => /\[bp[+-]/.test(y)); if (!a1 || !b1) return; const p1 = o.v * sg(a1), p2 = B[k].v * sg(b1); if (!v.has(p1)) v.set(p1, new Map()); v.get(p1).set(p2, (v.get(p1).get(p2) || 0) + 1); }); });
      const known = [...v].map(([a, m]) => [a, [...m].sort((x, y) => y[1] - x[1])[0][0], [...m.values()].reduce((x, y) => x + y, 0)]).sort((x, y) => x[0] - y[0]);
      for (const o of offs) {
        const e = known.find(x => x[0] === o); let t = o, how;
        if (e) { t = e[1]; how = e[2] + ' matched instructions'; } else { let d = 0; for (const x of known) if (x[0] < o) d = x[1] - x[0]; t = o + d; how = 'no matched instruction has it: by the nearest below'; }
        frameNotes.push(name + ' [bp' + (o < 0 ? '' : '+') + o + '] -> [bp' + (t < 0 ? '' : '+') + t + ']  (' + how + ')');
        if (t !== o) { if (!stk[name]) stk[name] = []; stk[name].push([o, t]); }
      }
    }
    if (Object.keys(stk).length && !same) ver.stk = stk;
    // (a variable 1.1 keeps in the data segment and this version in a procedure's frame, HINTS above: for the page)
    for (const [n, a, why] of hints) { const m = /^(\w+)@(\w+)$/.exec(n); if (!m) continue; if (!ver.inframe) ver.inframe = {}; ver.inframe[m[1]] = [m[2], a]; hinted.push([n, '[bp' + (a < 0 ? '' : '+') + a + ']', why]); frameNotes.push(m[1] + ': in the frame of ' + m[2] + ' at [bp' + (a < 0 ? '' : '+') + a + '] here (by hand: HINTS)'); if (!nosym.includes(m[1]) && MAP.dsym[m[1]] != null) nosym.push(m[1]); ver.nosym = nosym; }
  }

  // ---- room for the code segments' data (issue 10): each segment's block has a number of its own (codeseg_of), a
  // paragraph apart as 1.1's blocks need; where a block is longer here than the room to the next (Stunts 1.0's
  // seg012), the blocks after it are numbered further on, and every word that holds such a number moves with them:
  // in the names (csym, codeseg_of) and in the far pointers kept as data (the relocated words of 1.1 whose value
  // in the map is a block's number)
  let codesegT = MAP.codeseg_of, csdataOut = csdataT; const roomNotes = [];
  {
    const ks = Object.keys(csdataT).map(Number).sort((x, y) => x - y), move = new Map(); let K = 0;
    ks.forEach((k, i) => { move.set(k, k + K); const nx = ks[i + 1]; if (nx != null && csdataT[k].size > (nx - k) * 16) { const add = Math.ceil((csdataT[k].size - (nx - k) * 16) / 16) + 1; K += add; roomNotes.push('segment ' + k + ' (' + (fileOfSeg.get(k) || '?') + '): its data is ' + csdataT[k].size + ' bytes here, ' + (nx - k) * 16 + ' fit before the next: the segments after it are numbered ' + add + ' further on'); } });
    if (K) {
      const u16 = (b, o) => b[o] | b[o + 1] << 8, mv = v => move.has(v) ? move.get(v) : v; let words = 0;
      csdataOut = {}; for (const k of ks) csdataOut[mv(k)] = csdataT[k];
      for (const v of Object.values(csymT)) v[0] = mv(v[0]);
      codesegT = {}; for (const [f, v] of Object.entries(MAP.codeseg_of)) codesegT[f] = mv(v);
      const D1 = S.img.slice(MAP.dseg.at, MAP.dseg.at + MAP.dseg.size); for (const [pos, b] of MAP.dseg.fix) D1.set(b, pos);
      for (const r of S.relocs) {
        const pos = r - MAP.dseg.at; if (pos < 0 || pos + 1 >= D1.length) continue;
        const w = u16(D1, pos); if (mv(w) !== w) { dfixT.push([dataAddr(pos), [mv(w) & 255, mv(w) >> 8]]); words++; }
      }
      for (const [seg, d] of Object.entries(MAP.csdata)) {
        const B = new Uint8Array(d.size); for (const [o, a, n] of d.copy) B.set(S.img.subarray(a, a + n), o); for (const [o, n, v] of d.fill) B.fill(v, o, o + n); for (const [o, b] of d.fix) B.set(b, o);
        d.copy.forEach(([o, a, n], i) => { for (const r of S.relocs) if (r >= a && r + 1 < a + n) { const w = u16(B, o + r - a); if (mv(w) !== w) { csdataT[seg].fix.push([csdataT[seg].copy[i][0] + r - a, [mv(w) & 255, mv(w) >> 8]]); words++; } } });
      }
      roomNotes.push(words + ' far pointers kept as data hold such a number: moved with it');
    }
  }

  const out = {};
  for (const k of Object.keys(MAP)) {
    if (k === 'procs') out.procs = outProcs;
    else if (k === 'dseg') out.dseg = { at: dsegT * 16, size: dsizeT, fix: dfixT };
    else if (k === 'csdata') out.csdata = csdataOut;
    else if (k === 'structs') out.structs = structsT;
    else if (k === 'codeseg_of') out.codeseg_of = codesegT;
    else if (k === 'dsym') { out.dsym = {}; for (const n of Object.keys(dsymT)) if (!nosym.includes(n)) out.dsym[n] = dsymT[n]; }
    else if (k === 'csym') out.csym = csymT;
    else if (k === 'a2l') out.a2l = a2lT;
    else if (k === 'segs') out.segs = segsT;
    else if (k === 'segname') { out.segname = {}; for (const [v, n] of Object.entries(MAP.segname)) out.segname[paraT(+v)] = n; for (const [v, n] of segAlso) out.segname[v] = n; for (const [P] of segNew) out.segname[P] = 'segver_' + hx(P, 4); }
    else if (k === 'sum') continue;
    else out[k] = MAP[k];
  }
  // (and which program this map is for: the page picks a version's map by it, boot.js; MAPXFER_NAME: the version's name there)
  if (!same) { ver.img = sha(T.img); if (process.env.MAPXFER_NAME) ver.name = process.env.MAPXFER_NAME; }
  if (Object.keys(ver).length) out.ver = ver;

  // ---- the translation with the candidate map (its checksum becomes the candidate's "sum")
  let tr = null, trErr = null;
  if (!process.env.MAPXFER_NOSUM) {
    try { tr = translate(T, out); out.sum = sha(tr.source); } catch (e) { trErr = e; }
    // (MAPXFER_CODE=file: the translation itself, to run headless with CODE=file DATA=<the version's files> node
    // tools/run.js; the page's own check of a translation against map.sum, in boot.js, is not touched)
    if (tr && process.env.MAPXFER_CODE) fs.writeFileSync(process.env.MAPXFER_CODE, tr.source);
  }
  if ('sum' in MAP && !('sum' in out)) out.sum = '';
  fs.writeFileSync(outF, JSON.stringify(out));
  if (process.env.MAPXFER_PAIRS) fs.writeFileSync(process.env.MAPXFER_PAIRS, JSON.stringify(pairs));   // (debugging: every matched instruction, [1.1 address, this version's])

  // ================================================================ the report
  const pageNames = scanPage(MAP);
  const where = n => { const q = procs.find(x => x.name === n); return !q ? null : !q.ins.length ? 'no code' : !q.tmap ? 'NOT FOUND' : (q.exact ? 'exact' : 'CHANGED') + ' at ' + hx(q.t0) + ' (1.1: ' + hx(q.start) + ')'; };
  const unsureSyms = dnames.filter(([n]) => /^UNSURE/.test(dinfo[n].how)), conf = dnames.filter(([n]) => /^confirmed/.test(dinfo[n].how));
  const pageProcChg = pageNames.procs.filter(n => { const q = procs.find(x => x.name === n); return q.ins.length && q.tmap && !q.exact; });
  const pageProcBad = pageNames.procs.filter(n => { const q = procs.find(x => x.name === n); return q.ins.length && !q.tmap; });
  const pageLabBad = pageNames.labels.filter(n => !labT.has(n) || labNote.has(n));
  const pageSymBad = pageNames.syms.filter(n => !/^confirmed/.test(dinfo[n].how));
  const badTables = tables.filter(t => t.bad), fixedTables = tables.filter(t => t.fixed && !t.bad);
  const ovBad = overrides.filter(o => o[3] == null);
  say('MAP TRANSFER REPORT (issue 10)');
  say('1.1 program:   ' + srcF + '  (' + S.img.length + ' bytes, ' + S.relocs.length + ' relocations, sha-256 ' + sha(S.img).slice(0, 16) + ')');
  say('other program: ' + tgtF + '  (' + T.img.length + ' bytes, ' + T.relocs.length + ' relocations, sha-256 ' + sha(T.img).slice(0, 16) + ')' + (same ? '  -- the same program' : ''));
  say('');
  say('HEADLINE');
  say('  procedures: ' + exact.length + ' exact, ' + changed.length + ' changed (lined up), ' + missing.length + ' not found, ' + procs.filter(q => !q.ins.length).length + ' without code; of ' + procs.length);
  if (missing.length) say('    not found: ' + missing.filter(q => reached.get(q.name).length).length + ' that this version\'s code can reach, ' + missing.filter(q => !reached.get(q.name).length).length + ' that nothing reaches');
  say('  instructions: ' + pairs.length + ' of ' + coded.reduce((n, q) => n + q.ins.length, 0) + ' moved over, ' + changed.reduce((n, q) => n + q.added.length, 0) + ' added by this version, ' + changed.reduce((n, q) => n + q.tmap.filter(x => x == null).length, 0) + ' dropped (in changed procedures), ' + missing.reduce((n, q) => n + q.ins.length, 0) + ' in procedures not found');
  say('  names the page uses:');
  say('    procedures: ' + (pageNames.procs.length - pageProcBad.length - pageProcChg.length) + ' exact, ' + pageProcChg.length + ' changed, ' + pageProcBad.length + ' not found; of ' + pageNames.procs.length);
  if (pageProcChg.length) say('      changed: ' + pageProcChg.join(', '));
  if (pageProcBad.length) say('      not found: ' + pageProcBad.join(', '));
  say('    code labels: ' + (pageNames.labels.length - pageLabBad.length) + ' placed of ' + pageNames.labels.length + (pageLabBad.length ? ' (not, or loosely: ' + pageLabBad.join(', ') + ')' : ''));
  say('    data symbols: ' + (pageNames.syms.length - pageSymBad.length) + ' confirmed by instructions, ' + pageSymBad.length + ' not; of ' + pageNames.syms.length + (pageSymBad.length ? ' (not: ' + pageSymBad.map(n => n + ' [' + dinfo[n].how.replace(/:.*/, '') + ']').join(', ') + ')' : ''));
  say('  data symbols: ' + conf.length + ' confirmed by instructions, ' + (dnames.length - conf.length - unsureSyms.length - nosym.length) + ' by their neighbours, ' + unsureSyms.length + ' unsure' + (nosym.length ? ', ' + nosym.length + ' not in this version' : '') + '; of ' + dnames.length);
  if (nosym.length) say('    not in this version: ' + nosym.join(', '));
  say('  jump tables in the lines: ' + (tables.length - badTables.length - fixedTables.length) + ' as in 1.1, ' + fixedTables.length + ' with entries renamed, ' + badTables.length + ' unresolved; of ' + tables.length);
  say('  instructions the map gives as text (named numbers, our own changes): ' + (overrides.length - ovBad.length) + ' placed, ' + ovBad.length + ' not; of ' + overrides.length);
  say('  jump or call targets with no 1.1 counterpart: ' + newLabels.length + ' given new labels, ' + nowhere.length + ' into code that is in no placed procedure');
  if (flowed || newProcs.length || segNew.length) say('  this version\'s own: ' + flowed + ' instructions reached only by jumps, ' + newProcs.length + ' procedures 1.1 does not have (' + newProcs.reduce((n, h) => n + h.set.size, 0) + ' instructions), ' + segNew.length + ' segments 1.1 does not have');
  if (tr) say('  translation with the candidate map: ' + tr.procs + ' procedures, ' + tr.errors + ' instructions not translated; sha-256 ' + out.sum);
  else say('  translation with the candidate map: ' + (trErr ? 'FAILED: ' + trErr.message : 'not run'));
  {
    const a = JSON.stringify(Object.assign({}, MAP, { sum: undefined, ver: undefined })), b = JSON.stringify(Object.assign({}, out, { sum: undefined, ver: undefined }));
    if (same) say('  SELF-CHECK (the same program): the candidate map is ' + (a === b ? 'the same as the map given' : 'NOT the same as the map given') + (tr ? '; translation checksum ' + (out.sum === MAP.sum ? 'matches' : 'DOES NOT match') + ' map.sum' : ''));
    this_ok = !same || (a === b && (!tr || out.sum === MAP.sum));
  }
  say('');
  say('SEGMENTS (1.1 paragraph -> this version; first address)');
  for (const [s0, pp, f] of MAP.segs) { const b = best(segVotes, pp); say('  ' + f.padEnd(11) + hx(pp, 4) + ' -> ' + hx(paraT(pp), 4) + '   ' + hx(s0) + ' -> ' + hx(mapAddr(s0).t) + '   ' + (b ? b.n + ' confirmations' + (b.n !== b.tot ? ' (' + (b.tot - b.n) + ' against)' : '') : 'by its neighbours')); }
  say('  data segment ' + hx(dsegS, 4) + ' -> ' + hx(dsegT, 4) + ' (' + ((best(segVotes, dsegS) || {}).n || 0) + ' confirmations); size ' + MAP.dseg.size + ' -> ' + dsizeT + '; program image ' + S.img.length + ' -> ' + T.img.length);
  for (const n of segNotes) say('  note: ' + n);
  say('  pointers the translator writes into the data segment: ' + dfixT.length + ' moved with their symbols; ' + fixRel + ' of them are segment words, ' + (fixRel - fixRelBad) + ' of those are relocated words in this version too' + (fixRelBad ? ' (' + fixRelBad + ' ARE NOT: the data around them is misplaced)' : ''));
  for (const n of verNotes) say('  ' + n);
  say('');
  say('PROCEDURES CHANGED (' + changed.length + '): name, 1.1 address -> this version, instructions kept / dropped / added, start found by');
  for (const q of changed) {
    say('  ' + q.name.padEnd(44) + hx(q.start) + ' -> ' + hx(q.t0) + '  ' + q.tmap.filter(x => x != null).length + ' / ' + q.tmap.filter(x => x == null).length + ' / ' + q.added.length + '  ' + q.how);
    for (const n of q.notes) say('      ' + n);
  }
  say('');
  for (const [n, a, why] of hints) if (coded.some(q => q.name === n)) hinted.push([n, hx(a), why]);
  if (hinted.length) { say('PLACED BY HAND (' + hinted.length + ': HINTS in tools/mapxfer.js, for this program)'); for (const [n, a, why] of hinted) say('  ' + n.padEnd(44) + a + '  ' + why); say(''); }
  { const auto = [...FORCE].filter(([n]) => !hints.some(h => h[0] === n)); if (auto.length) { say('STARTS SET RIGHT BY THE CALLS (' + auto.length + '): the first place these fitted was not where the calls of placed procedures go'); for (const [n, a] of auto) say('  ' + n.padEnd(44) + (a < 0 ? 'nowhere: the only places it fits are inside other procedures' : hx(a))); say(''); } }
  say('PROCEDURES NOT FOUND (' + missing.length + ')');
  for (const q of missing) say('  ' + q.name.padEnd(44) + hx(q.start) + '  ' + q.ins.length + ' instructions' + (q.gone ? '  (' + q.gone + ')' : q.cand.length ? '  (found whole at ' + q.cand.length + ' places, none settled)' : ''));
  for (const q of missing) if (reached.get(q.name).length) { say('  REACHED: ' + q.name); for (const w of reached.get(q.name)) say('      ' + w); }
  if (missing.length) say('  ' + missing.filter(q => !reached.get(q.name).length).length + ' of them are reached by nothing placed in this version: absent');
  say('');
  say('PROCEDURES EXACT BUT WITH OTHER CONSTANTS (stack offsets or small numbers differ: ' + constDiff + ' numbers in ' + [...constProcs].filter(n => procs.find(q => q.name === n).exact).length + ' exact procedures)');
  for (const n of constProcs) if (procs.find(q => q.name === n).exact) say('  ' + n);
  say('');
  say('NAMES THE PAGE USES (found by reading stunts/*.js)');
  say(' procedures (' + pageNames.procs.length + '):');
  for (const n of pageNames.procs) say('  ' + n.padEnd(46) + ' ' + where(n));
  say(' code labels (' + pageNames.labels.length + '):');
  for (const n of pageNames.labels) say('  ' + n.padEnd(44) + (labT.has(n) ? 'at ' + hx(labT.get(n)) + ' (1.1: ' + hx(labelSa.get(n)) + ') in ' + ((itemAt.get(labT.get(n)) || {}).name || '?') + (labNote.has(n) ? '  ' + labNote.get(n) : '') : 'NOT PLACED: ' + (labNote.get(n) || '')));
  say(' data symbols (' + pageNames.syms.length + '): name, 1.1 offset -> this version, confirmations');
  for (const n of pageNames.syms) { const i = dinfo[n]; say('  ' + n.padEnd(44) + hx(MAP.dsym[n], 4) + ' -> ' + hx(dsymT[n], 4) + '  ' + (/^confirmed/.test(i.how) ? i.n + (i.against ? ' (' + i.against + ' against)' : '') + (i.how === 'confirmed' ? '' : ' (by numbers inside it only)') : i.how + (i.d === 0 && sameNum[symAt(MAP.dsym[n])] ? ' (' + sameNum[symAt(MAP.dsym[n])] + ' unchanged numbers equal its offset)' : ''))); }
  if (pageNames.csyms.length) { say(' code-segment data (' + pageNames.csyms.length + '):'); for (const n of pageNames.csyms) say('  ' + n.padEnd(44) + JSON.stringify(MAP.csym[n]) + ' -> ' + JSON.stringify(csymT[n])); }
  say('');
  say('DATA SEGMENT SHIFTS (runs of confirmed symbols with the same shift)');
  { let run = null; const flush = () => { if (run) say('  ' + hx(run.a, 4) + '..' + hx(run.b, 4) + '  shift ' + String(run.d).padStart(5) + '   ' + run.n + ' symbols, ' + run.c + ' confirmations   ' + run.first + ' .. ' + run.last); };
    dnames.forEach(([n, o]) => { const i = dinfo[n]; if (!/^confirmed/.test(i.how)) return; if (run && run.d === i.d) { run.b = o; run.n++; run.c += i.n; run.last = n; } else { flush(); run = { a: o, b: o, d: i.d, n: 1, c: i.n, first: n, last: n }; } }); flush(); }
  say('');
  say('DATA SYMBOLS UNSURE (' + unsureSyms.length + ')');
  for (const [n, o] of unsureSyms) say('  ' + n.padEnd(44) + hx(o, 4) + '  ' + dinfo[n].how);
  say('');
  say('DATA SYMBOLS WITH INSTRUCTIONS AGAINST THEIR SHIFT (' + dnames.filter(([n]) => dinfo[n].against).length + ')');
  for (const [n, o] of dnames) if (dinfo[n].against) say('  ' + n.padEnd(44) + hx(o, 4) + '  shift ' + dinfo[n].d + ', ' + dinfo[n].n + ' for, ' + dinfo[n].against + ' against' + (dinfo[n].how !== 'confirmed' ? '  (' + dinfo[n].how + ')' : ''));
  say('');
  say('JUMP TABLES (' + tables.length + '): unresolved or renamed');
  for (const t of tables) if (t.bad || t.fixed) say('  ' + t.name.padEnd(20) + 'in ' + t.proc.padEnd(30) + hx(t.sa) + ' -> ' + hx(t.ta) + ' (' + t.how + ')  ' + t.n + ' entries, ' + t.fixed + ' renamed, ' + t.bad + ' UNRESOLVED');
  say('');
  // (a text that names a data symbol where 1.1's instruction has that symbol's place: this version's instruction must
  // have the place the symbol was given here)
  for (const o of overrides) {
    if (o[3] == null) continue;
    const A = operands(sd(o[1])), B = operands(td(o[3]));
    for (const w of o[2].match(/[A-Za-z_]\w*/g) || []) {
      if (!Object.prototype.hasOwnProperty.call(MAP.dsym, w)) continue;
      const k = A.findIndex(x => x.kind === 'mem' && x.v >= MAP.dsym[w] && x.v < MAP.dsym[w] + 4);
      if (k < 0 || !B[k]) continue;
      o[4] = B[k].v - (A[k].v - MAP.dsym[w]) === dsymT[w] ? 'agrees with ' + w + ' at ' + hx(dsymT[w], 4) : 'DISAGREES: the instruction has ' + hx(B[k].v, 4) + ', ' + w + ' was placed at ' + hx(dsymT[w], 4);
    }
  }
  const ovWrong = overrides.filter(o => /^DISAGREES/.test(o[4]));
  say('INSTRUCTIONS THE MAP GIVES AS TEXT (' + overrides.length + ': numbers named by tools/mkmap.py, and our own changes, the FIXUPS of tools/asm2js.py): ' + ovBad.length + ' not placed, ' + ovWrong.length + ' at odds with a symbol\'s place');
  for (const o of overrides) say('  ' + o[0].padEnd(28) + hx(o[1]) + ' -> ' + hx(o[3]) + '  ' + o[2].trim().padEnd(52) + (o[3] == null ? 'NOT PLACED: ' : '') + o[4]);
  for (const b of byteLabels) say('  (given its number in place of a label\'s low byte: ' + b[0] + ' ' + hx(b[1]) + '  ' + b[2].trim() + ')');
  say('');
  say('CODE-SEGMENT DATA');
  for (const n of csNotes) say('  ' + n);
  for (const n of roomNotes) say('  ' + n);
  say('');
  say('LABELS NOT PLACED OR PLACED LOOSELY (' + labNote.size + ')');
  { const by = new Map(); for (const [n, why] of labNote) { if (!by.has(why)) by.set(why, []); by.get(why).push(n); } for (const [why, ns] of by) say('  ' + why + ' (' + ns.length + '): ' + ns.slice(0, 40).join(' ') + (ns.length > 40 ? ' ...' : '')); }
  say('');
  say('NEW LABELS (' + newLabels.length + '): targets of this version\'s jumps that 1.1 has no label for');
  { const by = new Map(); for (const [p, t] of newLabels) by.set(p, (by.get(p) || 0) + 1); say('  ' + [...by].map(([p, n]) => p + ' ' + n).join(', ')); }
  say('');
  say('JUMPS OR CALLS INTO CODE THAT IS IN NO PLACED PROCEDURE (' + nowhere.length + '): from, at, to');
  for (const [p, a, t, op] of nowhere) say('  ' + p.padEnd(40) + hx(a) + '  ' + op + ' ' + hx(t));
  // (issue 10: fields. The page reads the game's records by 1.1's field offsets (the map's structs); a matched
  // instruction whose [register+number] has another small number here says a record is laid out otherwise, or that
  // the two instructions are not the same after all)
  { const diff = new Map(); let all = 0;
    for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => {
      const t = q.tmap[i]; if (t == null) return; const A = operands(s.d), B = operands(td(t)); if (!sameKinds(A, B)) return;
      A.forEach((o, k) => { if (o.kind !== 'idx' || o.v >= 0x400) return; all++; if (B[k].v === o.v) return; const key = q.name; if (!diff.has(key)) diff.set(key, []); diff.get(key).push(hx(s.a) + ' ' + s.d.op + ' ' + s.d.args.join(', ') + '  |  ' + hx(t) + ' ' + td(t).args.join(', ')); });
    });
    // (and the stack: the page reads some procedures' own variables from their frames (transformed_shape_op's
    // matrix at [bp-1066], update_frame's camera at [bp-88]); a matched instruction with another [bp+-number] here
    // says the frame is laid out otherwise)
    { const sd2 = new Map(); let alls = 0;
      for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => {
        const t = q.tmap[i]; if (t == null) return; const A = operands(s.d), B = operands(td(t)); if (!sameKinds(A, B)) return;
        A.forEach((o, k) => { if (o.kind !== 'stk') return; alls++; if (B[k].v === o.v) return; if (!sd2.has(q.name)) sd2.set(q.name, []); sd2.get(q.name).push(hx(s.a) + ' ' + s.d.op + ' ' + s.d.args.join(', ') + '  |  ' + hx(t) + ' ' + td(t).args.join(', ')); });
      });
      say('');
      say('STACK OFFSETS THAT DIFFER ([bp+-number] in matched instructions: ' + [...sd2.values()].reduce((n, l) => n + l.length, 0) + ' of ' + alls + ' differ, in ' + sd2.size + ' procedures; * the page uses it)');
      const pp = new Set(scanPage(MAP).procs);
      for (const [n, l] of sd2) { say('  ' + (pp.has(n) ? '* ' : '') + n + ' (' + l.length + ' of ' + procs.find(q => q.name === n).ins.filter(x => operands(x.d).some(o => o.kind === 'stk')).length + ')'); for (const x of l.slice(0, pp.has(n) ? 6 : 2)) say('      ' + x); } }
    say('');
    say('FIELD OFFSETS THAT DIFFER ([register+number] under 400h in matched instructions: ' + [...diff.values()].reduce((n, l) => n + l.length, 0) + ' of ' + all + ' differ, in ' + diff.size + ' procedures)');
    for (const [n, l] of diff) { say('  ' + n + ' (' + l.length + ')'); for (const x of l.slice(0, 12)) say('      ' + x); if (l.length > 12) say('      ...'); } }
  say('');
  say('FRAME VARIABLES THE PAGE READS');
  for (const n of frameNotes) say('  ' + n);
  say('');
  say('RECORDS LAID OUT OTHERWISE (' + structNotes.filter(x => !/no instruction/.test(x)).length + ')');
  for (const n of structNotes) say('  ' + n);
  for (const [T, st] of Object.entries(structsT)) if (JSON.stringify(st) !== JSON.stringify(MAP.structs[T])) say('  ' + T + ': ' + Object.entries(st.fields).filter(([n, f]) => f[0] !== MAP.structs[T].fields[n][0]).map(([n, f]) => n + ' ' + MAP.structs[T].fields[n][0] + '->' + f[0]).join(', '));
  say('');
  say('PROCEDURES OF THIS VERSION\'S OWN (' + newProcs.length + '): places placed code calls that are in no procedure of 1.1; name, instructions, to');
  for (const h of newProcs) { say('  ' + h.name.padEnd(14) + (h.far ? 'far ' : 'near') + '  ' + h.set.size + ' instructions, to ' + hx(Math.max(...[...h.set].map(t => t + tlen[t])))); for (const n of h.fnotes) say('      ' + n); if (h.into != null) say('      RUNS ON into ' + hx(h.into) + ' (' + (a2lT[h.into] || 'no label') + ')'); }
  say('');
  // (what is left: stretches of the code segments that are in no procedure and no table. Padding and the tables
  // of exact procedures are among them; a long one is code nothing placed reaches)
  { const end = segsT.filter(x => x[1] !== dsegT).reduce((m, x) => Math.max(m, x[0]), 0), runs = []; let a0 = -1, inT = new Set();
    for (const q of coded) if (q.tmap && q.exact) for (let i = 0; i + 1 < q.ins.length; i++) for (let u = q.tmap[i] + tlen[q.tmap[i]]; u < q.tmap[i + 1]; u++) inT.add(u);
    for (let u = 0; u <= dsegT * 16 && u < NT; u++) { const free = u < dsegT * 16 && ownB[u] === -1 && !inT.has(u); if (free && a0 < 0) a0 = u; if (!free && a0 >= 0) { if (u - a0 >= 24) runs.push([a0, u]); a0 = -1; } }
    say('CODE BYTES IN NO PROCEDURE (stretches of 24 bytes or more before the data segment: ' + runs.length + ', ' + runs.reduce((n, r) => n + r[1] - r[0], 0) + ' bytes)');
    for (const [x, y] of runs) say('  ' + hx(x) + '..' + hx(y) + '  ' + (y - x) + ' bytes' + (T.img.subarray(x, y).every(b => b === 0) ? '  (all zero)' : '')); }
  const text = R.join('\n') + '\n';
  if (repF) fs.writeFileSync(repF, text);
  console.log(text.split('\n').slice(0, text.split('\n').indexOf('SEGMENTS (1.1 paragraph -> this version; first address)')).join('\n'));
  if (same && !this_ok) process.exit(1);
}
let this_ok = true;

// the names the page uses: procedures it hooks or calls (StuntsCode.P.name, 'name'), code labels (LABELS.name, the
// map's probes), data symbols (SYM.name and its aliases, sym('name'))
function scanPage(MAP) {
  const procs = new Set(MAP.procs.map(p => p.name)), labels = new Set(Object.values(MAP.a2l));
  const P = new Set(), L = new Set(MAP.probes || []), Sy = new Set(), C = new Set();
  for (const f of fs.readdirSync(ROOT).filter(f => /\.js$/.test(f) && !['translate.js', 'x86dec.js', 'exefile.js'].includes(f))) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of t.matchAll(/\bP\.([A-Za-z_]\w*)|['"`](\w+)['"`]/g)) { const n = m[1] || m[2]; if (procs.has(n)) P.add(n); else if (m[2] && labels.has(n) && /^loc_/.test(n)) L.add(n); }
    for (const m of t.matchAll(/\bLABELS\.(\w+)/g)) L.add(m[1]);
    for (const m of t.matchAll(/\b(?:SYM|S|Sy|SY)\.([A-Za-z_]\w*)|['"](\w+)['"]/g)) { const n = m[1] || m[2]; if (Object.prototype.hasOwnProperty.call(MAP.dsym, n)) Sy.add(n); else if (Object.prototype.hasOwnProperty.call(MAP.csym, n)) C.add(n); }
  }
  return { procs: [...P], labels: [...L], syms: [...Sy], csyms: [...C] };
}
main();
