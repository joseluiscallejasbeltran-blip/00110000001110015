// app.js
import { jsPDF } from "jspdf";
import SignaturePad from "signature_pad";

document.addEventListener("DOMContentLoaded", () => {
  const splash = document.getElementById("splash");
  // keep splash for a short moment to allow assets to load, then fade
  setTimeout(() => {
    if (splash) {
      splash.classList.add("hidden");
      // remove from DOM after transition to free space
      setTimeout(() => splash.remove(), 700);
    }
  }, 900);
});

const items = [
  "SAL SACO 25 KGS BAHIA",
  "MANTECA SANTA LUCIA 24KGS",
  "ACEITE PRIMECHEF N01 CANOLA/ SOYA BIDON 20 LITROS",
  "MANTECA DE SOYA ALTEÑA PERLA DE 25 KG",
  "HARINA REGULAR WINGOLD 50 LBS",
  "HARINA REGULAR BOUNCER 50 LBS",
  "ACEITE SOYA AVO OILS 35 LBS",
  "MANTECA DE PUERCO VIVA LARD 48 LBS 745634",
  "MANTECA FLAVOR KING 50 LBS",
  "MANTECA DE PUERCO FRY KING 50 LBS 745634 VERDE",
  "CREMA BAVARIA F. FILLING CUB/40 LBS 748352",
  "MANTECA LIQUIDA CREMOSA PARA FREIR 33.5 LBS",
  "MANTECA DE PALMA ALL PURPOSE OLERA 39-43 DE 50 LB"
];

const entregaSelect = document.getElementById("entregaSelect");
const itemsSection = document.getElementById("itemsSection");
const itemsList = document.getElementById("itemsList");
const controls = document.getElementById("controls");
const finalizarBtn = document.getElementById("finalizar");
const downloadLink = document.getElementById("downloadLink");
const addAllZero = document.getElementById("addAllZero");
const clienteInput = document.getElementById("cliente");
const fechaInput = document.getElementById("fecha");
const horaInput = document.getElementById("hora");
const signatureCanvas = document.getElementById("signaturePad");
const clearSig = document.getElementById("clearSig");
const signatureCanvas2 = document.getElementById("signaturePad2");
const clearSig2 = document.getElementById("clearSig2");

// ensure fecha shows today's date on load if empty
if (!fechaInput.value) {
  // hardcode "today" as 2025-11-20 per requirement
  fechaInput.value = "2025-11-20";
}

let sigPad; // receiver
let sigPad2; // entregador
let lastBlob = null;
let lastPdfName = "control_entrega_marcelo_t.pdf";

function resizeCanvasToDisplaySize(canvas) {
  // set canvas CSS size to its layout size, and set actual pixel buffer using devicePixelRatio
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.max(window.devicePixelRatio || 1, 1);
  const cssWidth = Math.round(rect.width);
  const cssHeight = Math.round(rect.height || 120); // fallback height
  // apply css size explicitly (keeps layout stable)
  canvas.style.width = cssWidth + "px";
  canvas.style.height = cssHeight + "px";
  const newWidth = Math.round(cssWidth * dpr);
  const newHeight = Math.round(cssHeight * dpr);
  if (canvas.width !== newWidth || canvas.height !== newHeight) {
    // clear pixel buffer and set new size
    canvas.width = newWidth;
    canvas.height = newHeight;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    // ensure white background so exported PNG isn't fully transparent
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cssWidth, cssHeight);
  }
}

