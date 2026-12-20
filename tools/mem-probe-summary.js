/* ============================================================
   tools/mem-probe-summary.js - tabulate the memory probe output
   ------------------------------------------------------------
   Reads the JSON files written by tools/run-memprobe.js and prints
   one table per scenario: legacy profile vs optimized profile.

   Usage:
     node tools/mem-probe-summary.js [dir]
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const DIR = process.argv[2] || path.join(path.resolve(__dirname, '..'), '.workbuddy');
const SCENARIOS = ['idle', 'surface', 'feature'];
const MODES = ['legacy', 'opt'];

function load(mode, sc) {
  const p = path.join(DIR, 'mem-' + mode + '-' + sc + '.json');
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
}

function phase(d) { return (d && d.phases && d.phases[0]) ? d.phases[0] : null; }
function mb(kb) { return (kb / 1024).toFixed(1); }

for (const sc of SCENARIOS) {
  const rows = {};
  for (const m of MODES) {
    const p = phase(load(m, sc));
    if (!p) continue;
    const renderers = p.processes.filter(x => x.type === 'Tab');
    const rendererKB = renderers.reduce((s, x) => s + (x.privateKB || 0), 0);
    const gpu = p.processes.find(x => x.type === 'GPU');
    const heap = p.windows.reduce((s, w) => s + ((w.heap && w.heap.used) || 0), 0);
    const heapTotal = p.windows.reduce((s, w) => s + ((w.heap && w.heap.total) || 0), 0);
    const nowPlaying = p.ipc['system:nowplaying'] || 0;
    const feed = p.ipc['widgetBoard:data'] || 0;
    const stats = p.ipc['system:stats'] || 0;
    const timers = p.windows.map(w => {
      const t = w.timerInfo || {};
      return (t.feedOn ? 'F' : '-') + (t.npOn ? 'N' : '-') + (t.paintOn ? 'P' : '-') +
        (t.lyrOn ? 'L' : '-') + (t.lyrSup ? 's' : '-');
    }).join(' ');
    rows[m] = {
      windows: p.windows.length,
      rendererMB: mb(rendererKB),
      gpuMB: mb(gpu ? gpu.privateKB : 0),
      totalMB: mb(p.totalPrivateKB),
      heapMB: (heap / 1048576).toFixed(2),
      heapTotalMB: (heapTotal / 1048576).toFixed(2),
      nowPlaying, feed, stats,
      timers,
      tiles: p.windows.map(w => ((w.timerInfo || {}).tileCount)).join('/')
    };
  }
  if (!rows.legacy || !rows.opt) {
    console.log('--- ' + sc + ': missing data (legacy=' + !!rows.legacy + ' opt=' + !!rows.opt + ')');
    continue;
  }
  const L = rows.legacy, O = rows.opt;
  const delta = (a, b) => (b - a >= 0 ? '+' : '') + (b - a).toFixed(1);
  console.log('=== scenario: ' + sc + ' ===');
  console.log('metric              legacy      opt     delta');
  console.log('windows                 ' + L.windows + '      ' + O.windows);
  console.log('renderer private MB  ' + L.rendererMB.padStart(7) + '  ' + O.rendererMB.padStart(7) + '  ' + delta(O.rendererMB, L.rendererMB) + ' MB');
  console.log('GPU private MB       ' + L.gpuMB.padStart(7) + '  ' + O.gpuMB.padStart(7) + '  ' + delta(O.gpuMB, L.gpuMB) + ' MB');
  console.log('app total private MB ' + L.totalMB.padStart(7) + '  ' + O.totalMB.padStart(7) + '  ' + delta(O.totalMB, L.totalMB) + ' MB');
  console.log('JS heap used MB      ' + L.heapMB.padStart(7) + '  ' + O.heapMB.padStart(7) + '  ' + delta(O.heapMB, L.heapMB) + ' MB');
  console.log('JS heap total MB     ' + L.heapTotalMB.padStart(7) + '  ' + O.heapTotalMB.padStart(7) + '  ' + delta(O.heapTotalMB, L.heapTotalMB) + ' MB');
  console.log('ipc nowplaying/20s   ' + String(L.nowPlaying).padStart(7) + '  ' + String(O.nowPlaying).padStart(7) + '  ' + delta(O.nowPlaying, L.nowPlaying));
  console.log('ipc widgetdata/20s   ' + String(L.feed).padStart(7) + '  ' + String(O.feed).padStart(7) + '  ' + delta(O.feed, L.feed));
  console.log('ipc systemstats/20s  ' + String(L.stats).padStart(7) + '  ' + String(O.stats).padStart(7) + '  ' + delta(O.stats, L.stats));
  console.log('tiles mounted        ' + L.tiles.padStart(7) + '  ' + O.tiles.padStart(7));
  console.log('timers F/N/P/L/s     ' + L.timers.padStart(12) + '  ' + O.timers.padStart(12));
  console.log('');
}
