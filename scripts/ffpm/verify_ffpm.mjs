import { hydrate } from '/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/src/domain/model.js';
import { rebuildPartitionFromNotation } from '/home/tsikynyantsa/Projets/ConceptionMireDo/miredo-v2/src/domain/notation.js';
import fs from 'fs';
import path from 'path';

const dir = '/home/tsikynyantsa/Projets/ConceptionMireDo/01 - Vision/partitions_mrd/ffpm';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.mrd'));
let errs = 0, warns = 0, ok = 0;
for (const f of files) {
  try {
    const p = hydrate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    rebuildPartitionFromNotation(p);
    const d = p.diagnostics || [];
    const e = d.filter(x => x.severity === 'error').length;
    const w = d.length - e;
    errs += e; warns += w;
    if (e === 0) ok++;
    else console.log(f, '->', e, 'errors');
  } catch (ex) { console.log(f, 'EXCEPTION', ex.message); errs++; }
}
console.log(`\n${files.length} fichiers | ${ok} sans erreur | ${errs} erreurs | ${warns} avertissements`);
