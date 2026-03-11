/* ─── State ──────────────────────────────────────────── */
let currentTab       = 'upload';
let selectedFile     = null;
let mediaRecorder    = null;
let recordedChunks   = [];
let recordingStream  = null;
let recTimerInterval = null;
let recSeconds       = 0;
let audioCtx         = null;
let analyser         = null;
let liveAnimFrame    = null;

/* ─── Tab Switching ──────────────────────────────────── */
function switchTab(tab, btn) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('panel-upload').style.display = tab === 'upload' ? '' : 'none';
  document.getElementById('panel-record').style.display = tab === 'record' ? '' : 'none';
  if (tab === 'upload') stopRecording(true);
  updateTranscribeBtn();
}

/* ─── Drag & Drop ────────────────────────────────────── */
function handleDragOver(e) {
  e.preventDefault();
  document.getElementById('dropZone').classList.add('dragover');
}
function handleDragLeave() {
  document.getElementById('dropZone').classList.remove('dragover');
}
function handleDrop(e) {
  e.preventDefault();
  document.getElementById('dropZone').classList.remove('dragover');
  const file = e.dataTransfer.files[0];
  if (file && file.type.startsWith('audio/')) {
    setFile(file);
  } else {
    showToast('Please drop an audio file.', 'error');
  }
}
function handleFileSelect(e) {
  const file = e.target.files[0];
  if (file) setFile(file);
}

function setFile(file) {
  selectedFile = file;
  document.getElementById('dropZone').style.display    = 'none';
  document.getElementById('filePreview').style.display = '';
  document.getElementById('fileName').textContent      = file.name;
  document.getElementById('fileSize').textContent      = formatBytes(file.size);
  drawStaticWaveform(file);
  updateTranscribeBtn();
}

function clearFile(e) {
  if (e) e.stopPropagation();
  selectedFile = null;
  document.getElementById('fileInput').value            = '';
  document.getElementById('dropZone').style.display     = '';
  document.getElementById('filePreview').style.display  = 'none';
  document.getElementById('waveformContainer').style.display = 'none';
  updateTranscribeBtn();
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

/* ─── Static Waveform ────────────────────────────────── */
function drawStaticWaveform(file) {
  const container = document.getElementById('waveformContainer');
  const canvas    = document.getElementById('waveformCanvas');
  container.style.display = '';

  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const ctx    = new (window.AudioContext || window.webkitAudioContext)();
      const buffer = await ctx.decodeAudioData(e.target.result);
      const mins   = Math.floor(buffer.duration / 60);
      const secs   = Math.floor(buffer.duration % 60).toString().padStart(2, '0');
      document.getElementById('audioDuration').textContent = `${mins}:${secs}`;
      renderWaveform(canvas, buffer.getChannelData(0));
      await ctx.close();
    } catch {
      renderFakeWaveform(canvas);
      document.getElementById('audioDuration').textContent = '—';
    }
  };
  reader.readAsArrayBuffer(file);
}

function renderWaveform(canvas, data) {
  const W = canvas.offsetWidth || 620;
  const H = 72;
  canvas.width = W; canvas.height = H;
  const ctx  = canvas.getContext('2d');
  const step = Math.ceil(data.length / W);
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0,    '#4f46e5');
  grad.addColorStop(0.5,  '#0891b2');
  grad.addColorStop(1,    '#4f46e5');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = grad;
  for (let i = 0; i < W; i++) {
    let max = 0;
    for (let j = 0; j < step; j++) {
      const v = Math.abs(data[i * step + j] || 0);
      if (v > max) max = v;
    }
    const barH = Math.max(2, max * H * 0.9);
    ctx.fillRect(i, (H - barH) / 2, 1.5, barH);
  }
}

function renderFakeWaveform(canvas) {
  const W = canvas.offsetWidth || 620;
  const H = 72;
  canvas.width = W; canvas.height = H;
  const ctx  = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0,   '#4f46e5');
  grad.addColorStop(0.5, '#0891b2');
  grad.addColorStop(1,   '#4f46e5');
  ctx.fillStyle = grad;
  for (let i = 0; i < W; i += 3) {
    const h = 5 + Math.abs(Math.sin(i * 0.09) * 24 + Math.sin(i * 0.04) * 18);
    ctx.fillRect(i, (H - h) / 2, 2, h);
  }
}

