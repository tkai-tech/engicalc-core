/* EngiCalc Kern: Pumpentechnik. Rückgabe null = Eingaben unvollständig oder unzulässig. */
(function (root) {
  "use strict";
  const g = 9.81;

  // Pumpenleistung. q [m³/h], h Förderhöhe [m], rho [kg/m³], eta Pumpe, etaM Motor [-] (als Anteil, höchstens 1)
  // → Phyd, Pw (nur mit eta), Pel (nur mit eta und etaM) [W], dp [Pa]
  function pumpe({ q, h, rho, eta, etaM }) {
    const Q = q / 3600;
    if (!(Q > 0 && h > 0 && rho > 0) || eta > 1 || etaM > 1) return null;
    const Phyd = rho * g * Q * h;
    const r = { Phyd, dp: rho * g * h };
    if (eta > 0) {
      r.Pw = Phyd / eta;
      if (etaM > 0) r.Pel = r.Pw / etaM;
    }
    return r;
  }

  // Anlagenförderhöhe. z geodätisch [m], dpv Verluste, p2 Druck Ziel, p1 Druck Saugseite [bar], rho [kg/m³]
  // → hz, hp, hv, HA [m]
  function foerderhoehe({ z, dpv, p2, p1, rho }) {
    const DPV = dpv * 1e5, P2 = p2 * 1e5, P1 = p1 * 1e5;
    if ([z, DPV, P2, P1].some(isNaN) || !(rho > 0)) return null;
    const hp = (P2 - P1) / (rho * g);
    const hv = DPV / (rho * g);
    return { hz: z, hp, hv, HA: z + hp + hv };
  }

  // Dampfdruck von Wasser nach IAPWS-IF97, Region 4 (Sättigungslinie, 0 bis 373,946 °C).
  // t [°C] → [Pa], außerhalb des Bereichs NaN
  const N4 = [0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.12020824702470e5,
    -0.32325550322333e7, 0.14915108613530e2, -0.48232657361591e4, 0.40511340542057e6,
    -0.23855557567849, 0.65017534844798e3];
  function dampfdruckWasser(t) {
    const T = t + 273.15;
    if (!(T >= 273.15 && T <= 647.096)) return NaN;
    const th = T + N4[8] / (T - N4[9]);
    const A = th * th + N4[0] * th + N4[1];
    const B = N4[2] * th * th + N4[3] * th + N4[4];
    const C = N4[5] * th * th + N4[6] * th + N4[7];
    return Math.pow(2 * C / (-B + Math.sqrt(B * B - 4 * A * C)), 4) * 1e6;
  }

  // NPSH der Anlage (Wasser). pe Druck am Saugspiegel [bar abs], t [°C], z Zulaufhöhe [m], hv Saugverluste [m],
  // rho [kg/m³] passend zur Temperatur, erf NPSH der Pumpe [m]
  // → pd [Pa], vorhanden [m], reserve [m] (nur mit erf, 0,5 m Zuschlag); null außerhalb 0 bis 373,946 °C
  function npsh({ pe, t, z, hv, rho, erf }) {
    const PE = pe * 1e5;
    if ([PE, t, z, hv].some(isNaN) || !(rho > 0)) return null;
    const pd = dampfdruckWasser(t);
    if (isNaN(pd)) return null;
    const vorhanden = (PE - pd) / (rho * g) + z - hv;
    const r = { pd, vorhanden };
    if (!isNaN(erf)) r.reserve = vorhanden - (erf + 0.5);
    return r;
  }

  const api = { pumpe, foerderhoehe, dampfdruckWasser, npsh };
  if (typeof module === "object" && module.exports) module.exports = api;
  else (root.EngiCalc = root.EngiCalc || {}).pumpen = api;
})(this);
