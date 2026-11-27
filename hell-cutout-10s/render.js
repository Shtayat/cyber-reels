// Renders scene.js frame by frame in headless Chromium and encodes it with ffmpeg.
//   node render.js                 -> hell-cutout-10s.mp4 (1920x1080, 30fps, 10s, with synthesized sound)
//   node render.js --stills 1,4.5  -> still_1.png, still_4.5.png (preview frames)
const { chromium } = require('playwright');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const DIR = __dirname, FPS = 30, DUR = 10, W = 1920, H = 1080;
const OUT = path.join(DIR, 'hell-cutout-10s.mp4');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.setContent(`<html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H}"></canvas></body></html>`);
  await page.addScriptTag({ path: path.join(DIR, 'scene.js') });
  const grab = (t, type) => page.evaluate(([t, type]) => {
    renderFrame(t);
    return document.getElementById('c').toDataURL(type, 0.95).split(',')[1];
  }, [t, type]);

  const si = process.argv.indexOf('--stills');
  if (si > 0) {
    for (const t of process.argv[si + 1].split(',').map(Number)) {
      fs.writeFileSync(path.join(DIR, `still_${t}.png`), Buffer.from(await grab(t, 'image/png'), 'base64'));
    }
    await browser.close();
    return;
  }

  const silent = path.join(DIR, '.video_silent.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
  const N = FPS * DUR;
  for (let i = 0; i < N; i++) {
    const buf = Buffer.from(await grab(i / FPS, 'image/jpeg'), 'base64');
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % 30 === 0) process.stdout.write(`frame ${i}/${N}\n`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();

  // ---- sound, all synthesized: rumble + fire hiss + holy shimmer + demon laugh + chain whoosh + metal clank ----
  const lavfi = [
    'anoisesrc=d=10:c=brown:a=0.6:r=48000,lowpass=f=160,volume=1.4[rumble]',
    'anoisesrc=d=10:c=pink:a=0.25:r=48000,bandpass=f=1800:w=1400,volume=0.25,tremolo=f=7:d=0.6[fire]',
    "aevalsrc='0.06*(sin(2*PI*880*t)+sin(2*PI*1318.5*t)+sin(2*PI*1760*t))*min(1,t/0.7)*(1+0.3*sin(2*PI*6*t))':d=4.05:s=48000,afade=t=out:st=3.85:d=0.2,adelay=300|300[shimmer]",
    "aevalsrc='0.55*sin(2*PI*62*t+4*sin(2*PI*31*t))*(0.5+0.5*sin(2*PI*7*t))*min(1,t/0.1)':d=1.3:s=48000,lowpass=f=600,afade=t=out:st=1.0:d=0.3,adelay=2300|2300[laugh1]",
    "aevalsrc='0.55*sin(2*PI*58*t+4*sin(2*PI*29*t))*(0.5+0.5*sin(2*PI*7*t))*min(1,t/0.1)':d=1.5:s=48000,lowpass=f=600,afade=t=out:st=1.1:d=0.4,adelay=4450|4450[laugh2]",
    "anoisesrc=d=0.4:c=white:a=0.5:r=48000,highpass=f=900,afade=t=in:d=0.38:curve=exp,adelay=3950|3950[whoosh]",
    "aevalsrc='(0.7*sin(2*PI*180*t)*exp(-7*t)+0.45*sin(2*PI*523*t)*exp(-5*t)+0.35*sin(2*PI*1187*t)*exp(-6*t)+0.25*sin(2*PI*2411*t)*exp(-9*t))':d=1.5:s=48000,adelay=4350|4350[clank]",
    "aevalsrc='0.9*sin(2*PI*45*t)*exp(-4*t)':d=1:s=48000,adelay=4350|4350[boom]",
    '[rumble][fire][shimmer][laugh1][laugh2][whoosh][clank][boom]amix=inputs=8:normalize=0:duration=first,afade=t=in:d=0.4,afade=t=out:st=9.5:d=0.5,alimiter=limit=0.9[a]'
  ].join(';');
  const wav = path.join(DIR, '.sound.wav');
  let r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-filter_complex', lavfi, '-map', '[a]', '-t', '10', '-ac', '2', wav], { stdio: 'inherit' });
  if (r.status) throw new Error('audio synth failed');
  r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
  if (r.status) throw new Error('mux failed');
  fs.unlinkSync(silent); fs.unlinkSync(wav);
  console.log('wrote', OUT);
})();
