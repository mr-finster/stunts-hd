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
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
globalThis.X86Dec = require(path.join(ROOT, 'x86dec.js'));
const StuntsExe = require(path.join(ROOT, 'exefile.js')), translate = require(path.join(ROOT, 'translate.js'));
const dec = globalThis.X86Dec.decode;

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

function main() {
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
  const gapAfter = (q, i) => q.ins[i + 1].a - (q.ins[i].a + q.ins[i].len);   // (bytes that are not instructions: tables, padding)
  // the whole procedure at t0, instruction for instruction with the same gaps -> its instructions' places, or null
  // (padding: the compiler puts a nop before some labels to keep them on even addresses, so where the code has
  // moved by an odd number of bytes a nop comes or goes; one such byte more or less between two instructions is
  // still the same code)
  const NOP = sigOf(dec(new Uint8Array([0x90, 0x90]), 0));
  function step(q, i, t) {   // (where the i-th instruction is, given the one before it ended at t; -1: not there)
    const g = i ? gapAfter(q, i - 1) : 0, sg = q.ins[i].sig;
    if (t + g >= 0 && t + g < NT && tsig[t + g] === sg) return t + g;
    if (!i || sg === NOP) return -1;
    if (g === 0 && T.img[t] === 0x90 && tsig[t + 1] === sg) return t + 1;
    if (g === 1 && S.img[q.ins[i].a - 1] === 0x90 && tsig[t] === sg) return t;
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
      else if (t < 0 || t >= NT || tsig[t] !== q.ins[i].sig) return false;
      t += tlen[t];
    }
    return true;
  }
  for (const q of coded) q.cand = (bySig.get(q.ins[0].sig) || []).filter(t => tryAt(q, t));

  // ---- where 1.1 addresses are in the other program, as said by matched instructions: jump and call targets, far
  // calls, jump tables read through cs (votes: 1.1 address -> other address -> how many say so)
  const votes = new Map(), segVotes = new Map(), paraS = a => { let p = null; for (const [s0, pp] of MAP.segs) if (s0 <= a) p = pp; return p; };
  const vote = (m, k, v) => { let x = m.get(k); if (!x) m.set(k, x = new Map()); x.set(v, (x.get(v) || 0) + 1); };
  const best = (m, k) => { const x = m.get(k); if (!x) return null; let b = null, n = 0, tot = 0; for (const [v, c] of x) { tot += c; if (c > n) { n = c; b = v; } } return { v: b, n, tot }; };
  const tblSites = [];   // (jumps through a table in the code segment: [1.1 instruction, other instruction])
  function castVotes(q, from = 0) {
    for (let i = from; i < q.ins.length; i++) {
      const t = q.tmap[i]; if (t == null) continue;
      const s = q.ins[i], a = s.d, b = td(t);
      if (a.rel != null && b.rel != null) vote(votes, a.rel, b.rel);
      if (a.far && b.far) { vote(votes, a.far[0] * 16 + a.far[1], b.far[0] * 16 + b.far[1]); vote(segVotes, a.far[0], b.far[0]); }
      // (relocated words: segment values, at the same place counted from the instruction's end)
      for (let k = 1; k < s.len; k++) if (SREL.has(s.a + k) && TREL.has(t + b.len - (s.len - k))) {
        const u = t + b.len - (s.len - k); vote(segVotes, S.img[s.a + k] | S.img[s.a + k + 1] << 8, T.img[u] | T.img[u + 1] << 8);
      }
      if (a.op === 'jmp' && a.indirect && /cs:\[\w+\+/.test(a.args[0])) tblSites.push([s.a, t]);
    }
  }
  const place = (q, tmap, exact) => { q.tmap = tmap; q.exact = exact; q.t0 = tmap.find(x => x != null); if (q.added && q.added.length && (q.t0 == null || q.added[0] < q.t0)) q.t0 = Math.min(...q.added); let e = null; tmap.forEach(x => { if (x != null) e = x + tlen[x]; }); q.tEnd = Math.max(e, q.tExtra || 0); castVotes(q); };

  // ---- placing: first the long procedures found exactly once, in order (the longest run of them that keeps the
  // order: a stray match elsewhere is dropped)
  {
    const A = coded.filter(q => q.ins.length >= 6 && q.cand.length === 1), L = A.map(() => 1), P = A.map(() => -1);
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
    for (let again = true; again;) {
      again = false;
      for (const q of coded) {
        if (q.tmap || !q.cand.length) continue;
        const [lo, hi] = windowOf(q), c = q.cand.filter(t => t >= lo && t < hi);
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
      const u = i ? step(q, i, t) : (tsig[t] === q.ins[0].sig ? t : -1);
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
              if (tsig[U[j]] === q.ins[i + di].sig && chain(q, i + di, U[j], k)) { b = { di, j, U, st, cost: di + j }; break; }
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
        for (const d of [0, 1, -1, 2, -2]) if (t0 == null && g + d >= lo && g + d < hi && chain(q, 0, g + d, Math.min(3, q.ins.length))) { t0 = g + d; how = 'the procedure before it'; }
      }
      if (t0 == null && hi - lo < 40000) for (let t = lo; t < hi && t0 == null; t++) if (chain(q, 0, t, Math.min(4, q.ins.length))) { t0 = t; how = 'its first instructions'; }
      if (t0 == null) continue;
      // (the bytes up to the next procedure are this one's own when the next one of 1.1 is placed right there)
      // (and it ends no later than where a call says a following one, not placed yet, starts)
      let end = hi;
      for (let k = q.idx + 1; k < coded.length && !coded[k].tmap; k++) {
        const w = best(votes, coded[k].start); if (w && w.v > t0 && w.v < end) end = w.v;
        if (coded[k].ins.length >= 6 && coded[k].cand.length === 1 && coded[k].cand[0] > t0 && coded[k].cand[0] < end) end = coded[k].cand[0];   // (or where a following one is found whole)
      }
      const nx = coded[q.idx + 1], nv = nx && best(votes, nx.start), ownTail = !nx || (((nx.tmap && nx.t0 === end) || (nv && nv.v === end)) && end - t0 < 3 * (q.end - q.start) + 400);
      let al = align(q, t0, end, ownTail);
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
  // ---- procedures this version has at another place in the program's order (its files were linked in another
  // order): no neighbours to go by, so only where the procedure is found whole at one free place, or where calls
  // from placed procedures say it starts
  {
    const freeAt = t => !coded.some(x => x.tmap && t >= x.t0 && t < x.tEnd);
    const nextUp = t => { let h = NT; for (const x of coded) if (x.tmap && x.t0 > t && x.t0 < h) h = x.t0; return h; };
    for (let again = true; again;) {
      again = false;
      for (const q of coded) {
        if (q.tmap) continue;
        const v = best(votes, q.start), c = q.cand.filter(freeAt);
        const t = v && c.includes(v.v) ? v.v : c.length === 1 && q.ins.length >= 6 ? c[0] : null;
        if (t != null) { q.moved = true; q.gone = null; place(q, tryAt(q, t), true); again = true; continue; }
        if (!v || v.n * 2 <= v.tot || !freeAt(v.v)) continue;
        const al = align(q, v.v, nextUp(v.v), false);
        if (al.matched < Math.max(1, q.ins.length * 0.3)) { q.gone = 'only ' + al.matched + ' of ' + q.ins.length + ' instructions line up at ' + hx(v.v) + ', where calls say it starts'; continue; }
        q.added = al.added; q.notes = al.notes; q.how = 'a call (out of the program\'s order)'; q.tExtra = al.added.length ? Math.max(...al.added.map(x => x + tlen[x])) : 0; q.moved = true; q.gone = null;
        place(q, al.tmap, false); again = true;
      }
    }
  }
  for (const q of coded) if (!q.tmap) missing.push(q);

  // ---- every matched instruction: 1.1 address -> other address; any other address goes by the nearest matched
  // instruction before it (and is "sure" when the nearest after it says the same)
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

  // ---- data symbols: the numbers of matched instructions that are places in the data segment
  const dnames = Object.entries(MAP.dsym).sort((a, b) => a[1] - b[1]);
  const symAt = v => { let lo = 0, hi = dnames.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (dnames[mid][1] <= v) lo = mid + 1; else hi = mid; } return lo ? lo - 1 : -1; };
  const dv = dnames.map(() => new Map()), dvIn = dnames.map(() => new Map()), sameNum = dnames.map(() => 0);   // (per symbol: shift -> weight, and how many instructions said it)
  let constDiff = 0; const constProcs = new Set();
  for (const q of coded) if (q.tmap) q.ins.forEach((s, i) => {
    const t = q.tmap[i]; if (t == null) return;
    if (q.p.items[s.k].length > 2) return;   // (given as text in the map: its number is a code address, or already named)
    const A = operands(s.d), B = operands(td(t)); if (A.length !== B.length) return;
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
    if (A.length === B.length) A.forEach((o, k) => { if (o.v !== B[k].v && o.v >= 0x40) out = out.replace(new RegExp('(?<![\\w$])0?' + o.v.toString(16).toUpperCase() + 'h(?!\\w)', 'i'), (/^[A-F]/.test(B[k].v.toString(16).toUpperCase()) ? '0' : '') + B[k].v.toString(16).toUpperCase() + 'h'); });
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
    p.items.forEach((it, k) => {
      if (it[0] === 't') { const n = isLabel(it[1]); if (n) { if (!labLine.has(n)) danglers.push(it); } else pend.push(it); return; }
      const t = q.tmap[kToI.get(k)];
      if (t == null) { if (it.length > 2) overrides.push([p.name, it[1], it[2], null, 'its instruction is not in this version']); return; }
      let item = ['i', t];
      if (it.length > 2) { const tx = overrideText(it[2], it[1], t); overrides.push([p.name, it[1], tx, t, '']); item = ['i', t, tx]; }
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

  // ---- the address -> label list, then a new label for every jump or call target that has none
  const a2lT = {}, itemAt = new Map();
  outProcs.forEach(o => o.items.forEach((it, k) => { if (it[0] === 'i') itemAt.set(it[1], o); }));
  for (const [sa, n] of Object.entries(MAP.a2l)) { const t = labT.get(n); if (t != null && a2lT[t] == null) a2lT[t] = n; }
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

  // ---- jump tables in the lines ("name dw offset label", then "dw offset label"): each entry read from the other
  // program must be the place of the label the line names; where it is not, the line is given the label that is there
  const tables = [];
  const nameAt = t => a2lT[t];
  for (const o of outProcs) {
    const ps = paraS((procs.find(q => q.name === o.name).start) || 0);
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k], m = it[0] === 't' && /^\s*(\w+)\s+dw\s+offset\s+(\w+)\s*$/.exec(it[1]);
      if (!m) continue;
      const ents = [[k, m[2]]];
      for (let j = k + 1; j < o.items.length; j++) { const e = o.items[j][0] === 't' && /^\s*dw\s+offset\s+(\w+)\s*$/.exec(o.items[j][1]); if (!e) break; ents.push([j, e[1]]); }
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
  const fileOfSeg = new Map(Object.entries(MAP.codeseg_of).map(([f, v]) => [v, f])), paraOfFile = new Map(MAP.segs.map(([s0, pp, f]) => [f, pp]));
  for (const [n, v] of Object.entries(MAP.csym)) csymT[n] = v.slice();
  for (const [seg, d] of Object.entries(MAP.csdata)) {
    // (laid out by the program's offsets: nearly all its pieces are at the same distance from where they are in the
    // program; a piece that is not was found elsewhere in the program by its bytes)
    const dist = new Map(); for (const c of d.copy) dist.set(c[1] - c[0], (dist.get(c[1] - c[0]) || 0) + 1);
    const top = [...dist].sort((a, b) => b[1] - a[1])[0], base = top && top[1] >= 2 && top[1] >= d.copy.length * 0.8 ? top[0] : null;
    // (the block's start: its segment's start, by the segment's paragraph in this version)
    const baseT = base == null ? null : base % 16 === 0 && segMap.has(base >> 4) ? segMap.get(base >> 4) * 16 : mapAddr(base).t, off = o => base != null ? mapAddr(base + o).t - baseT : o;
    const nd = { size: off(d.size), copy: [], fill: d.fill.map(([o, n, v]) => [off(o), n, v]), fix: d.fix.map(([o, b]) => [off(o), b.slice()]) };
    let differ = 0, unsure = 0;
    for (const [o, a, n] of d.copy) {
      const m = mapAddr(a); nd.copy.push([base != null && a - o === base ? m.t - baseT : off(o), m.t, n]);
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

  const out = {};
  for (const k of Object.keys(MAP)) {
    if (k === 'procs') out.procs = outProcs;
    else if (k === 'dseg') out.dseg = { at: dsegT * 16, size: dsizeT, fix: dfixT };
    else if (k === 'csdata') out.csdata = csdataT;
    else if (k === 'dsym') out.dsym = dsymT;
    else if (k === 'csym') out.csym = csymT;
    else if (k === 'a2l') out.a2l = a2lT;
    else if (k === 'segs') out.segs = MAP.segs.map(([s0, pp, f]) => [mapAddr(s0).t, paraT(pp), f]);
    else if (k === 'segname') { out.segname = {}; for (const [v, n] of Object.entries(MAP.segname)) out.segname[paraT(+v)] = n; for (const [v, n] of segAlso) out.segname[v] = n; }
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
  say('  instructions: ' + pairs.length + ' of ' + coded.reduce((n, q) => n + q.ins.length, 0) + ' moved over, ' + changed.reduce((n, q) => n + q.added.length, 0) + ' added by this version, ' + changed.reduce((n, q) => n + q.tmap.filter(x => x == null).length, 0) + ' dropped (in changed procedures), ' + missing.reduce((n, q) => n + q.ins.length, 0) + ' in procedures not found');
  say('  names the page uses:');
  say('    procedures: ' + (pageNames.procs.length - pageProcBad.length - pageProcChg.length) + ' exact, ' + pageProcChg.length + ' changed, ' + pageProcBad.length + ' not found; of ' + pageNames.procs.length);
  if (pageProcChg.length) say('      changed: ' + pageProcChg.join(', '));
  if (pageProcBad.length) say('      not found: ' + pageProcBad.join(', '));
  say('    code labels: ' + (pageNames.labels.length - pageLabBad.length) + ' placed of ' + pageNames.labels.length + (pageLabBad.length ? ' (not, or loosely: ' + pageLabBad.join(', ') + ')' : ''));
  say('    data symbols: ' + (pageNames.syms.length - pageSymBad.length) + ' confirmed by instructions, ' + pageSymBad.length + ' not; of ' + pageNames.syms.length + (pageSymBad.length ? ' (not: ' + pageSymBad.map(n => n + ' [' + dinfo[n].how.replace(/:.*/, '') + ']').join(', ') + ')' : ''));
  say('  data symbols: ' + conf.length + ' confirmed by instructions, ' + (dnames.length - conf.length - unsureSyms.length) + ' by their neighbours, ' + unsureSyms.length + ' unsure; of ' + dnames.length);
  say('  jump tables in the lines: ' + (tables.length - badTables.length - fixedTables.length) + ' as in 1.1, ' + fixedTables.length + ' with entries renamed, ' + badTables.length + ' unresolved; of ' + tables.length);
  say('  instructions the map gives as text (named numbers, our own changes): ' + (overrides.length - ovBad.length) + ' placed, ' + ovBad.length + ' not; of ' + overrides.length);
  say('  jump or call targets with no 1.1 counterpart: ' + newLabels.length + ' given new labels, ' + nowhere.length + ' into code that is in no placed procedure');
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
  say('PROCEDURES NOT FOUND (' + missing.length + ')');
  for (const q of missing) say('  ' + q.name.padEnd(44) + hx(q.start) + '  ' + q.ins.length + ' instructions' + (q.gone ? '  (' + q.gone + ')' : q.cand.length ? '  (found whole at ' + q.cand.length + ' places, none settled)' : ''));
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
  say('');
  say('LABELS NOT PLACED OR PLACED LOOSELY (' + labNote.size + ')');
  { const by = new Map(); for (const [n, why] of labNote) { if (!by.has(why)) by.set(why, []); by.get(why).push(n); } for (const [why, ns] of by) say('  ' + why + ' (' + ns.length + '): ' + ns.slice(0, 40).join(' ') + (ns.length > 40 ? ' ...' : '')); }
  say('');
  say('NEW LABELS (' + newLabels.length + '): targets of this version\'s jumps that 1.1 has no label for');
  { const by = new Map(); for (const [p, t] of newLabels) by.set(p, (by.get(p) || 0) + 1); say('  ' + [...by].map(([p, n]) => p + ' ' + n).join(', ')); }
  say('');
  say('JUMPS OR CALLS INTO CODE THAT IS IN NO PLACED PROCEDURE (' + nowhere.length + '): from, at, to');
  for (const [p, a, t, op] of nowhere) say('  ' + p.padEnd(40) + hx(a) + '  ' + op + ' ' + hx(t));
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
