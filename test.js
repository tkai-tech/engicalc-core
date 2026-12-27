// Referenzwerte von Hand bzw. aus Lehrbuchgrößen nachgerechnet. Aufruf: node --test
const test = require("node:test");
const assert = require("node:assert");
const { stroemung, waerme, festigkeit, maschinenelemente, pumpen, akustik } = require("./index.js");

const nah = (ist, soll, tol = 1e-6) =>
  assert.ok(Math.abs(ist - soll) <= tol * Math.max(1, Math.abs(soll)), `${ist} ≠ ${soll}`);

test("Strömung", () => {
  const re = stroemung.reynolds({ v: 1, d: 100, nu: 1 });
  nah(re.Re, 1e5);
  assert.equal(re.bereich, "turbulent");
  assert.equal(stroemung.reynolds({ v: 0.02, d: 100, nu: 1 }).bereich, "laminar");

  // laminar: λ = 64/Re, 1 m³/h in DN 100 bei ν = 100 mm²/s
  const dl = stroemung.druckverlust({ q: 1, d: 100, l: 10, k: 0.05, rho: 900, nu: 100, zeta: 0 });
  assert.ok(dl.laminar);
  nah(dl.lambda, 64 / dl.Re);
  // turbulent, hydraulisch glatt bei Re = 1e5: λ ≈ 0,0180 (Moody)
  const dt = stroemung.druckverlust({ q: Math.PI / 4 * 0.01 * 3600, d: 100, l: 1, k: 0, rho: 1000, nu: 1, zeta: 0 });
  nah(dt.Re, 1e5);
  nah(dt.lambda, 0.0180, 0.01);

  const kv = stroemung.kv({ q: 10, dp: 1, rho: 1000 });
  nah(kv.kv, 10);
  nah(kv.kvs, 12);
  nah(stroemung.ausfluss({ h: 5, d: 10, mu: 1 }).v, Math.sqrt(98.1));
  nah(stroemung.bernoulli({ p1: 1, h1: 10, v1: 0, h2: 0, v2: 0, rho: 1000, dpv: 0 }).p2, 1e5 + 98100);
  assert.equal(stroemung.druckverlust({ q: 0, d: 100, l: 1, k: 0, rho: 1000, nu: 1, zeta: 0 }), null);
  // fehlende oder unzulässige Eingaben: null statt NaN
  assert.equal(stroemung.druckverlust({ q: 1, d: 100, l: 1, k: NaN, rho: 1000, nu: 1, zeta: 0 }), null);
  assert.equal(stroemung.druckverlust({ q: 1, d: 100, l: 1, k: 0, rho: 1000, nu: 1, zeta: NaN }), null);
  assert.equal(stroemung.druckverlust({ q: 1, d: 100, l: 1, k: -1, rho: 1000, nu: 1, zeta: 0 }), null);
  assert.equal(dt.uebergang, false);
  assert.equal(stroemung.druckverlust({ q: Math.PI / 4 * 0.01 * 3600 * 0.03, d: 100, l: 1, k: 0, rho: 1000, nu: 1, zeta: 0 }).uebergang, true);
  assert.equal(stroemung.bernoulli({ p1: 1, h1: 10, v1: 0, h2: 0, v2: 0, rho: 0, dpv: 0 }), null);
  assert.equal(stroemung.ausfluss({ h: 5, d: 10, mu: 1.5 }), null);
});