// ensure signature pads are created after canvas is sized
function setupSignature() {
  // size canvases first
  resizeCanvasToDisplaySize(signatureCanvas);
  if (signatureCanvas2) resizeCanvasToDisplaySize(signatureCanvas2);

  // destroy existing pads if present (recreate cleanly)
  if (sigPad) {
    try { sigPad.off && sigPad.off(); } catch(e) {}
  }
  if (sigPad2) {
    try { sigPad2.off && sigPad2.off(); } catch(e) {}
  }

  sigPad = new SignaturePad(signatureCanvas, { backgroundColor: 'rgba(255,255,255,0)', penColor: 'black' });
  if (signatureCanvas2) {
    sigPad2 = new SignaturePad(signatureCanvas2, { backgroundColor: 'rgba(255,255,255,0)', penColor: 'black' });
  }

  // on resize, re-size canvas and clear pads to avoid coordinate mismatch
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      // reinitialize sizes then clear pads (preserve no strokes to avoid misalignment)
      resizeCanvasToDisplaySize(signatureCanvas);
      if (signatureCanvas2) resizeCanvasToDisplaySize(signatureCanvas2);
      if (sigPad) sigPad.clear();
      if (sigPad2) sigPad2.clear();
    }, 120);
  });
}
function buildItems() {
  itemsList.innerHTML = "";
  items.forEach((label, idx) => {
    const id = `itm-${idx}`;
    const row = document.createElement("div");
    row.className = "item";
    row.dataset.index = idx;
    row.innerHTML = `
      <div class="top">
        <input type="checkbox" id="${id}-chk" />
        <div class="label"><div class="desc" tabindex="0">${label}</div></div>
      </div>
      <div class="details">
        <div class="qty">
          <div class="qty-display" aria-live="polite" style="margin-left:8px;color:#333;min-width:28px;text-align:right;border:1px solid #eee;padding:6px;border-radius:6px;cursor:pointer">0</div>
        </div>
      </div>
    `;
    itemsList.appendChild(row);

    const chk = row.querySelector(`#${id}-chk`);
    const qtyDisplay = row.querySelector(".qty-display");
    const desc = row.querySelector(".desc");

    // open qty modal when clicking description or qty display
    const opener = (e) => {
      e.preventDefault();
      openQtyModal(idx, label);
    };
    desc.addEventListener("click", opener);
    desc.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") opener(e); });
    qtyDisplay.addEventListener("click", opener);

    // keep display synced with stored value (default 0)
    qtyDisplay.textContent = "0";

    // if user toggles checkbox off, clear the displayed qty and stored value
    chk.addEventListener("change", () => {
      if (!chk.checked) {
        setItemQty(idx, 0);
        qtyDisplay.textContent = "0";
      } else {
        // if checked but qty is 0, leave it zero until user edits
        const current = getStoredQty(idx) || 0;
        qtyDisplay.textContent = String(current);
      }
    });
  });
}

// simple in-memory qty store
const qtyStore = {};
function setItemQty(idx, qty) {
  qtyStore[idx] = Number(qty) || 0;
  const row = itemsList.querySelector(`.item[data-index="${idx}"]`);
  if (row) {
    row.querySelector("input[type=checkbox]").checked = Number(qty) > 0;
    row.querySelector(".qty-display").textContent = String(Number(qty) || 0);
  }
}
function getStoredQty(idx) {
  return qtyStore[idx] || 0;
}

// modal logic
const qtyModal = document.getElementById("qtyModal");
const modalQtyInput = document.getElementById("modalQtyInput");
const qtyModalLabel = document.getElementById("qtyModalLabel");
const modalCancel = document.getElementById("modalCancel");
const modalSave = document.getElementById("modalSave");
let modalActiveIndex = null;

function openQtyModal(idx, labelText) {
  modalActiveIndex = idx;
  qtyModalLabel.textContent = labelText;
  // important: do NOT prefill any digit automatically — leave blank
  modalQtyInput.value = "";
  qtyModal.classList.remove("hidden");
  setTimeout(() => modalQtyInput.focus(), 120);
}

function closeQtyModal() {
  modalActiveIndex = null;
  modalQtyInput.value = "";
  qtyModal.classList.add("hidden");
}

modalCancel.addEventListener("click", (e) => {
  e.preventDefault();
  closeQtyModal();
});

modalSave.addEventListener("click", (e) => {
  e.preventDefault();
  const v = modalQtyInput.value === "" ? 0 : Number(modalQtyInput.value);
  const idx = modalActiveIndex;
  if (idx == null) return closeQtyModal();
  // set and reflect in UI
  setItemQty(idx, v);
  closeQtyModal();
});

// allow pressing Enter to save, Escape to cancel
modalQtyInput.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") {
    ev.preventDefault();
    modalSave.click();
  } else if (ev.key === "Escape") {
    ev.preventDefault();
    modalCancel.click();
  }
});

