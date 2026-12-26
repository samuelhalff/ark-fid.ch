// Static SVG chart of the barometer (new entries per year by legal form, GE+VD),
// one file per language, written next to the JSON so it can be embedded with
// <img>. Every number comes from the barometer JSON.

export const COLORS = Object.freeze({
  sa: "#1f1f1f",
  sarl: "#b8622f",
  ei: "#8c8c8c",
  snc: "#dba57f",
  assoc: "#4d6b73",
  branch: "#b7c3c6",
  other: "#e4ddd3",
});

export const LABELS = Object.freeze({
  fr: {
    title: "Nouvelles inscriptions au registre du commerce, Genève et Vaud, par forme juridique",
    keys: { sa: "SA", sarl: "Sàrl", ei: "Entreprise individuelle", snc: "SNC", assoc: "Association, fondation", branch: "Succursale", other: "Autre" },
    partial: (m) => `jan.–${m}`,
    months: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
    source: "Source : FOSC (amtsblattportal.ch), rubrique HR01. Calcul : Ark Fiduciaire, ark-fid.ch",
  },
  en: {
    title: "New entries in the commercial register, Geneva and Vaud, by legal form",
    keys: { sa: "Company limited by shares (SA)", sarl: "Limited liability company (Sàrl)", ei: "Sole proprietorship", snc: "General partnership", assoc: "Association, foundation", branch: "Branch", other: "Other" },
    partial: (m) => `Jan–${m}`,
    months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    source: "Source: SOGC (amtsblattportal.ch), rubric HR01. Analysis: Ark Fiduciaire, ark-fid.ch",
  },
  de: {
    title: "Neueintragungen im Handelsregister, Genf und Waadt, nach Rechtsform",
    keys: { sa: "AG", sarl: "GmbH", ei: "Einzelunternehmen", snc: "Kollektivgesellschaft", assoc: "Verein, Stiftung", branch: "Zweigniederlassung", other: "Andere" },
    partial: (m) => `Jan.–${m}`,
    months: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
    source: "Quelle: SHAB (amtsblattportal.ch), Rubrik HR01. Auswertung: Ark Fiduciaire, ark-fid.ch",
  },
});

/** Yearly totals by legal form (GE+VD) from the monthly rows. */
export function yearlyLegalForms(data) {
  const years = new Map();
  for (const m of data.months) {
    const y = m.month.slice(0, 4);
    if (!years.has(y)) years.set(y, { year: y, months: 0, forms: Object.fromEntries(data.legalFormKeys.map((k) => [k, 0])) });
    const e = years.get(y);
    e.months++;
    for (const k of data.legalFormKeys) e.forms[k] += m.GE.legalForms[k] + m.VD.legalForms[k];
  }
  return [...years.values()];
}

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderSvg(data, lang) {
  const L = LABELS[lang];
  const keys = data.legalFormKeys;
  const years = yearlyLegalForms(data);
  const W = 760;
  const H = 440;
  const left = 56;
  const right = 16;
  const top = 64;
  const bottom = 128;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const max = Math.max(...years.map((y) => keys.reduce((s, k) => s + y.forms[k], 0)));
  const step = max > 8000 ? 2000 : 1000;
  const yMax = Math.ceil(max / step) * step;
  const band = plotW / years.length;
  const barW = Math.min(56, band * 0.62);
  const lastMonthIdx = Number(data.lastMonth.slice(5, 7)) - 1;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t">`);
  out.push(`<title id="t">${esc(L.title)}</title>`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  out.push(`<g font-family="system-ui, -apple-system, 'Segoe UI', Arial, sans-serif" fill="#1f1f1f">`);
  out.push(`<text x="${left}" y="28" font-size="15" font-weight="600">${esc(L.title)}</text>`);
  for (let v = 0; v <= yMax; v += step) {
    const y = top + plotH - (v / yMax) * plotH;
    out.push(`<line x1="${left}" x2="${W - right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e6e6e6"/>`);
    out.push(`<text x="${left - 8}" y="${(y + 4).toFixed(1)}" font-size="11" text-anchor="end" fill="#6b6b6b">${v.toLocaleString("fr-CH").replace(/ /g, " ")}</text>`);
  }
  years.forEach((y, i) => {
    const x = left + band * i + (band - barW) / 2;
    let acc = 0;
    for (const k of keys) {
      const v = y.forms[k];
      if (!v) continue;
      const h = (v / yMax) * plotH;
      const yy = top + plotH - ((acc + v) / yMax) * plotH;
      out.push(`<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" fill="${COLORS[k]}"><title>${esc(`${y.year} ${L.keys[k]}: ${v}`)}</title></rect>`);
      acc += v;
    }
    const total = acc;
    out.push(`<text x="${(x + barW / 2).toFixed(1)}" y="${(top + plotH - (total / yMax) * plotH - 6).toFixed(1)}" font-size="11" text-anchor="middle">${total}</text>`);
    const label = y.months < 12 ? `${y.year}*` : y.year;
    out.push(`<text x="${(x + barW / 2).toFixed(1)}" y="${top + plotH + 16}" font-size="12" text-anchor="middle">${label}</text>`);
  });
  // Legend
  const legendTop = top + plotH + 36;
  keys.forEach((k, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = left + col * 172;
    const y = legendTop + row * 20;
    out.push(`<rect x="${x}" y="${y - 9}" width="10" height="10" fill="${COLORS[k]}"/>`);
    out.push(`<text x="${x + 15}" y="${y}" font-size="11">${esc(L.keys[k])}</text>`);
  });
  const partialYear = years.find((y) => y.months < 12);
  const note = partialYear ? `* ${partialYear.year}${lang === "fr" ? " : " : ": "}${L.partial(L.months[lastMonthIdx])}. ` : "";
  out.push(`<text x="${left}" y="${H - 14}" font-size="10.5" fill="#6b6b6b">${esc(note + L.source)}</text>`);
  out.push(`</g></svg>`);
  return `${out.join("\n")}\n`;
}
