const connBadge = document.getElementById("conn-badge");
const errorBanner = document.getElementById("error-banner");
const errorText = document.getElementById("error-text");
const btnReconnect = document.getElementById("btn-reconnect");
const btnMic = document.getElementById("btn-mic");
const btnReset = document.getElementById("btn-reset");
const micBar = document.getElementById("mic-bar");
const speakerState = document.getElementById("speaker-state");
const transcriptBox = document.getElementById("transcript-box");
const textForm = document.getElementById("text-form");
const textInput = document.getElementById("text-input");

const kpiAutomated = document.getElementById("kpi-automated");
const kpiHuman = document.getElementById("kpi-human");
const kpiLatency = document.getElementById("kpi-latency");
const kpiAvgLatency = document.getElementById("kpi-avg-latency");
const pendingBadge = document.getElementById("pending-badge");
const approvalQueue = document.getElementById("approval-queue");
const actionTimeline = document.getElementById("action-timeline");
const customersTbody = document.getElementById("customers-tbody");
const inventoryTbody = document.getElementById("inventory-tbody");
const poList = document.getElementById("po-list");

let ws = null;
let micActive = false;
let micStream = null;
let captureCtx = null;
let workletNode = null;

// 24 kHz playback context & barge-in tracking
let playCtx = null;
let nextPlayTime = 0;
let activeSources = [];
let latencies = [];
let isSpeaking = false;
let silenceTimer = null;

function showError(msg) {
  errorText.textContent = msg;
  errorBanner.classList.remove("hidden");
  connBadge.textContent = "Error";
  connBadge.className = "badge badge-err";
}

function clearError() {
  errorBanner.classList.add("hidden");
}

function stopPlayback() {
  for (const src of activeSources) {
    try { src.stop(); } catch (_) {}
  }
  activeSources = [];
  if (playCtx) {
    nextPlayTime = playCtx.currentTime;
  }
  speakerState.textContent = micActive ? "Listening..." : "Idle";
}