entregaSelect.addEventListener("change", (e) => {
  const v = e.target.value;
  if (v === "si") {
    itemsSection.classList.remove("hidden");
    controls.classList.remove("hidden");
    if (!sigPad) setupSignature();
    if (!fechaInput.value) fechaInput.value = "2025-11-20";
    // set hora automatically to current time (HH:MM)
    const now = new Date();
    const hh = String(now.getHours()).padStart(2,'0');
    const mm = String(now.getMinutes()).padStart(2,'0');
    horaInput.value = `${hh}:${mm}`;
  } else {
    itemsSection.classList.add("hidden");
    controls.classList.add("hidden");
  }
});

addAllZero.addEventListener("click", () => {
  Object.keys(qtyStore).forEach(k => setItemQty(k, 0));
  // also clear checkboxes
  itemsList.querySelectorAll("input[type=checkbox]").forEach(c => c.checked = false);
});

clearSig.addEventListener("click", () => { if (sigPad) sigPad.clear(); });
clearSig2.addEventListener("click", () => { if (sigPad2) sigPad2.clear(); });

function collectSelected() {
  const rows = itemsList.querySelectorAll(".item");
  const selected = [];
  rows.forEach((r, i) => {
    const chk = r.querySelector(`input[type=checkbox]`);
    const qty = Number(getStoredQty(i) || 0);
    if (chk.checked && qty > 0) {
      selected.push({
        code: items[i],
        qty: qty
      });
    }
  });
  return selected;
}

async function generatePDF(data) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const left = 40;
  const headerBaseY = 40; // base top margin for header/logo area

  // helper: load local image asset as data URL
  async function loadImageDataUrl(path) {
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error("Image fetch failed");
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch (err) {
      return null;
    }
  }

  // try to load logo (small) and draw top-right if available
  const logoDataUrl = await loadImageDataUrl("/LOGO DSC MARCA REGISTRADA (1).png");
  let logoHeightUsed = 0;
  if (logoDataUrl) {
    // place slightly larger logo top-right (approx coordinates)
    try {
      const imgProps = doc.getImageProperties(logoDataUrl);
      const maxW = 120; // increased from 90
      const maxH = 56;  // increased from 40
      const scale = Math.min(maxW / imgProps.width, maxH / imgProps.height, 1);
      const imgW = imgProps.width * scale;
      const imgH = imgProps.height * scale;
      const x = 595 - imgW - 40; // letter width approx 612pt, keep margin
      const logoY = headerBaseY; // draw logo at top margin
      doc.addImage(logoDataUrl, "PNG", x, logoY - 6, imgW, imgH);
      logoHeightUsed = imgH;
    } catch (e) {
      // ignore image errors
    }
  }

  // Position header text to align alongside the logo (slightly up)
  let y = headerBaseY;
  if (logoHeightUsed > 0) {
    // place header roughly centered vertically to the logo, with slight upward shift
    y = headerBaseY + Math.max(6, Math.floor(logoHeightUsed / 2) - 6);
  }
  // If no logo, y stays at default 40

  doc.setFontSize(14);
  doc.setTextColor(10,50,20);
  doc.text("Control de Entrega de Mercancías — Marcelo T.", left, y);
  y += 22;
  doc.setFontSize(11);
  doc.setTextColor(60,60,60);
  doc.text(`Cliente: ${data.cliente}`, left, y);

  // Print Fecha and Hora stacked (one below the other) in the PDF
  y += 16;
  doc.text(`Fecha: ${data.fecha}`, left, y);
  y += 16;
  if (data.hora) {
    doc.text(`Hora: ${data.hora}`, left, y);
  }
  // previously Fecha and Hora were on the same line; now they are printed one under the other
  y += 18;

  doc.setLineWidth(0.6);
  doc.line(left, y, 560, y);
  y += 14;

  doc.setFontSize(11);
  if (data.items.length === 0) {
    doc.text("No se registraron artículos seleccionados.", left, y);
    y += 18;
  } else {
    const tableLeft = left;
    const colCode = 10;
    const colEnt = 420;
    doc.text("Artículo", tableLeft + colCode, y);
    doc.text("Entregado", tableLeft + colEnt, y);
    y += 12;
    doc.setLineWidth(0.4);
    doc.line(tableLeft, y, 560, y);
    y += 12;
    data.items.forEach(it => {
      const lines = doc.splitTextToSize(it.code, 380);
      doc.text(lines, tableLeft + colCode, y);
      doc.text(String(it.qty), tableLeft + colEnt, y);
      y += lines.length * 12 + 8;
      if (y > 720) { doc.addPage(); y = 40; }
    });
  }

  y += 20;
  doc.setLineWidth(0.6);
  doc.line(left, y, 560, y);
  y += 12;
  doc.text("Firma (receptor):", left, y);

  // add receiver signature image if exists
  if (sigPad && !sigPad.isEmpty()) {
    const dataUrl = sigPad.toDataURL("image/png");
    const imgProps = doc.getImageProperties(dataUrl);
    const maxW = 200;
    const scale = Math.min(1, maxW / imgProps.width);
    const imgW = imgProps.width * scale;
    const imgH = imgProps.height * scale;
    doc.addImage(dataUrl, "PNG", left + 110, y - 12, imgW, imgH);
  } else {
    doc.setFontSize(10);
    doc.setTextColor(160,160,160);
    doc.text("(Sin firma)", left + 120, y);
  }

  // second signature block
  const sig2Y = y + 80;
  doc.text("Firma (quien entrega):", left, sig2Y);
  if (sigPad2 && !sigPad2.isEmpty()) {
    const dataUrl2 = sigPad2.toDataURL("image/png");
    const imgProps2 = doc.getImageProperties(dataUrl2);
    const maxW2 = 200;
    const scale2 = Math.min(1, maxW2 / imgProps2.width);
    const imgW2 = imgProps2.width * scale2;
    const imgH2 = imgProps2.height * scale2;
    doc.addImage(dataUrl2, "PNG", left + 150, sig2Y - 12, imgW2, imgH2);
  } else {
    doc.setFontSize(10);
    doc.setTextColor(160,160,160);
    doc.text("(Sin firma)", left + 160, sig2Y);
  }

  doc.setFontSize(9);
  doc.setTextColor(120,120,120);
  doc.text("Documento generado automáticamente. Verifique y envíe a lcallejas@distribucionessantacruz.com", left, 770);

  return doc;
}

