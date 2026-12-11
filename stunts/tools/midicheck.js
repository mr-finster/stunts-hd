// The MT-32 driver's MIDI stream, checked (issue 13): the game started with /smt runs MT15.DRV (drv86.js), and what it
// sends to the MPU-401 is gathered here and read as MIDI when the run ends: Roland's SysEx messages by their checksums,
// channel messages by their lengths. Run through tools/run.js:
//   ARGS=/smt VTEST=tools/midicheck.js LIMIT=30000 node tools/run.js      (from stunts/; MIDILOG=file.json keeps the bytes)
// (a stray FFh among the data bytes is the driver's own, counted apart: a player of the stream drops it)
'use strict';
const fs = require('fs');
module.exports = pc => {
  const log = [];
  pc.onMidi = (b, t) => log.push([t, b]);
  process.on('exit', () => {
    const LEN = { 8: 2, 9: 2, 10: 2, 11: 2, 12: 1, 13: 1, 14: 2 }, n = log.length, kinds = {};
    let i = 0, run = null, bad = 0, ff = 0, sysex = 0, good = 0, notes = 0; const names = [];
    while (i < n) {
      const b = log[i][1];
      if (b === 0xF0) {
        let j = i + 1; while (j < n && log[j][1] !== 0xF7) j++;
        const body = log.slice(i + 1, j).map(x => x[1]); sysex++;
        if (body[0] === 0x41 && body[2] === 0x16 && body[3] === 0x12 && body.every(x => x < 0x80) && (body.slice(4).reduce((a, x) => a + x, 0) & 0x7F) === 0) good++;
        if (body[4] === 0x20 || body[4] === 0x08) names.push(String.fromCharCode(...body.slice(7, 17).filter(x => x >= 32)).trim());   // (the display's text, a timbre's name)
        i = j + 1; run = null; continue;
      }
      if (b === 0xFF) { ff++; i++; continue; }
      if (b & 0x80) { run = b; i++; }
      const k = run != null && LEN[run >> 4];
      if (!k) { bad++; i++; continue; }
      const d = log.slice(i, i + k).map(x => x[1]).filter(x => x !== 0xFF);
      if (d.length < k || d.some(x => x & 0x80)) { bad++; i++; continue; }
      const key = (run >> 4).toString(16).toUpperCase() + ' ch' + ((run & 15) + 1); kinds[key] = (kinds[key] || 0) + 1;
      if (run >> 4 === 9 && d[1]) notes++;
      i += k;
    }
    console.log('MIDI bytes ' + n + '; SysEx ' + sysex + ', Roland with a good checksum ' + good + '; notes ' + notes + '; stray FFh ' + ff + '; unreadable bytes ' + bad);
    console.log('names: ' + names.join(' | '));
    console.log('channel messages: ' + Object.keys(kinds).sort().map(k => k + ' x' + kinds[k]).join(', '));
    if (process.env.MIDILOG) fs.writeFileSync(process.env.MIDILOG, JSON.stringify(log));
    if (!n || bad > 1 || good !== sysex) process.exitCode = 1;   // (one unreadable byte: the message the run's end cut short)
  });
};
