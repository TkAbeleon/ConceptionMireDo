import { build } from 'esbuild';
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWER_VERSION, MIREDO_COMPATIBLE, SUPPORTED_FILE_VERSIONS } from '../src/viewer/version.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
await mkdir(dist, { recursive: true });
const common = {
  entryPoints: [path.join(root, 'src/viewer/index.js')],
  bundle: true, minify: true, target: ['es2020'], legalComments: 'none',
  banner: { js: '/*! MireDo Viewer ' + VIEWER_VERSION + ' — compatible MireDo ' + MIREDO_COMPATIBLE + ' */' },
};
await build({ ...common, format: 'iife', globalName: 'MireDoViewer', outfile: path.join(dist, 'miredo-viewer.js') });
await build({ ...common, format: 'esm', outfile: path.join(dist, 'miredo-viewer.esm.js') });
await copyFile(path.join(root, 'src/viewer/viewer.css'), path.join(dist, 'miredo-viewer.css'));
await writeFile(path.join(dist, 'version.json'), JSON.stringify({
  viewer: VIEWER_VERSION, compatibleWith: MIREDO_COMPATIBLE,
  fileVersions: SUPPORTED_FILE_VERSIONS,
  files: ['miredo-viewer.js', 'miredo-viewer.esm.js', 'miredo-viewer.css'],
}, null, 2) + '\n');
console.log('MireDo Viewer ' + VIEWER_VERSION + ' compilé dans dist/.');