function playPcm24k(base64Data) {
  if (!playCtx) {
    playCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
  }
  if (playCtx.state === "suspended") {
    playCtx.resume();
  }
  const bin = atob(base64Data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768.0;

  const buffer = playCtx.createBuffer(1, float32.length, 24000);
  buffer.getChannelData(0).set(float32);

  const src = playCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(playCtx.destination);

  const now = playCtx.currentTime;
  if (nextPlayTime < now) nextPlayTime = now;
  src.start(nextPlayTime);
  nextPlayTime += buffer.duration;

  activeSources.push(src);
  speakerState.textContent = "Agent speaking...";
  src.onended = () => {
    activeSources = activeSources.filter((s) => s !== src);
    if (activeSources.length === 0) {
      speakerState.textContent = micActive ? "Listening..." : "Idle";
    }
  };
}

function appendTranscript(speaker, text) {
  const empty = transcriptBox.querySelector(".empty-state");
  if (empty) empty.remove();

  // Append to last bubble if same speaker for cleaner streaming
  const last = transcriptBox.lastElementChild;
  if (last && last.dataset.speaker === speaker) {
    const body = last.querySelector(".msg-body");
    body.textContent += (body.textContent.endsWith(" ") || text.startsWith(" ") ? "" : " ") + text;
  } else {
    const div = document.createElement("div");
    div.className = `msg ${speaker === "user" ? "msg-user" : "msg-agent"}`;
    div.dataset.speaker = speaker;
    div.innerHTML = `<span class="msg-tag">${speaker === "user" ? "Shopkeeper" : "Bol-Khata"}</span><span class="msg-body"></span>`;
    div.querySelector(".msg-body").textContent = text;
    transcriptBox.appendChild(div);
  }
  transcriptBox.scrollTop = transcriptBox.scrollHeight;
}

function renderDashboard(state) {
  if (!state) return;

  kpiAutomated.textContent = state.counters?.automated ?? 0;
  kpiHuman.textContent = state.counters?.needing_human ?? 0;

  const pendingApprovals = (state.approvals || []).filter((a) => a.status === "pending");
  pendingBadge.textContent = `${pendingApprovals.length} pending`;
  pendingBadge.className = `badge ${pendingApprovals.length > 0 ? "badge-warn" : "badge-neutral"}`;

  if (pendingApprovals.length === 0) {
    approvalQueue.innerHTML = `<div class="empty-state">No pending approvals.</div>`;
  } else {
    approvalQueue.innerHTML = pendingApprovals
      .map((a) => {
        const d = a.details_parsed || {};
        const summary =
          a.kind === "credit_limit_exceeded"
            ? `${d.customer_name || "Customer"}: +₹${d.amount} (${d.qty} ${d.item}) exceeds limit ₹${d.credit_limit}`
            : a.kind === "high_value_po"
            ? `PO #${d.po_id}: ${d.qty} ${d.unit || ""} ${d.item} — ₹${d.total_amount}`
            : JSON.stringify(d);
        return `
          <div class="approval-item">
            <div><strong>#${a.id} ${a.kind}</strong></div>
            <div>${summary}</div>
            <div class="approval-actions">
              <button class="btn btn-sm btn-approve" onclick="resolveApproval(${a.id}, 'approved')">Approve</button>
              <button class="btn btn-sm btn-reject" onclick="resolveApproval(${a.id}, 'rejected')">Reject</button>
            </div>
          </div>`;
      })
      .join("");
  }

  const actions = state.actions || [];
  if (actions.length === 0) {
    actionTimeline.innerHTML = `<div class="empty-state">Waiting for tool calls...</div>`;
  } else {
    actionTimeline.innerHTML = actions
      .map((act) => {
        const badgeCls =
          act.status === "done"
            ? "badge-ok"
            : act.status === "waiting for human"
            ? "badge-warn"
            : "badge-err";
        const timeStr = new Date(act.created_at).toLocaleTimeString();
        return `
          <div class="action-item">
            <div class="action-top">
              <strong>${act.tool_name}</strong>
              <span class="badge ${badgeCls}">${act.status} • ${act.latency_ms} ms</span>
            </div>
            <div>${act.summary}</div>
            <div class="muted">${timeStr}</div>
          </div>`;
      })
      .join("");
  }

  customersTbody.innerHTML = (state.customers || [])
    .map(
      (c) => `
      <tr>
        <td><strong>${c.name}</strong><br><span class="muted">${c.shop_name}</span></td>
        <td>₹${c.balance.toFixed(0)}</td>
        <td>₹${c.credit_limit.toFixed(0)}</td>
      </tr>`
    )
    .join("");

  inventoryTbody.innerHTML = (state.inventory || [])
    .map((item) => {
      const low = item.stock_qty < item.low_stock_threshold;
      return `
        <tr>
          <td><strong>${item.name}</strong></td>
          <td>₹${item.unit_price}/${item.unit}</td>
          <td>${item.stock_qty} ${item.unit}</td>
          <td><span class="badge ${low ? "badge-err" : "badge-ok"}">${low ? "Low" : "OK"}</span></td>
        </tr>`;
    })
    .join("");

  const pos = state.purchase_orders || [];
  poList.innerHTML =
    pos.length > 0
      ? `<strong>Recent POs:</strong> ` +
        pos.slice(0, 4).map((p) => `#${p.id} ${p.item} (${p.qty}) ₹${p.total_amount} [${p.status}]`).join(" • ")
      : "";
}

window.resolveApproval = async (id, decision) => {
  try {
    const res = await fetch(`/api/approvals/${id}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    renderDashboard(data.state);
  } catch (err) {
    showError(`Failed to resolve approval: ${err.message}`);
  }
};

function connectWebSocket() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  connBadge.textContent = "Connecting...";
  connBadge.className = "badge badge-warn";

  ws.onopen = () => {
    clearError();
    connBadge.textContent = "Connected";
    connBadge.className = "badge badge-ok";
    btnMic.disabled = false;
  };

  ws.onmessage = (evt) => {
    const msg = JSON.parse(evt.data);
    if (msg.type === "state") {
      renderDashboard(msg.state);
    } else if (msg.type === "transcript") {
      appendTranscript(msg.speaker, msg.text);
    } else if (msg.type === "audio") {
      playPcm24k(msg.data);
    } else if (msg.type === "interrupted") {
      stopPlayback();
    } else if (msg.type === "latency") {
      const ms = Math.round(msg.latency_ms);
      latencies.push(ms);
      kpiLatency.textContent = `${ms} ms`;
      const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
      kpiAvgLatency.textContent = `${avg} ms`;
    } else if (msg.type === "error") {
      showError(msg.message);
    }
  };

  ws.onclose = () => {
    connBadge.textContent = "Disconnected";
    connBadge.className = "badge badge-err";
    btnMic.disabled = true;
    stopMic();
    showError("WebSocket disconnected. Click Reconnect to resume.");
  };

  ws.onerror = () => {
    showError("WebSocket connection error.");
  };
}

async function startMic() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    captureCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    await captureCtx.audioWorklet.addModule("/static/pcm-processor.js");
    const source = captureCtx.createMediaStreamSource(micStream);
    workletNode = new AudioWorkletNode(captureCtx, "pcm-processor");

    workletNode.port.onmessage = (e) => {
      const { pcm, rms } = e.data;
      micBar.style.width = `${Math.min(100, Math.round(rms * 400))}%`;

      // Client-side barge-in: if user speaks loudly while agent is playing, stop playback immediately
      if (rms > 0.03) {
        if (!isSpeaking) {
          isSpeaking = true;
          if (activeSources.length > 0) stopPlayback();
        }
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(() => {
          isSpeaking = false;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "speech_end" }));
          }
        }, 350);
      }

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(pcm);
      }
    };

    source.connect(workletNode);
    const silentGain = captureCtx.createGain();
    silentGain.gain.value = 0;
    workletNode.connect(silentGain);
    silentGain.connect(captureCtx.destination);
    micActive = true;
    btnMic.textContent = "⏹️ Stop Voice";
    btnMic.classList.add("active");
    speakerState.textContent = "Listening...";
  } catch (err) {
    showError(`Microphone error: ${err.message}`);
  }
}

function stopMic() {
  micActive = false;
  if (workletNode) { workletNode.disconnect(); workletNode = null; }
  if (captureCtx) { captureCtx.close(); captureCtx = null; }
  if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
  micBar.style.width = "0%";
  btnMic.textContent = "🎙️ Start Voice";
  btnMic.classList.remove("active");
  speakerState.textContent = "Idle";
}

btnMic.addEventListener("click", () => {
  if (micActive) stopMic();
  else startMic();
});

btnReconnect.addEventListener("click", () => {
  if (ws) ws.close();
  connectWebSocket();
});

btnReset.addEventListener("click", async () => {
  await fetch("/api/reset", { method: "POST" });
  transcriptBox.innerHTML = `<div class="empty-state">Demo DB reset. Ready!</div>`;
  latencies = [];
  kpiLatency.textContent = "—";
  kpiAvgLatency.textContent = "—";
});

textForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = textInput.value.trim();
  if (!text) return;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "text_turn", text }));
    textInput.value = "";
  } else {
    showError("WebSocket is not connected.");
  }
});

document.querySelectorAll(".demo-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const prompt = btn.dataset.prompt;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "text_turn", text: prompt }));
    } else {
      textInput.value = prompt;
    }
  });
});

// Initial load
fetch("/api/state").then((r) => r.json()).then(renderDashboard).catch(() => {});
connectWebSocket();

// PWA Service Worker & Install prompt
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

const btnInstall = document.getElementById("btn-install");
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  if (btnInstall) btnInstall.classList.remove("hidden");
});
if (btnInstall) {
  btnInstall.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    btnInstall.classList.add("hidden");
  });
}
