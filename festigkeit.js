/* EngiCalc Kern: Festigkeit. Rückgabe null = Eingaben unvollständig oder unzulässig. */
(function (root) {
  "use strict";

  // Biegeträger, Lastfall "1" beidseitig/Einzellast mittig, "2" beidseitig/Streckenlast,
  // "3" Kragträger/Einzellast am Ende, "4" Kragträger/Streckenlast.
  // F [N] bzw. q [N/mm] bei Streckenlast, L [mm], E [N/mm²], I [cm⁴], W [cm³], sigmaZul [N/mm²]
  // → f Durchbiegung [mm], M [Nmm], sigma [N/mm²], auslastung [-] (NaN ohne sigmaZul)
  function biegung({ fall, F, L, E, I, W, sigmaZul }) {
    const Imm = I * 1e4, Wmm = W * 1e3;
    if (!(F > 0 && L > 0 && E > 0 && Imm > 0 && Wmm > 0)) return null;
    let f, M;
    switch (fall) {
      case "1": f = F * Math.pow(L, 3) / (48 * E * Imm); M = F * L / 4; break;
      case "2": f = 5 * F * Math.pow(L, 4) / (384 * E * Imm); M = F * L * L / 8; break;
      case "3": f = F * Math.pow(L, 3) / (3 * E * Imm); M = F * L; break;
      case "4": f = F * Math.pow(L, 4) / (8 * E * Imm); M = F * L * L / 2; break;
      default: return null;
    }
    const sigma = M / Wmm;
    return { f, M, sigma, auslastung: sigmaZul > 0 ? sigma / sigmaZul : NaN };
  }

  // Zug/Druck, Biegung, Torsion und Vergleichsspannung nach GEH. F [N] (Druck negativ), A [mm²], Mb, Mt [Nm], W, Wp [cm³]
  // → sz, sb, tt, sv [N/mm²], auslastung [-]; fehlende Anteile zählen als 0,
  // eine Last ohne ihren Querschnittswert (F ohne A, Mb ohne W, Mt ohne Wp) → null.
  // sv gilt für die höchstbeanspruchte Randfaser: dort addieren sich die Beträge von sz und sb,
  // bei Zug auf der Biegezugseite, bei Druck auf der Biegedruckseite.
  function spannung({ F, A, Mb, W, Mt, Wp, sigmaZul }) {
    const MB = Mb * 1000, WW = W * 1e3, MT = Mt * 1000, WP = Wp * 1e3;
    const ohne = (last, wert) => !isNaN(last) && last !== 0 && !(wert > 0);
    if (ohne(F, A) || ohne(MB, WW) || ohne(MT, WP)) return null;
    const sz = (A > 0 && !isNaN(F)) ? F / A : 0;
    const sb = (WW > 0 && !isNaN(MB)) ? MB / WW : 0;
    const tt = (WP > 0 && !isNaN(MT)) ? MT / WP : 0;
    const sv = Math.sqrt(Math.pow(Math.abs(sz) + Math.abs(sb), 2) + 3 * tt * tt);
    return { sz, sb, tt, sv, auslastung: sigmaZul > 0 ? sv / sigmaZul : NaN };
  }

  // Tetmajer-Gerade für unelastisches Knicken: sigmaK = a − b·lambda [N/mm²], gültig unter der
  // Grenzschlankheit lambdaG, nach oben begrenzt durch die Streckgrenze Re (Quetschgrenze).
  const TETMAJER = { S235: { a: 310, b: 1.14, lambdaG: 105, Re: 235 } };

  // Knickung. Ab der Grenzschlankheit nach Euler, darunter für S235 nach Tetmajer.
  // beta Knicklängenbeiwert, L [mm], F [N], E [N/mm²], I [cm⁴], A [mm²],
  // werkstoff "S235" (Vorgabe); jeder andere Wert rechnet nur Euler, die Gültigkeit bleibt ungeprüft.
  // → Lk [mm], Fk [N], verfahren "euler" | "tetmajer" | "quetschgrenze", sicherheit (nur mit F),
  //   mit A zusätzlich lambda Schlankheit und sigmaK [N/mm²], bei S235 dazu eulerGueltig.
  //   Ohne A oder mit anderem Werkstoff fehlt eulerGueltig: Fk ist dann Euler ohne Prüfung der Grenze.
  function knickung({ beta, L, F, E, I, A, werkstoff = "S235" }) {
    const Imm = I * 1e4;
    if (!(beta > 0 && L > 0 && E > 0 && Imm > 0)) return null;
    const Lk = beta * L;
    const r = { Lk, Fk: Math.PI * Math.PI * E * Imm / (Lk * Lk), verfahren: "euler" };
    if (A > 0) {
      r.lambda = Lk / Math.sqrt(Imm / A);
      const t = TETMAJER[werkstoff];
      if (t) {
        r.eulerGueltig = !(r.lambda < t.lambdaG);
        if (!r.eulerGueltig) {
          const sigmaT = t.a - t.b * r.lambda;
          r.verfahren = sigmaT > t.Re ? "quetschgrenze" : "tetmajer";
          r.Fk = Math.min(sigmaT, t.Re) * A;
        }
      }
      r.sigmaK = r.Fk / A;
    }
    if (F > 0) r.sicherheit = r.Fk / F;
    return r;
  }

  // Querschnittswerte, alle Maße [mm]. form "rechteck" (a=b, b=h), "kreis" (a=d), "rohr" (a=D, b=d),
  // sonst Kastenprofil (a=B, b=H, c=b, d=h), scharfkantig gerechnet: Normprofile mit Eckradien
  // liegen 3 bis 5 % darunter → A [mm²], I [mm⁴], W [mm³]
  function querschnitt({ form, a, b, c, d }) {
    let A, I, W;
    if (form === "rechteck") {
      if (!(a > 0 && b > 0)) return null;
      A = a * b; I = a * Math.pow(b, 3) / 12; W = a * b * b / 6;
    } else if (form === "kreis") {
      if (!(a > 0)) return null;
      A = Math.PI / 4 * a * a; I = Math.PI * Math.pow(a, 4) / 64; W = Math.PI * Math.pow(a, 3) / 32;
    } else if (form === "rohr") {
      if (!(a > 0 && b >= 0 && b < a)) return null;
      A = Math.PI / 4 * (a * a - b * b);
      I = Math.PI * (Math.pow(a, 4) - Math.pow(b, 4)) / 64;
      W = I / (a / 2);
    } else {
      if (!(a > 0 && b > 0 && c >= 0 && d >= 0 && c < a && d < b)) return null;
      A = a * b - c * d;
      I = (a * Math.pow(b, 3) - c * Math.pow(d, 3)) / 12;
      W = I / (b / 2);
    }
    return { A, I, W };
  }

  const api = { biegung, spannung, knickung, querschnitt };
  if (typeof module === "object" && module.exports) module.exports = api;
  else (root.EngiCalc = root.EngiCalc || {}).festigkeit = api;
})(this);