/* ─── Recording ──────────────────────────────────────── */
async function toggleRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopRecording(false);
  } else {
    await startRecording();
  }
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordingStream = stream;
    recordedChunks  = [];

    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'audio/webm' });
      selectedFile = new File([blob], 'recording.webm', { type: 'audio/webm' });
      updateTranscribeBtn();
    };
    mediaRecorder.start(100);

    document.getElementById('micBtn').classList.add('recording');
    document.getElementById('micIcon').style.display  = 'none';
    document.getElementById('stopIcon').style.display = '';
    document.getElementById('recLabel').textContent   = 'Recording… click to stop';

    recSeconds = 0;
    recTimerInterval = setInterval(() => {
      recSeconds++;
      const m = String(Math.floor(recSeconds / 60)).padStart(2, '0');
      const s = String(recSeconds % 60).padStart(2, '0');
      document.getElementById('recTimer').textContent = `${m}:${s}`;
    }, 1000);

    startLiveWaveform(stream);
  } catch {
    showToast('Microphone access denied.', 'error');
  }
}

function stopRecording(silent) {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
  if (recordingStream) { recordingStream.getTracks().forEach(t => t.stop()); recordingStream = null; }
  clearInterval(recTimerInterval);
  stopLiveWaveform();

  document.getElementById('micBtn').classList.remove('recording');
  document.getElementById('micIcon').style.display  = '';
  document.getElementById('stopIcon').style.display = 'none';

  if (!silent && recSeconds > 0) {
    document.getElementById('recLabel').textContent = `Saved — ${document.getElementById('recTimer').textContent}`;
    showToast('Recording saved! Ready to transcribe.', 'success');
  } else if (silent) {
    document.getElementById('recLabel').textContent  = 'Click the mic to begin recording';
    document.getElementById('recTimer').textContent  = '00:00';
  }
}

