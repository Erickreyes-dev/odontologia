// Contenedor MP4 mínimo para una pista H.264 sin cuadros B, a cuadros por segundo constantes.
window.muxMP4 = (samples, avcC, W, H, fps) => {
  const te = new TextEncoder(), u32 = (n) => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255], u16 = (n) => [n >> 8 & 255, n & 255];
  const cat = (...a) => { const p = a.map((x) => x instanceof Uint8Array ? x : new Uint8Array(x)), o = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
  const box = (t, ...a) => { const b = cat(...a); return cat(u32(b.length + 8), te.encode(t), b); }, z = (n) => new Array(n).fill(0);
  const N = samples.length, TS = fps * 512, D = N * 512, mat = [...u32(65536), ...z(12), ...u32(65536), ...z(12), ...u32(0x40000000)];
  const ftyp = box("ftyp", te.encode("isom"), u32(512), te.encode("isomiso2avc1mp41"));
  const moov = (off) => { const stco = []; let o = off; for (const s of samples) { stco.push(...u32(o)); o += s.data.length; }
    const avc1 = box("avc1", z(6), u16(1), z(16), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), z(32), u16(24), [255, 255], box("avcC", avcC), box("colr", te.encode("nclx"), u16(1), u16(1), u16(1), [0]));
    const keys = samples.flatMap((s, i) => s.key ? u32(i + 1) : []);
    const stbl = box("stbl", box("stsd", u32(0), u32(1), avc1), box("stts", u32(0), u32(1), u32(N), u32(512)), box("stss", u32(0), u32(keys.length / 4), keys), box("stsc", u32(0), u32(1), u32(1), u32(1), u32(1)), box("stsz", u32(0), u32(0), u32(N), samples.flatMap((s) => u32(s.data.length))), box("stco", u32(0), u32(N), stco));
    const minf = box("minf", box("vmhd", u32(1), z(8)), box("dinf", box("dref", u32(0), u32(1), box("url ", u32(1)))), stbl);
    const mdia = box("mdia", box("mdhd", u32(0), z(8), u32(TS), u32(D), u16(0x55c4), u16(0)), box("hdlr", u32(0), u32(0), te.encode("vide"), z(12), te.encode("Video\0")), minf);
    const trak = box("trak", box("tkhd", u32(3), z(8), u32(1), u32(0), u32(D), z(8), u16(0), u16(0), u16(0), u16(0), mat, u32(W * 65536), u32(H * 65536)), mdia);
    return box("moov", box("mvhd", u32(0), z(8), u32(TS), u32(D), u32(65536), u16(256), z(10), mat, z(24), u32(2)), trak); };
  const len = moov(0).length, off = ftyp.length + len + 8, total = samples.reduce((s, x) => s + x.data.length, 0);
  return new Blob([ftyp, moov(off), new Uint8Array([...u32(total + 8), ...te.encode("mdat")]), ...samples.map((s) => s.data)], { type: "video/mp4" });
};
window.encodeCanvas = async (canvas, draw, total, fps, bitrate) => {
  const W = canvas.width, H = canvas.height, samples = []; let avcC, err; const cands = [["avc1.640028", "no-preference"], ["avc1.4d0028", "no-preference"], ["avc1.42e028", "prefer-software"]];
  let cfg; for (const [codec, hw] of cands) { const c = { codec, width: W, height: H, bitrate, framerate: fps, hardwareAcceleration: hw, avc: { format: "avc" }, latencyMode: "quality" }; if ((await VideoEncoder.isConfigSupported(c)).supported) { cfg = c; break; } } if (!cfg) throw new Error("Sin codificador H.264");
  const enc = new VideoEncoder({ output: (c, m) => { if (m?.decoderConfig?.description) avcC = new Uint8Array(m.decoderConfig.description.slice(0)); const d = new Uint8Array(c.byteLength); c.copyTo(d); samples.push({ data: d, key: c.type === "key", ts: c.timestamp }); }, error: (e) => (err = e) }); enc.configure(cfg);
  for (let i = 0; i < total; i++) { if (err) throw err; draw(i / fps); const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close(); while (enc.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 2)); if (i % 60 === 0) { window.progress = i; await new Promise((r) => setTimeout(r)); } }
  await enc.flush(); const bad = samples.some((s, i) => i && s.ts <= samples[i - 1].ts); if (bad) throw new Error("Cuadros fuera de orden"); return { blob: muxMP4(samples, avcC, W, H, fps), codec: cfg.codec, n: samples.length };
};
