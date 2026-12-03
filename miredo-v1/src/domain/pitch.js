export const PITCHES = [
  { label: 'd', degree: 'd', chromatic: 0 }, { label: 'di', degree: 'd', chromatic: 1 },
  { label: 'r', degree: 'r', chromatic: 2 }, { label: 'ri', degree: 'r', chromatic: 3 },
  { label: 'm', degree: 'm', chromatic: 4 }, { label: 'f', degree: 'f', chromatic: 5 },
  { label: 'fi', degree: 'f', chromatic: 6 }, { label: 's', degree: 's', chromatic: 7 },
  { label: 'si', degree: 's', chromatic: 8 }, { label: 'l', degree: 'l', chromatic: 9 },
  { label: 'ta', degree: 't', chromatic: 10 }, { label: 't', degree: 't', chromatic: 11 },
];

export const REFERENCES = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];

export function eventCode(label, octave = 0) {
  const pitch = PITCHES.find((item) => item.label === label);
  if (!pitch) throw new Error(`Syllabe Sol-fa non prise en charge : ${label}`);
  const chromatic = pitch.chromatic + Number(octave) * 12;
  return chromatic < 0 ? chromatic - 2 : chromatic;
}

export function formatPitch(label, octave = 0) {
  const superscript = '⁰¹²³⁴';
  const subscript = '₀₁₂₃₄';
  const suffix = Number(octave) > 0 ? superscript[Number(octave)] : Number(octave) < 0 ? subscript[Math.abs(Number(octave))] : '';
  return `${label}${suffix}`;
}