test("Wärme", () => {
  // 1/7,7 + 1/25 + 0,24/0,8
  nah(waerme.uWert({ alphaI: 7.7, alphaA: 25, s1: 240, lambda1: 0.8, a: 10, dt: 30 }).U, 1 / (1 / 7.7 + 0.04 + 0.3));
  const wt = waerme.waermetauscher({ typ: "gegen", th1: 90, th2: 60, tk1: 20, tk2: 50, m: 3600, cp: 4.19, U: 1000 });
  nah(wt.Q, 125700);
  nah(wt.lmtd, 40);                                      // gleiche Grädigkeit → LMTD = ΔT
  assert.equal(waerme.waermetauscher({ typ: "gleich", th1: 60, th2: 40, tk1: 50, tk2: 70, m: 1, cp: 1, U: 1 }).gueltig, false);
  nah(waerme.strahlung({ t1: 100, t2: 0, eps: 1, a: 1 }).qs, 783.7, 1e-3);
  nah(waerme.aufheizen({ m: 1000, c: 4.19, t1: 10, t2: 60, t: 1, eta: 1 }).P, 1000 * 4.19 * 50 / 3600);
  const iso = waerme.rohrisolierung({ d1: 50, s: 0, ti: 80, ta: 20, lambda: 0.04, alpha: 10, l: 1 });
  nah(iso.qm, iso.Q0);                                   // ohne Dämmung gleich dem blanken Rohr
  // Schicht 2 mit Dicke, aber ohne λ: früher fiel sie still weg (U 2,15 statt 0,337)
  assert.equal(waerme.uWert({ alphaI: 7.7, alphaA: 25, s1: 240, lambda1: 0.8, s2: 100 }), null);
  nah(waerme.uWert({ alphaI: 7.7, alphaA: 25, s1: 240, lambda1: 0.8, s2: 100, lambda2: 0.04 }).U, 1 / (1 / 7.7 + 0.04 + 0.3 + 2.5));
  assert.equal(waerme.uWert({ alphaI: 7.7, alphaA: 25, s1: NaN, lambda1: 0.8 }), null);
  assert.equal(waerme.uWert({ alphaI: 7.7, alphaA: 25, s1: -10, lambda1: 0.8 }), null);
  // warme Seite wird wärmer: Leistung negativ, also ungültig; unbekannte Bauart: null
  assert.equal(waerme.waermetauscher({ typ: "gegen", th1: 60, th2: 90, tk1: 20, tk2: 50, m: 3600, cp: 4.19, U: 1000 }).gueltig, false);
  assert.equal(waerme.waermetauscher({ typ: "kreuz", th1: 90, th2: 60, tk1: 20, tk2: 50, m: 3600, cp: 4.19, U: 1000 }), null);
  assert.equal(waerme.strahlung({ t1: 100, t2: 0, eps: 1.5, a: 1 }), null);
  assert.equal(waerme.aufheizen({ m: 1000, c: 4.19, t1: 10, t2: 60, t: 1, eta: 1.5 }), null);
});

test("Festigkeit", () => {
  const b = festigkeit.biegung({ fall: "1", F: 1000, L: 1000, E: 210000, I: 1, W: 1, sigmaZul: 250 });
  nah(b.f, 1e12 / (48 * 210000 * 1e4));
  nah(b.M, 250000);
  nah(b.sigma, 250);
  nah(b.auslastung, 1);
  // Euler-Formel allein (ohne A keine Schlankheit, also keine Umschaltung auf Tetmajer)
  nah(festigkeit.knickung({ beta: 1, L: 1000, F: 1, E: 210000, I: 1 }).Fk, Math.PI ** 2 * 210000 * 1e4 / 1e6);
  // S235, I 50 cm⁴, A 1200 mm² (i = 20,41 mm). Schlank (λ 147): Euler.
  const kE = festigkeit.knickung({ beta: 1, L: 3000, F: 20000, E: 210000, I: 50, A: 1200 });
  assert.equal(kE.verfahren, "euler");
  assert.equal(kE.eulerGueltig, true);
  nah(kE.Fk, 115145, 1e-4);
  // λ 73,48 unter der Grenzschlankheit 105: Tetmajer, σ_K = 310 − 1,14 · 73,48 = 226,2 N/mm², F_k = 271,5 kN
  const kT = festigkeit.knickung({ beta: 1, L: 1500, F: 20000, E: 210000, I: 50, A: 1200 });
  assert.equal(kT.verfahren, "tetmajer");
  assert.equal(kT.eulerGueltig, false);
  nah(kT.lambda, 73.48, 1e-3);
  nah(kT.Fk, 271500, 1e-3);
  nah(kT.sicherheit, 13.57, 1e-3);
  // λ 14,7: Tetmajer läge über der Streckgrenze, also 235 N/mm² · 1200 mm² = 282 kN
  const kQ = festigkeit.knickung({ beta: 1, L: 300, F: 20000, E: 210000, I: 50, A: 1200 });
  assert.equal(kQ.verfahren, "quetschgrenze");
  nah(kQ.Fk, 282000);
  // Anderer Werkstoff oder kein Querschnitt: Euler, Gültigkeit ungeprüft
  const kS = festigkeit.knickung({ beta: 1, L: 1500, F: 20000, E: 70000, I: 50, A: 1200, werkstoff: "sonstig" });
  assert.equal(kS.verfahren, "euler");
  assert.equal(kS.eulerGueltig, undefined);
  assert.equal(festigkeit.knickung({ beta: 1, L: 1500, F: 20000, E: 210000, I: 50 }).eulerGueltig, undefined);
  assert.equal(festigkeit.knickung({ beta: 0, L: 1500, F: 20000, E: 210000, I: 50, A: 1200 }), null);
  nah(festigkeit.spannung({ F: 0, A: 0, Mb: 0, W: 0, Mt: 200, Wp: 20, sigmaZul: 0 }).sv, Math.sqrt(300));
  // Druck plus Biegung: an der Biegedruckseite addieren sich die Beträge, −20 − 20 = −40 N/mm²
  nah(festigkeit.spannung({ F: -20000, A: 1000, Mb: 100, W: 5, Mt: 0, Wp: 0, sigmaZul: 100 }).sv, 40);
  const zug = festigkeit.spannung({ F: 10000, A: 500, Mb: 200, W: 10, Mt: 150, Wp: 20, sigmaZul: 156 });
  const druck = festigkeit.spannung({ F: -10000, A: 500, Mb: 200, W: 10, Mt: 150, Wp: 20, sigmaZul: 156 });
  nah(zug.sv, Math.sqrt(40 * 40 + 3 * 7.5 * 7.5));       // 42,06 N/mm²
  nah(druck.sv, zug.sv);
  assert.equal(druck.sz, -20);
  const r = festigkeit.querschnitt({ form: "rechteck", a: 10, b: 20 });
  nah(r.I, 10 * 8000 / 12);
  nah(r.W, 10 * 400 / 6);
  const kreis = festigkeit.querschnitt({ form: "kreis", a: 20 });
  const rohr = festigkeit.querschnitt({ form: "rohr", a: 20, b: 0 });
  nah(rohr.I, kreis.I);
  nah(rohr.W, kreis.W);
  assert.equal(festigkeit.querschnitt({ form: "rohr", a: 20, b: 20 }), null);
  assert.equal(festigkeit.biegung({ fall: "9", F: 1000, L: 1000, E: 210000, I: 1, W: 1 }), null);
  // Kraft ohne Querschnitt: früher fiel der Anteil still weg
  assert.equal(festigkeit.spannung({ F: 10000, A: 0, Mb: 200, W: 10, Mt: 0, Wp: 0 }), null);
  assert.equal(festigkeit.spannung({ F: 10000, A: 500, Mb: 200, W: NaN, Mt: 0, Wp: 0 }), null);
});