/* ─── Live Waveform ──────────────────────────────────── */
function startLiveWaveform(stream) {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  audioCtx.createMediaStreamSource(stream).connect(analyser);

  const canvas = document.getElementById('liveCanvas');
  canvas.width  = canvas.offsetWidth || 620;
  canvas.height = 56;
  const bufLen  = analyser.frequencyBinCount;
  const data    = new Uint8Array(bufLen);

  function draw() {
    liveAnimFrame = requestAnimationFrame(draw);
    analyser.getByteFrequencyData(data);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const bw = (canvas.width / bufLen) * 2.2;
    let x = 0;
    for (let i = 0; i < bufLen; i++) {
      const h   = (data[i] / 255) * canvas.height;
      const a   = 0.4 + (data[i] / 255) * 0.6;
      const g   = ctx.createLinearGradient(0, canvas.height - h, 0, canvas.height);
      g.addColorStop(0, `rgba(79,70,229,${a})`);
      g.addColorStop(1, `rgba(8,145,178,${a})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(x, canvas.height - h, Math.max(1, bw), h, 2);
      ctx.fill();
      x += bw + 1;
    }
  }
  draw();
}

function stopLiveWaveform() {
  if (liveAnimFrame) cancelAnimationFrame(liveAnimFrame);
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  const c = document.getElementById('liveCanvas');
  c.getContext('2d').clearRect(0, 0, c.width, c.height);
}

/* ─── Transcription ──────────────────────────────────── */
async function transcribe() {
  if (!selectedFile) return;
  setProcessingUI(true);
  animateProgress();

  const form = new FormData();
  form.append('audio', selectedFile);

  try {
    const res = await fetch('/transcribe', { method: 'POST', body: form });
    if (!res.ok) throw new Error(`Server error ${res.status}`);
    const data = await res.json();
    const text = data.transcription || data.text || '';
    const sentiment = data.sentiment[0].label;
    const score = data.sentiment[0].score.toFixed(2);
    finishProgress(() => {
    setProcessingUI(false);

    const finalText = text + "\n\nSentiment: " + sentiment + " (" + score + ")";
    showOutput(finalText);
  });
    // finishProgress(() => { setProcessingUI(false); showOutput(text); });
  } catch (err) {
    finishProgress(() => { setProcessingUI(false); showToast('Transcription failed: ' + err.message, 'error'); });
  }
}

/* ─── UI State ───────────────────────────────────────── */
function setProcessingUI(on) {
  const btn = document.getElementById('transcribeBtn');
  btn.disabled = on;
  document.getElementById('btnContent').style.display = on ? 'none' : '';
  document.getElementById('btnLoader').style.display  = on ? '' : 'none';
  document.getElementById('progressWrap').style.display = on ? '' : 'none';
}

let progTimeout;
const STEPS = [
  { id: 'step1', pct: 18 },
  { id: 'step2', pct: 48 },
  { id: 'step3', pct: 82 },
  { id: 'step4', pct: 97 },
];

function animateProgress() {
  STEPS.forEach(s => {
    const el = document.getElementById(s.id);
    el.classList.remove('active', 'done');
  });
  document.getElementById('progressFill').style.width = '0%';

  const delays = [0, 400, 1100, 600];
  STEPS.forEach((s, i) => {
    setTimeout(() => {
      document.getElementById('progressFill').style.width = s.pct + '%';
      STEPS.forEach((ss, j) => {
        const el = document.getElementById(ss.id);
        el.classList.toggle('active', j === i);
        el.classList.toggle('done',   j < i);
      });
    }, delays.slice(0, i + 1).reduce((a, b) => a + b, 0));
  });
}

function finishProgress(cb) {
  clearTimeout(progTimeout);
  document.getElementById('progressFill').style.width = '100%';
  STEPS.forEach((s, i) => {
    const el = document.getElementById(s.id);
    el.classList.remove('active'); el.classList.add('done');
  });
  setTimeout(cb, 450);
}

/* ─── Output ─────────────────────────────────────────── */
function showOutput(text) {
  const card = document.getElementById('outputCard');
  card.style.display  = '';
  card.style.opacity  = '0';
  document.getElementById('outputText').textContent = text;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  document.getElementById('wordCount').textContent = words + ' words';
  document.getElementById('charCount').textContent = text.length + ' chars';
  requestAnimationFrame(() => {
    card.classList.add('visible');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function clearOutput() {
  const card = document.getElementById('outputCard');
  card.classList.remove('visible');
  card.style.opacity   = '0';
  card.style.transform = 'translateY(12px)';
  setTimeout(() => { card.style.display = 'none'; }, 380);
}

/* ─── Copy / Download ────────────────────────────────── */
async function copyText() {
  const text = document.getElementById('outputText').textContent;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    const btn  = document.getElementById('copyBtn');
    const orig = btn.innerHTML;
    btn.classList.add('copied');
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Copied!`;
    showToast('Copied to clipboard!', 'success');
    setTimeout(() => { btn.innerHTML = orig; btn.classList.remove('copied'); }, 2200);
  } catch {
    showToast('Copy failed.', 'error');
  }
}

function downloadText() {
  const text = document.getElementById('outputText').textContent;
  if (!text) return;
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = 'transcription.txt';
  a.click();
  showToast('Downloaded!', 'success');
}

/* ─── Helpers ────────────────────────────────────────── */
function updateTranscribeBtn() {
  document.getElementById('transcribeBtn').disabled = !selectedFile;
}

let toastTimer;
function showToast(msg, type = '') {
  clearTimeout(toastTimer);
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className   = 'toast show ' + type;
  toastTimer = setTimeout(() => { t.className = 'toast'; }, 3000);
}

/* ─── Ripple ─────────────────────────────────────────── */
const rippleStyle = document.createElement('style');
rippleStyle.textContent = `@keyframes ripple-out { to { transform: scale(1); opacity: 0; } }`;
document.head.appendChild(rippleStyle);

document.addEventListener('click', e => {
  const btn = e.target.closest('.btn-transcribe, .act-btn, .btn-primary-sm, .btn-outline-sm');
  if (!btn || btn.disabled) return;
  const rect   = btn.getBoundingClientRect();
  const size   = Math.max(rect.width, rect.height) * 2;
  const ripple = document.createElement('span');
  ripple.style.cssText = `
    position:absolute; border-radius:50%; pointer-events:none;
    width:${size}px; height:${size}px;
    left:${e.clientX - rect.left - size / 2}px;
    top:${e.clientY - rect.top - size / 2}px;
    background:rgba(255,255,255,0.2);
    transform:scale(0); animation:ripple-out 0.5s ease-out forwards;
  `;
  if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
  btn.style.overflow = 'hidden';
  btn.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove());
});