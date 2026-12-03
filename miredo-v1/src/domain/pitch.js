const PITCH_OFFSETS = Object.freeze({
  // Degrés et formes ascendantes documentées.
  d: 0, di: 1, r: 2, ri: 3, m: 4, mi: 5, f: 5, fi: 6,
  s: 7, si: 8, l: 9, li: 10, te: 10, t: 11, ti: 12,

  // Formes descendantes et graphies enharmoniques explicitement documentées.
  de: -1, ra: 1, me: 3, ma: 3, fa: 4,
  se: 6, sa: 6, so: 6, le: 8, ta: 10, to: 10
});

// Alias historique de saisie conservé pour ouvrir les brouillons v1 existants.
export const PITCH_LABELS = Object.keys(PITCH_OFFSETS).sort((a, b) => b.length - a.length);

export const PITCHES = [
  { label: 'd', degree: 'd', chromatic: 0 },
  { label: 'di', degree: 'd', chromatic: 1 },
  { label: 'r', degree: 'r', chromatic: 2 },
  { label: 'ri', degree: 'r', chromatic: 3 },
  { label: 'm', degree: 'm', chromatic: 4 },
  { label: 'f', degree: 'f', chromatic: 5 },
  { label: 'fi', degree: 'f', chromatic: 6 },
  { label: 's', degree: 's', chromatic: 7 },
  { label: 'si', degree: 's', chromatic: 8 },
  { label: 'l', degree: 'l', chromatic: 9 },
  { label: 'te', degree: 't', chromatic: 10 },
  { label: 't', degree: 't', chromatic: 11 }
];

export const REFERENCES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function eventCode(label, octave = 0) {
  const base = PITCH_OFFSETS[label];
  if (!Number.isInteger(base)) {
    throw new Error(`Syllabe Sol-fa non prise en charge : ${label}`);
  }

  const chromatic = base + Number(octave) * 12;
  if (!Number.isSafeInteger(chromatic)) {
    throw new RangeError('Déplacement d’octave hors de la plage numérique prise en charge.');
  }

  // -1 et -2 sont réservés respectivement au silence et à la prolongation.
  return chromatic < 0 ? chromatic - 2 : chromatic;
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';

function mapDigits(value, alphabet) {
  return String(Math.abs(value)).split('').map((digit) => alphabet[Number(digit)]).join('');
}

export function formatPitch(label, octave = 0) {
  const value = Number(octave) || 0;
  if (value > 0) return `${label}${mapDigits(value, SUPERSCRIPT)}`;
  if (value < 0) return `${label}${mapDigits(value, SUBSCRIPT)}`;
  return label;
}