test("Maschinenelemente", () => {
  // Vorspannkraft so gewählt, dass die Vergleichsspannung genau nu · Rp beträgt
  const r = maschinenelemente.schraube({ gewinde: "M10", rp: 640, nu: 0.9, mu: 0.12 });
  const [As, P, d2] = maschinenelemente.GEWINDE.M10;
  const Wp = Math.PI * Math.pow(Math.sqrt(As * 4 / Math.PI), 3) / 12;
  const tau = r.Fv * (d2 / 2) * (P / (Math.PI * d2) + 0.12 / Math.cos(Math.PI / 6)) / Wp;
  nah(Math.sqrt((r.Fv / As) ** 2 + 3 * tau ** 2), 0.9 * 640);
  // Passfeder 12 × 8 nach DIN 6892 Methode C: tragende Höhe h − t1 = 8 − 5 = 3 mm, p = 10000 / (3 · 50) = 66,7 N/mm²
  const pf = maschinenelemente.passfeder({ d: 40, Mt: 200, h: 8, l: 50, n: 1, pZul: 100 });
  nah(pf.Fu, 10000);
  nah(pf.hTr, 3);
  nah(pf.p, 10000 / 150);
  nah(pf.lErf, 10000 / 300);
  nah(maschinenelemente.passfeder({ d: 40, Mt: 200, h: 8, l: 50, n: 2 }).p, 10000 / (3 * 50 * 2 * 0.75));
  nah(maschinenelemente.passfeder({ d: 40, Mt: 200, h: 8.5, l: 50, n: 1 }).hTr, 0.45 * 8.5);   // keine Normhöhe
  assert.equal(maschinenelemente.passfeder({ d: 40, Mt: 200, h: 8, l: 50, n: 3 }), null);
  assert.equal(maschinenelemente.passfeder({ d: 40, Mt: 200, h: 8, l: 50, n: 1.5 }), null);
  assert.equal(maschinenelemente.schraube({ gewinde: "M10", rp: 640, nu: 1.5, mu: 0.12 }), null);
  assert.equal(maschinenelemente.pressverbindung({ d: 50, l: 40, p: 50, mu: 0.1, S: 0.5 }), null);
  assert.ok(maschinenelemente.pressverbindung({ d: 50, l: 40, p: 50, mu: 0.1, S: NaN }).Mmax > 0);
  assert.equal(maschinenelemente.schweissnaht({ F: 10, faktor: 0, a: 5, l: 100 }), null);
  assert.equal(maschinenelemente.schweissnaht({ F: 10, faktor: NaN, a: 5, l: 100 }), null);
  assert.equal(maschinenelemente.pressverbindung({ d: 50, l: 40, p: 50, mu: 0.1, S: 2, Mt: 1e6 }).ausreichend, false);
  nah(maschinenelemente.schweissnaht({ F: 10, faktor: 1, a: 5, l: 100, sigmaZul: 20 }).s, 20);
  assert.equal(maschinenelemente.schraube({ gewinde: "M99", rp: 640, nu: 0.9, mu: 0.12 }), null);
  // VDI 2230 Blatt 1, Tab. A1 (μ = 0,12, ν = 0,9): F_M [kN] und M_A [Nm], Abweichung höchstens 1 %
  const vdi = [["M6", "8.8", 10.2, 10.1], ["M10", "10.9", 43.4, 71], ["M12", "10.9", 63.2, 123],
    ["M16", "8.8", 80.9, 206], ["M20", "8.8", 130, 415], ["M24", "12.9", 313, 1190]];
  for (const [gewinde, klasse, FM, MA] of vdi) {
    const s = maschinenelemente.schraube({ gewinde, klasse, nu: 0.9, mu: 0.12 });
    nah(s.Fv / 1000, FM, 0.01);
    nah(s.Ma / 1000, MA, 0.01);
  }
  // Kopfreibdurchmesser M10: (d_w 14,63 + d_h 11) / 2
  nah(maschinenelemente.GEWINDE.M10[3], 12.815);
  assert.equal(maschinenelemente.rp02("8.8", "M16"), 640);
  assert.equal(maschinenelemente.rp02("8.8", "M20"), 660);
  assert.equal(maschinenelemente.schraube({ gewinde: "M10", klasse: "9.9", nu: 0.9, mu: 0.12 }), null);
});

