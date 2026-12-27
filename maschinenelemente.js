/* EngiCalc Kern: Maschinenelemente. Rückgabe null = Eingaben unvollständig oder unzulässig. */
(function (root) {
  "use strict";

  // Regelgewinde: [Spannungsquerschnitt As mm², Steigung P mm, Flankendurchmesser d2 mm,
  // mittlerer Reibdurchmesser der Kopfauflage Dkm = (dw + dh)/2 mm]
  // dw Auflagedurchmesser Sechskantkopf (ISO 4014/4017, Mindestwert), dh Durchgangsbohrung "mittel" (ISO 273)
  const GEWINDE = {
    M6:  [20.1, 1.0, 5.35, 7.74],
    M8:  [36.6, 1.25, 7.19, 10.315],
    M10: [58.0, 1.5, 9.03, 12.815],
    M12: [84.3, 1.75, 10.86, 15.065],
    M16: [157, 2.0, 14.70, 19.995],
    M20: [245, 2.5, 18.38, 25.095],
    M24: [353, 3.0, 22.05, 29.805]
  };

  // Mindeststreckgrenze Rp0,2 nach ISO 898-1 [N/mm²]. klasse "8.8" | "10.9" | "12.9", gewinde "M6".."M24"
  function rp02(klasse, gewinde) {
    const d = parseFloat(String(gewinde).slice(1));
    return { "8.8": d <= 16 ? 640 : 660, "10.9": 940, "12.9": 1100 }[klasse];
  }

  // Schraube, vereinfacht nach VDI 2230: Montagevorspannkraft, bei der σ_red = nu · Rp0,2 (Zug + Torsion,
  // Torsion mit W_p = π/12 · d0³ wie in VDI 2230), eine Reibzahl für Gewinde und Kopfauflage.
  // gewinde "M6".."M24", klasse "8.8" | "10.9" | "12.9" oder rp [N/mm²] direkt, nu Ausnutzung [-], mu Reibzahl [-]
  // → As [mm²], rp [N/mm²], Fv [N], Ma Anziehmoment [Nmm], Fq übertragbare Querkraft je Fuge bei μ = 0,15 [N]
  function schraube({ gewinde, klasse, rp, nu, mu }) {
    const g = GEWINDE[gewinde];
    if (klasse !== undefined) rp = rp02(klasse, gewinde);
    if (!g || !(rp > 0 && nu > 0 && nu <= 1 && mu > 0)) return null;
    const [As, P, d2, Dkm] = g;
    const tanPhi = P / (Math.PI * d2);
    const tanRho = mu / Math.cos(Math.PI / 6);
    const d0 = Math.sqrt(As * 4 / Math.PI);
    const Wp = Math.PI * Math.pow(d0, 3) / 12;
    const kTau = (d2 / 2) * (tanPhi + tanRho) / Wp;
    const kSig = 1 / As;
    const Fv = nu * rp / Math.sqrt(kSig * kSig + 3 * kTau * kTau);
    const Ma = Fv * (0.16 * P + mu * (0.58 * d2 + Dkm / 2));
    return { As, rp, Fv, Ma, Fq: Fv * 0.15 };
  }

  // Pressverbindung. d, l [mm], p Fugendruck [N/mm²], mu [-], S Sicherheit [-] (mindestens 1), Mt [Nm]
  // → Af [mm²], Mmax [Nmm], Fax [N], Mzul [Nmm] (nur mit S), ausreichend (nur mit S und Mt)
  function pressverbindung({ d, l, p, mu, S, Mt }) {
    if (!(d > 0 && l > 0 && p > 0 && mu > 0) || S < 1) return null;
    const Mmax = p * mu * Math.PI * d * d * l / 2;
    const r = { Af: Math.PI * d * l, Mmax, Fax: p * mu * Math.PI * d * l };
    if (S > 0) {
      r.Mzul = Mmax / S;
      if (Mt > 0) r.ausreichend = Mt * 1000 <= r.Mzul;
    }
    return r;
  }

  // Wellennuttiefe t1 [mm] nach DIN 6885-1, Schlüssel ist die Passfederhöhe h [mm]
  const T1 = { 2: 1.2, 3: 1.8, 4: 2.5, 5: 3, 6: 3.5, 7: 4, 8: 5, 9: 5.5, 10: 6, 11: 7, 12: 7.5, 14: 9,
    16: 10, 18: 11, 20: 12, 22: 13, 25: 15, 28: 17, 32: 20 };

  // Passfeder, Flächenpressung an der Nabe nach DIN 6892 Methode C: tragende Höhe h − t1 (DIN 6885-1),
  // für andere Höhen 0,45·h; bei 2 Federn Traganteil 0,75.
  // d [mm], Mt [Nm], h, l [mm], n Anzahl (1 oder 2), pZul [N/mm²]
  // → Fu [N], hTr tragende Höhe [mm], p [N/mm²], auslastung, lErf [mm] (nur mit pZul)
  function passfeder({ d, Mt, h, l, n, pZul }) {
    const MT = Mt * 1000;
    if (!(d > 0 && MT > 0 && h > 0 && l > 0 && (n === 1 || n === 2))) return null;
    const Fu = 2 * MT / d;
    const hTr = T1[h] ? h - T1[h] : 0.45 * h;
    const phi = n === 2 ? 0.75 : 1;
    const p = Fu / (hTr * l * n * phi);
    const r = { Fu, hTr, p, auslastung: pZul > 0 ? p / pZul : NaN };
    if (pZul > 0) r.lErf = Fu / (hTr * pZul * n * phi);
    return r;
  }

  // Schweißnaht. F [kN], faktor 1 Zug, 0,65 Schub, a, l [mm], sigmaZul [N/mm²]
  // → Aw [mm²], s bewertete Spannung [N/mm²], auslastung, lErf [mm] (nur mit sigmaZul)
  function schweissnaht({ F, faktor, a, l, sigmaZul }) {
    const FN = F * 1000;
    if (!(FN > 0 && faktor > 0 && a > 0 && l > 0)) return null;
    const Aw = a * l;
    const s = FN / Aw / faktor;
    const r = { Aw, s, auslastung: sigmaZul > 0 ? s / sigmaZul : NaN };
    if (sigmaZul > 0) r.lErf = FN / (a * sigmaZul * faktor);
    return r;
  }

  const api = { GEWINDE, rp02, schraube, pressverbindung, passfeder, schweissnaht };
  if (typeof module === "object" && module.exports) module.exports = api;
  else (root.EngiCalc = root.EngiCalc || {}).maschinenelemente = api;
})(this);
