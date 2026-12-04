// Correspondances Sol-fa de MireDo v2.
//
// Règles du dépôt appliquées (02 - Notation Tonic Sol-fa) :
// - sept degrés fondamentaux : d r m f s l t (01 - Hauteur et degrés) ;
// - altération ascendante : la voyelle `i` élève d'un demi-ton (di, ri, mi,
//   fi, si, li, ti) ;
// - altération descendante : la voyelle de baisse a/e/o abaisse d'un
//   demi-ton (de, ra, ma, fe, se, la, to) et toutes les variantes valides
//   de la convention sont acceptées, y compris les formes rares
//   (02 - Altérations chromatiques) ;
// - axe chromatique entier ℤ : valeur 0 = d de référence ; 1 di, 2 r, 3 ri,
//   4 m, 5 f, 6 fi, 7 s, 8 si, 9 l, 10 te, 11 t (05 - Représentation
//   numérique des hauteurs) ;
// - octaves : suffixe numérique `d1` (octave au-dessus), `d_1` (octave
//   en dessous), `m2` (deux octaves au-dessus) (03 - Octaves) ; la
//   notation traditionnelle à apostrophes est aussi acceptée : `d'`
//   (une octave au-dessus, valeur 12 de la table chromatique documentée,
//   05 - Représentation numérique des hauteurs), `d''` deux octaves ;
// - les codes -1 (silence) et -2 (prolongation) sont réservés sur l'axe ;
//   les hauteurs négatives sont décalées pour éviter la collision.
// - deux graphies peuvent désigner la même hauteur (mi = f, se = fi) ;
//   MireDo conserve la graphie écrite sans la remplacer.

export const BASE_OFFSETS = Object.freeze({ d: 0, r: 2, m: 4, f: 5, s: 7, l: 9, t: 11 });

// Forme générale : degré + voyelle chromatique facultative + suffixe d'octave.
// Suffixes : numérique (d1, d_1, m2) ou traditionnel à apostrophes (d', d'').
export const PITCH_PATTERN = /^(d|r|m|f|s|l|t)(i|a|e|o)?((?:'+|_?\d+)?)$/;

// Toutes les graphies acceptées : base, ascendante (i) et descendantes (a/e/o).
export const PITCH_LABELS = Object.freeze(Object.keys(BASE_OFFSETS).flatMap((degree) => [
  degree,
  `${degree}i`,
  `${degree}a`, `${degree}e`, `${degree}o`,
]).sort((a, b) => b.length - a.length));

// Table chromatique canonique documentée (graphie de référence par valeur).
export const PITCHES = Object.freeze([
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
  { label: 't', degree: 't', chromatic: 11 },
]);

// Références tonales déclarables (04 - Référence tonale et mode).
export const REFERENCES = Object.freeze(['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']);

// Les références peuvent être écrites avec un dièse (04 - Référence tonale) ;
// la préférence documentée est le bémol : les dièses sont normalisés.
const SHARP_TO_FLAT = new Map([['C#', 'Db'], ['D#', 'Eb'], ['F#', 'Gb'], ['G#', 'Ab'], ['A#', 'Bb']]);

// Normalise une référence tonale déclarée et la valide contre REFERENCES.
// Renvoie null si la référence n'est pas reconnue.
export function normalizeReferenceTone(tone) {
  const raw = String(tone ?? '').trim();
  const normalized = SHARP_TO_FLAT.get(raw) ?? raw;
  return REFERENCES.includes(normalized) ? normalized : null;
}

// Degré + voyelle + octave → hauteur numérique sur l'axe chromatique ℤ.
export function parsePitch(source) {
  const match = PITCH_PATTERN.exec(String(source ?? '').trim());
  if (!match) return null;
  const [, degree, vowel = '', suffix = ''] = match;
  // d1 → +1, d_1 → -1, d' → +1 (une apostrophe par octave), d'' → +2.
  const octave = suffix
    ? (suffix.startsWith('_') ? -Number(suffix.slice(1))
      : suffix.startsWith("'") ? suffix.length
      : Number(suffix))
    : 0;
  if (!Number.isInteger(octave)) return null;
  const shift = vowel === 'i' ? 1 : vowel ? -1 : 0;
  return {
    degree,
    vowel: vowel || null,
    label: `${degree}${vowel}`,
    octave,
    chromatic: BASE_OFFSETS[degree] + shift + octave * 12,
  };
}

export function eventCode(label, octave = 0) {
  const parsed = parsePitch(label);
  if (!parsed) throw new Error(`Syllabe Sol-fa non prise en charge : ${label}`);
  // La graphie passée ici est sans suffixe d'octave : l'octave est un paramètre.
  const chromatic = BASE_OFFSETS[parsed.degree]
    + (parsed.vowel === 'i' ? 1 : parsed.vowel ? -1 : 0)
    + (Number(octave) || 0) * 12;
  if (!Number.isSafeInteger(chromatic)) throw new RangeError('Déplacement d’octave hors de la plage numérique prise en charge.');
  // -1 et -2 sont réservés respectivement au silence et à la prolongation.
  return chromatic < 0 ? chromatic - 2 : chromatic;
}

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';

function mapDigits(value, alphabet) {
  return String(Math.abs(value)).split('').map((digit) => alphabet[Number(digit)]).join('');
}

// Rendu typographique documenté : `d1` → d¹, `d_1` → d₁, `m2` → m².
export function formatPitch(label, octave = 0) {
  const value = Number(octave) || 0;
  if (value > 0) return `${label}${mapDigits(value, SUPERSCRIPT)}`;
  if (value < 0) return `${label}${mapDigits(value, SUBSCRIPT)}`;
  return label;
}
