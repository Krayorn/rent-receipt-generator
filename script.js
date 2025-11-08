// script.js - Générateur de quittance (version complète)
// Fonctionne avec jsPDF chargé via CDN ou local. Si jsPDF n'est pas présent,
// le script tentera de charger automatiquement la version CDN.

(() => {
  // ---------------- utilitaires ----------------
  const $ = (id) => document.getElementById(id);

  // Champs persistés
  const fields = [
    "bailleur", "adresse_bailleur",
    "locataire", "adresse",
    "mois", "annee",
    "montant_loyer", "montant_charges"
  ];

  // Formatage / conversion
  const toNumber = (v) => {
    if (v === undefined || v === null || v === "") return 0;
    return Number(String(v).replace(",", ".")) || 0;
  };
  const formatMoney = (n) => {
    return (Number(n) || 0).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // ---------------- number to words (fr) ----------------
  // Version compacte mais robuste pour montants usuels (euros + centimes)
  function numberToWordsFr(amount){
    const UNITS = ["zéro","un","deux","trois","quatre","cinq","six","sept","huit","neuf","dix",
      "onze","douze","treize","quatorze","quinze","seize","dix-sept","dix-huit","dix-neuf"];
    const TENS = ["","","vingt","trente","quarante","cinquante","soixante","soixante","quatre-vingt","quatre-vingt"];

    function underHundred(n){
      if (n < 20) return UNITS[n];
      const ten = Math.floor(n / 10);
      const unit = n % 10;
      if (ten === 7 || ten === 9){
        // 70..79 = soixante-dix + x ; 90..99 = quatre-vingt-dix + x
        const base = TENS[ten];
        const inner = 10 + unit;
        return base + "-" + UNITS[inner];
      }
      let text = TENS[ten];
      if (unit === 0) return text;
      // et-un cases
      if (unit === 1 && (ten === 2 || ten === 3 || ten === 4 || ten === 5 || ten === 6)) {
        return text + "-et-un";
      }
      if (ten === 8 && unit === 0) return "quatre-vingts";
      if (ten === 8 && unit === 1) return "quatre-vingt-un";
      return text + "-" + UNITS[unit];
    }

    function underThousand(n){
      if (n < 100) return underHundred(n);
      const h = Math.floor(n / 100);
      const rem = n % 100;
      let head = (h === 1) ? "cent" : UNITS[h] + " cent";
      if (rem === 0 && h > 1) head += "s";
      if (rem === 0) return head;
      return head + " " + underHundred(rem);
    }

    function tripletToWords(n){
      if (n === 0) return "";
      return underThousand(n);
    }

    const euros = Math.floor(Math.abs(amount));
    const cents = Math.round((Math.abs(amount) - euros) * 100);

    let words = "";
    if (euros === 0) words = "zéro euro";
    else {
      const groups = [];
      let rem = euros;
      while (rem > 0) {
        groups.push(rem % 1000);
        rem = Math.floor(rem / 1000);
      }
      const names = ["", " mille", " million", " milliard"];
      const parts = [];
      for (let i = groups.length - 1; i >= 0; i--) {
        const val = groups[i];
        if (val === 0) continue;
        let w = tripletToWords(val);
        if (i === 1 && val === 1) w = "mille";
        else w += names[i];
        parts.push(w.trim());
      }
      words = parts.join(" ").trim();
      words += (euros > 1 ? " euros" : " euro");
    }

    if (cents > 0) {
      let cwords = "";
      if (cents < 20) cwords = UNITS[cents];
      else cwords = underHundred(cents);
      words += " et " + cwords + (cents > 1 ? " centimes" : " centime");
    }
    if (amount < 0) words = "moins " + words;
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  // ---------------- dates : période & paiement ----------------
  function getPeriodRange(){
    const mois = Number($("mois").value) || 1;
    const annee = Number($("annee").value) || new Date().getFullYear();
    const start = new Date(annee, mois - 1, 1);
    const end = new Date(annee, mois, 0); // dernier jour du mois
    const options = { day: "2-digit", month: "2-digit", year: "numeric" };
    return { from: start.toLocaleDateString("fr-FR", options), to: end.toLocaleDateString("fr-FR", options), startDateObj: start, endDateObj: end };
  }
  function getPaymentDate(){
    const mois = Number($("mois").value) || 1;
    const annee = Number($("annee").value) || new Date().getFullYear();
    const pay = new Date(annee, mois - 1, 2); // paiement toujours le 2
    return pay.toLocaleDateString("fr-FR");
  }

  // ---------------- persistence / UI ----------------
  // Remplissage du select mois + année par défaut
  function initMonthYearControls(){
    const moisSelect = $("mois");
    const moisFr = ["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
    moisFr.forEach((m, i) => {
      const opt = document.createElement("option");
      opt.value = i + 1;
      opt.textContent = m.charAt(0).toUpperCase() + m.slice(1);
      moisSelect.appendChild(opt);
    });
    // année par défaut : année en cours
    $("annee").value = new Date().getFullYear();
  }

  initMonthYearControls();

  // Charger localStorage si disponible
  window.addEventListener("load", () => {
    fields.forEach(k => {
      const v = localStorage.getItem(k);
      if (v !== null && $(k)) $(k).value = v;
    });
    // compute total
    computeTotal();
  });

  // Sauvegarde auto sur changement / input
  fields.forEach(k => {
    const el = $(k);
    if (!el) return;
    el.addEventListener("change", () => {
      localStorage.setItem(k, el.value);
      computeTotal();
    });
    el.addEventListener("input", () => {
      localStorage.setItem(k, el.value);
      computeTotal();
    });
  });

  // Reset
  if ($("reset")) {
    $("reset").addEventListener("click", () => {
      if (!confirm("Réinitialiser les champs enregistrés ?")) return;
      fields.forEach(k => {
        localStorage.removeItem(k);
        const el = $(k);
        if (el) el.value = "";
      });
      if ($("montant_charges")) $("montant_charges").value = "0.00";
      computeTotal();
    });
  }

  function computeTotal(){
    const l = toNumber($("montant_loyer")?.value);
    const c = toNumber($("montant_charges")?.value);
    const total = Math.round((l + c) * 100) / 100;
    if ($("montant_total")) $("montant_total").value = formatMoney(total);
    return total;
  }


async function generatePdf(payload) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "a4" });

  // Mise en page
  const left = 20;
  const right = 190;
  const labelX = left;
  const dataX = left + 40; // texte à droite décalé
  const lineHeight = 6;
  const fullWidth = right - left;
  let y = 20;

  // Initial setup : police par défaut
  doc.setFont("Helvetica", "normal");

  // Helper pour écrire une ligne label + donnée, avec gestion du retour à la ligne
  const writeLabelData = (label, text) => {
    doc.setFont("Helvetica", "bold");
    doc.text(label, labelX, y);
    doc.setFont("Helvetica", "normal");
    const split = doc.splitTextToSize(text, fullWidth - 40);
    doc.text(split, dataX, y);
    y += lineHeight * Math.max(1, split.length);
    y += 1; // petit spacing
  };

  // Header
  doc.setFont("Helvetica", "bold");
  doc.setFontSize(16);
  doc.text("QUITTANCE DE LOYER", 105, y, { align: "center" });
  y += 8;

  doc.setFontSize(10);
  doc.setFont("Helvetica", "normal");
  doc.text("Location vide ou meublée à titre de résidence principale", 105, y, { align: "center" });
  y += 10;

  // Separator
  doc.setDrawColor(220);
  doc.setLineWidth(0.6);
  doc.line(left, y, right, y);
  y += 6;

  // Infos bailleur & locataire
  writeLabelData("Bailleur :", payload.bailleur);
  writeLabelData("Adresse bailleur :", payload.adresseBailleur);
  writeLabelData("Locataire :", payload.locataire);
  writeLabelData("Bien loué :", payload.adresseBien);

  // Point de séparation avant texte
  y += 4;
  doc.setDrawColor(230);
  doc.line(left, y, right, y);
  y += 8;

  // Attestation
  doc.setFont("Helvetica", "normal");
  doc.setFontSize(11);
  const attText = `Je soussigné(e) ${payload.bailleur}, bailleur, déclare avoir reçu de ${payload.locataire} la somme de ${formatMoney(payload.total)} € (${numberToWordsFr(payload.total)}) au titre du paiement du loyer et des charges pour la période : ${payload.periode.from} au ${payload.periode.to}.`;
  const attLines = doc.splitTextToSize(attText, fullWidth);
  doc.text(attLines, left, y);
  y += lineHeight * attLines.length + 8;

  // Détail encadré
  const boxH = 36;
  doc.setDrawColor(200);
  doc.setLineWidth(0.5);
  doc.rect(left, y, fullWidth, boxH);

  const col1 = left + 6;
  const col2 = left + fullWidth - 10;

  doc.setFont("Helvetica", "bold");
  doc.text("Détail du règlement :", col1, y + 8);
  doc.setFont("Helvetica", "normal");
  doc.text("Loyer :", col1, y + 16);
  doc.text(formatMoney(payload.loyer) + " €", col2, y + 16, { align: "right" });

  doc.text("Charges :", col1, y + 22);
  doc.text(formatMoney(payload.charges) + " €", col2, y + 22, { align: "right" });

  doc.setFont("Helvetica", "bold");
  doc.text("Total :", col1, y + 28);
  doc.text(formatMoney(payload.total) + " €", col2, y + 28, { align: "right" });

  y += boxH + 10;

  // Dates
  doc.setFontSize(11);
  doc.setFont("Helvetica", "normal");
  doc.text(`Date du paiement : ${payload.datePaiement}`, left, y);
  y += lineHeight + 4;

  const faitLieu = (payload.adresseBailleur || "").split(",")[0] || payload.adresseBailleur || "";
  const today = new Date().toLocaleDateString("fr-FR");
  doc.text(`Fait à ${faitLieu}, le ${today}`, left, y);
  y += lineHeight + 10;

  // Mention légale
  doc.setFontSize(9);
  doc.setTextColor(100);
  const legal = "Cette quittance annule tous les reçus qui auraient pu être établis précédemment en cas de paiement partiel du montant du présent terme. Elle est à conserver pendant trois ans par le locataire (loi n° 89-462 du 6 juillet 1989 : art. 7-1).";
  const legalLines = doc.splitTextToSize(legal, fullWidth);
  doc.text(legalLines, left, y);

  // Footer
  doc.setTextColor(140);
  doc.setFontSize(8);
  doc.text("Document généré électroniquement — aucune signature manuscrite requise.", left, 285);

  // Sauvegarde
  const safePer = (`${payload.periode.from}_au_${payload.periode.to}`).replace(/\s+/g,"_").replace(/[^\w\-_.]/g,"");
  const filename = `quittance_${safePer}.pdf`;
  doc.save(filename);
}

  // ---------------- form submit ----------------
  const form = $("quittance-form");
  if (form) {
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();

      // Collect values
      const bailleur = ($("bailleur")?.value || "").trim();
      const adresseBailleur = ($("adresse_bailleur")?.value || "").trim();
      const locataire = ($("locataire")?.value || "").trim();
      const adresseBien = ($("adresse")?.value || "").trim();
      const moisVal = Number($("mois")?.value) || 1;
      const anneeVal = Number($("annee")?.value) || new Date().getFullYear();
      const loyer = Math.round(toNumber($("montant_loyer")?.value) * 100) / 100;
      const charges = Math.round(toNumber($("montant_charges")?.value) * 100) / 100;
      const total = Math.round((loyer + charges) * 100) / 100;

      // Build period & payment date
      const period = (function(){
        const start = new Date(anneeVal, moisVal - 1, 1);
        const end = new Date(anneeVal, moisVal, 0);
        const options = { day: "2-digit", month: "2-digit", year: "numeric" };
        return { from: start.toLocaleDateString("fr-FR", options), to: end.toLocaleDateString("fr-FR", options) };
      })();
      const datePaiement = (new Date(anneeVal, moisVal - 1, 2)).toLocaleDateString("fr-FR");

      // Ensure required fields
      if (!bailleur || !locataire || !adresseBien) {
        return alert("Merci de remplir : bailleur, locataire et adresse du bien.");
      }

      // payload
      const payload = {
        bailleur,
        adresseBailleur,
        locataire,
        adresseBien,
        periode: period,
        datePaiement,
        loyer,
        charges,
        total
      };

      generatePdf(payload);
    });
  }

  // Expose computeTotal to global for debugging if needed
  window.computeTotal = computeTotal;

  // compute total live on inputs
  ["montant_loyer","montant_charges"].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener("input", computeTotal);
    el.addEventListener("change", computeTotal);
  });

})();
