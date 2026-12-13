/* ============================================================
   zip.js — 纯前端 ZIP 读写（无依赖）
   写入：CompressionStream('deflate-raw')，不可用时降级为 store
   读取：解析中央目录 + DecompressionStream 解压
   ============================================================ */
(function (global) {
  'use strict';

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  const HAS_CS = typeof CompressionStream !== 'undefined';
  const HAS_DS = typeof DecompressionStream !== 'undefined';

  async function deflateRaw(u8) {
    if (!HAS_CS) return null;
    try {
      const stream = new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(stream).arrayBuffer());
    } catch (e) { return null; }
  }

  async function inflateRaw(u8) {
    if (!HAS_DS) throw new Error('当前浏览器不支持解压（需要 DecompressionStream）');
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function dosTime(d) {
    const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time, date };
  }

  /**
   * 打包为 zip
   * @param {{name:string, data:Uint8Array, lastModified?:number}[]} files
   * @param {(p:number)=>void} onProgress
   */
  async function create(files, onProgress) {
    const enc = new TextEncoder();
    const chunks = [];
    const central = [];
    let offset = 0;
    let done = 0;

    for (const f of files) {
      const nameBytes = enc.encode(f.name.replace(/\\/g, '/'));
      const raw = f.data;
      const crc = crc32(raw);
      let method = 0;
      let body = raw;
      if (raw.length > 64) {
        const def = await deflateRaw(raw);
        if (def && def.length < raw.length) { method = 8; body = def; }
      }
      const d = new Date(f.lastModified || Date.now());
      const dt = dosTime(d);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true);
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, body.length, true);
      lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      chunks.push(local, body);

      const cen = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cen.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, body.length, true);
      cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);

      offset += local.length + body.length;
      done++;
      onProgress && onProgress(done / files.length);
    }

    const cdSize = central.reduce((s, c) => s + c.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...chunks, ...central, eocd], { type: 'application/zip' });
  }

  function findEOCD(u8) {
    const max = Math.min(u8.length, 66000);
    for (let i = u8.length - 22; i >= u8.length - max && i >= 0; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) return i;
    }
    return -1;
  }

  /** 读取目录（不解析文件内容） */
  function list(buffer) {
    const u8 = new Uint8Array(buffer);
    const eocd = findEOCD(u8);
    if (eocd < 0) throw new Error('不是有效的 ZIP 文件');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder('utf-8');
    const entries = [];

    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const flags = dv.getUint16(p + 8, true);
      const method = dv.getUint16(p + 10, true);
      const time = dv.getUint16(p + 12, true);
      const date = dv.getUint16(p + 14, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true);
      const elen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const nameBytes = u8.slice(p + 46, p + 46 + nlen);
      const name = dec.decode(nameBytes);
      entries.push({ name, method, csize, usize, lho, flags, date, time, isDir: name.endsWith('/') });
      p += 46 + nlen + elen + clen;
    }
    return entries;
  }

  /** 解压全部文件 */
  async function extract(buffer, onProgress) {
    const u8 = new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const entries = list(buffer);
    const out = [];

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.isDir) continue;
      const lho = e.lho;
      if (dv.getUint32(lho, true) !== 0x04034b50) throw new Error('ZIP 结构损坏：' + e.name);
      const nlen = dv.getUint16(lho + 26, true);
      const elen = dv.getUint16(lho + 28, true);
      const start = lho + 30 + nlen + elen;
      const raw = u8.subarray(start, start + e.csize);
      let data;
      if (e.method === 0) data = raw.slice();
      else if (e.method === 8) data = await inflateRaw(raw);
      else throw new Error(`不支持的压缩方式 (${e.method})：${e.name}`);
      out.push({ name: e.name, data, size: data.length });
      onProgress && onProgress((i + 1) / entries.length);
    }
    return out;
  }

  global.Zip = { create, extract, list, crc32, supported: HAS_CS && HAS_DS };
})(window);