test("Pumpen", () => {
  nah(pumpen.pumpe({ q: 36, h: 10, rho: 1000, eta: 0.5, etaM: 0.9 }).Phyd, 981);
  assert.equal(pumpen.pumpe({ q: 36, h: 10, rho: 1000, eta: 70, etaM: 0.9 }), null);   // Prozent statt Anteil
  assert.equal(pumpen.pumpe({ q: 36, h: 10, rho: 1000, eta: 0.7, etaM: 1.2 }), null);
  assert.ok(pumpen.pumpe({ q: 36, h: 10, rho: 1000, eta: NaN, etaM: NaN }).Pw === undefined);
  // Prüfwerte der IAPWS-IF97, Tab. 35: 300 K, 500 K, 600 K
  nah(pumpen.dampfdruckWasser(300 - 273.15), 3536.58941, 1e-8);
  nah(pumpen.dampfdruckWasser(500 - 273.15), 2638897.76, 1e-8);
  nah(pumpen.dampfdruckWasser(600 - 273.15), 12344314.6, 1e-8);
  // NIST WebBook, Sättigungsdruck Wasser: 20 °C 2339,32 Pa, 100 °C 1,01418 bar, 150 °C 4,76165 bar, 200 °C 15,5493 bar
  nah(pumpen.dampfdruckWasser(20), 2339.32, 5e-4);
  nah(pumpen.dampfdruckWasser(100), 101418, 5e-4);
  nah(pumpen.dampfdruckWasser(150), 476165, 5e-4);
  nah(pumpen.dampfdruckWasser(200), 1554930, 5e-4);
  assert.ok(isNaN(pumpen.dampfdruckWasser(-5)));
  assert.ok(isNaN(pumpen.dampfdruckWasser(400)));
  assert.equal(pumpen.npsh({ pe: 300, t: 400, z: 3, hv: 1, rho: 900, erf: 2 }), null);
  nah(pumpen.foerderhoehe({ z: 5, dpv: 0, p2: 1.981, p1: 1, rho: 1000 }).HA, 15);
  const n = pumpen.npsh({ pe: 1.01418, t: 100, z: 3, hv: 1, rho: 958, erf: 1.5 });
  nah(n.vorhanden, 2, 1e-3);                                // Siedewasser: nur die Zulaufhöhe zählt
  assert.ok(Math.abs(n.reserve) < 0.001);
  // Druckbehälter 6 bar, 150 °C, Zulauf 4 m, h_v 1 m, ρ 917,0 kg/m³: (6 − 4,76165) · 1e5 / (917,0 · 9,81) + 3 = 16,77 m
  nah(pumpen.npsh({ pe: 6, t: 150, z: 4, hv: 1, rho: 917.008 }).vorhanden, 16.77, 1e-3);
});

test("Akustik", () => {
  nah(akustik.pegeladdition([80, 80, NaN]).L, 80 + 10 * Math.log10(2));
  nah(akustik.pegeladdition([70]).zuwachs, 0);
  assert.equal(akustik.pegeladdition([NaN]), null);
  nah(akustik.entfernung({ faktor: 20, L1: 90, r1: 1, r2: 2 }).dL, 20 * Math.log10(2));
  nah(akustik.schallleistung({ Lw: 100, r: 1, Q: 1 }).Ls, 10 * Math.log10(4 * Math.PI));
  assert.equal(akustik.pegeladdition([4000]), null);
  assert.equal(akustik.entfernung({ faktor: NaN, L1: 90, r1: 1, r2: 2 }), null);
  assert.equal(akustik.schallleistung({ Lw: 100, r: 1, Q: 0 }), null);
  assert.equal(akustik.schallleistung({ Lw: 100, r: 1, Q: NaN }), null);
});