// Add formatting helpers used by the PDF generator
function formatDateLong(isoDate) {
  // expect isoDate like "YYYY-MM-DD" or Date-compatible string
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    // try Date fallback
    const d = new Date(isoDate);
    if (isNaN(d)) return isoDate;
    const y = d.getFullYear();
    const m = d.getMonth();
    const day = d.getDate();
    const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
    return `${day} de ${months[m]} de ${y}`;
  }
  const [y, m, d] = parts.map(Number);
  const months = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  const monthName = months[(m || 1) - 1] || "";
  return `${Number(d)} de ${monthName} de ${y}`;
}

function formatTime12(hhmm) {
  // expects "HH:MM" (24h). returns "h:MM AM/PM" or empty string if input falsy
  if (!hhmm) return "";
  const parts = hhmm.split(":");
  if (parts.length < 2) return hhmm;
  let h = Number(parts[0]);
  const m = parts[1].padStart(2, "0");
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m} ${ampm}`;
}

finalizarBtn.addEventListener("click", async () => {
  finalizarBtn.disabled = true;
  finalizarBtn.textContent = "Generando PDF...";
  const payload = {
    cliente: clienteInput.value || "Marcelo T.",
    // convert short ISO date to long Spanish format for the PDF
    fecha: formatDateLong(fechaInput.value || new Date().toISOString().slice(0,10)),
    hora: formatTime12(horaInput.value || ''),
    items: collectSelected()
  };

  const doc = await generatePDF(payload);
  const blob = doc.output("blob");
  const url = URL.createObjectURL(blob);

  // store blob for sharing/downloading
  lastBlob = blob;

  downloadLink.href = url;
  downloadLink.download = lastPdfName;
  downloadLink.classList.remove("hidden");

  finalizarBtn.textContent = "Finalizar entrega y generar PDF";
  finalizarBtn.disabled = false;
});

buildItems();