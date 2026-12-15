// Génère les fichiers .mrd FFPM à partir de gen.json via le domaine MireDo v2.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createPartition, createMeasure, serialize, addReprise } from '/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/src/domain/model.js';
import { rebuildPartitionFromNotation } from '/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/src/domain/notation.js';

const GEN = JSON.parse(readFileSync(process.argv[2] || '/tmp/ffpm_extract/gen.json', 'utf8'));
const OUT_DIR = process.argv[3] || '/home/tsikynyantsa/Projets/ConceptionMireDo/01 - Vision/partitions_mrd/ffpm';
mkdirSync(OUT_DIR, { recursive: true });

const VOICE_DEFS = [
  { id: 'soprano', name: 'Soprano', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'alto', name: 'Alto', referencePortee: { mode: 'numeric', value: 0 } },
  { id: 'tenor', name: 'Ténor', referencePortee: { mode: 'numeric', value: -1 } },
  { id: 'bass', name: 'Basse', referencePortee: { mode: 'numeric', value: -1 } },
];

function slugify(title) {
  return String(title).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    .slice(0, 48).replace(/_+$/g, '');
}

const report = [];
for (const [pid, d] of Object.entries(GEN)) {
  const num = d.meter[0], den = d.meter[1];
  const partition = createPartition();
  partition.id = `ffpm-${pid}`;
  partition.title = d.title;
  partition.metadata = {
    referenceTone: d.key,
    key: d.key,
    keyLabel: `Do dia ${d.key}`,
    poet: 'FFPM',
    composer: 'FFPM',
    poeticMeter: '7.7.7.7.7.7.',
    timeSignature: { numerator: num, denominator: den },
  };
  partition.voices = d.voices.map((v) => ({
    id: v.id, name: v.name,
    referencePortee: VOICE_DEFS.find((x) => x.id === v.id)?.referencePortee
      ?? { mode: 'numeric', value: 0 },
  }));
  partition.sourceByVoice = Object.fromEntries(d.voices.map((v) => [v.id, v.source]));
  const nMeasures = Math.max(...d.voices.map((v) => v.measures.length));
  partition.measures = [];
  for (let i = 0; i < nMeasures; i += 1) {
    partition.measures.push(createMeasure(i + 1, num, den, partition.voices));
  }
  if (d.is_pickup && partition.measures[0]) {
    partition.measures[0].isPickup = true;
    partition.measures[0].pickupPosition = d.pickup_position;
  }
  partition.lyrics = {
    mode: 'under_notes',
    couplets: (d.couplets || []).map((c, i) => ({
      id: i + 1, voice: partition.voices[0].id, entries: c.entries,
    })),
    shared: d.lyric_shared ?? [],
    layouts: [],
  };
  partition.annotations = [];
  rebuildPartitionFromNotation(partition);
  for (const m of partition.measures) {
    m.endBar = '|';
  }
  for (const r of d.reprises ?? []) {
    const measure = partition.measures[r.measure_index];
    if (!measure) continue;
    const unitIndex = Math.min(r.unit_index, measure.units.length - 1);
    if (r.type === 'daCapo') {
      addReprise(partition, { type: 'daCapo', measureId: measure.id, unitIndex, position: '1/1' });
    }
  }
  const filename = `${pid.padStart(3, '0')}_${slugify(d.title)}.mrd`;
  const json = serialize(partition);
  delete json.document.partition.notation;
  writeFileSync(`${OUT_DIR}/${filename}`, JSON.stringify(json, null, 2));
  const diags = partition.diagnostics ?? [];
  const errors = diags.filter((x) => x.severity === 'error');
  report.push({
    pid, file: filename, title: d.title,
    measures: partition.measures.length,
    voices: partition.voices.length,
    couplets: partition.lyrics.couplets.length,
    entries: partition.lyrics.couplets.reduce((n, c) => n + c.entries.length, 0),
    diagnostics: diags.length, errors: errors.length,
    errorSample: errors.slice(0, 3).map((e) => e.message),
    pickup: partition.measures[0]?.isPickup === true,
  });
}
for (const r of report) {
  console.log(`${r.pid} ${r.file} | mes=${r.measures} voix=${r.voices} couplets=${r.couplets} entrees=${r.entries} diag=${r.diagnostics} err=${r.errors}${r.pickup ? ' [pickup]' : ''}`);
  for (const e of r.errorSample) console.log('    !', e.slice(0, 140));
}
