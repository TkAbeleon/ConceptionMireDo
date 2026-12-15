#!/usr/bin/env python3
"""Extraction des partitions FFPM vers des fichiers .mrd MireDo v2."""
import json, re, sys, os, subprocess
from pathlib import Path

PDF_DIR = Path('/mnt/MON/DUR/SOLFA/ffpm')
OUT_DIR = Path('/home/tsikynyantsa/Projets/ConceptionMireDo/01 - Vision/partitions_mrd/ffpm')
TMP_DIR = Path('/tmp/ffpm_extract')
TMP_DIR.mkdir(exist_ok=True)
OUT_DIR.mkdir(exist_ok=True)

NOTE_SET = set("drmfsltiaeo'_,.:-!|()[]0123456789/")
# Inclure les séparateurs et tirets dans le score de notation
NOTE_CHARS = set("drmfsltiaeo'_,.:-!–|()[]0123456789/")
SEPS = {':', '!', '|', '||'}

def notation_score(ws):
    if not ws: return 0.0
    return sum(1 for w in ws if w['t'].strip() and all(c in NOTE_CHARS for c in w['t'].strip())) / len(ws)

def is_music_line(ln):
    ws = ln['words']
    return len(ws) >= 3 and notation_score(ws) > 0.9

def is_header_line(txt):
    return bool(re.search(r'Do dia|dia [A-G]\b|fiangonana|pastora|Pastora|HIRA|VAVAKA|TORITENY|FANDRAISANA|TSODRANO|FIDERANA|FILAZAN| Amen|A-men', txt))

def row_units(ws):
    """Tokenise une ligne de portée -> liste d'unités et de barres.
    Éclate les séparateurs collés aux notes (ex. 'm:', ':-', ':m|')."""
    events = []
    buf = ''
    def flush_buf():
        nonlocal buf
        if buf.strip():
            events.append(('unit', buf.strip()))
        buf = ''
    for w in ws:
        for ch in w['t']:
            if ch in ':!|':
                flush_buf()
                if ch == '|' and events and events[-1] == ('bar', '|'):
                    events[-1] = ('bar', '||')
                else:
                    events.append(('bar' if ch == '|' else 'sep', ch))
            else:
                buf += ch
        flush_buf()  # frontière de mot = fin de token
    flush_buf()
    units = []
    bar_after = []
    consec_sep = 0
    started = False
    seq = []
    for kind, val in events:
        if kind == 'unit':
            seq.append(('u', val))
            consec_sep = 0
            started = True
        elif kind == 'sep':
            if started and consec_sep >= 1:
                seq.append(('empty',))
            consec_sep += 1
            started = True
        else:
            seq.append((val,))
            consec_sep = 0
            started = True
    for item in seq:
        if item[0] == 'u':
            units.append(norm_unit(item[1]))
            bar_after.append(None)
        elif item[0] == 'empty':
            units.append('')
            bar_after.append(None)
        elif item[0] in ('|', '||'):
            if bar_after:
                bar_after[-1] = item[0]
    return units, bar_after

def norm_unit(t):
    """Normalise une unité source vers la graphie MireDo."""
    t = t.replace('&apos;', "'")
    t = t.replace('&amp;', '&')
    t = t.replace('’', "'")
    t = re.sub(r'\bta\b', 'te', t)
    t = t.replace(',', '_1')
    t = t.replace(';', '.,')
    t = t.replace('–', '-')
    t = re.sub(r'\(([^()]*)\)', r'\1', t)  # (l_1) -> l_1
    return t

def extract_pdf(pdf_path):
    """Extrait le texte d'un PDF avec positions."""
    txt = subprocess.run(['pdftotext', '-bbox-layout', str(pdf_path), '-'],
                        capture_output=True, text=True).stdout
    # Parser le HTML
    pages = {}
    current_page = None
    current_lines = []
    current_line = None
    
    for line in txt.split('\n'):
        if '<page ' in line:
            if current_page is not None:
                if current_line:
                    current_lines.append(current_line)
                    current_line = None
                pages[current_page] = current_lines
            current_page = len(pages)
            current_lines = []
        elif '<line ' in line:
            if current_line:
                current_lines.append(current_line)
            # Extraire y position
            y_match = re.search(r'yMin="([\d.]+)"', line)
            y = float(y_match.group(1)) if y_match else 0
            current_line = {'y': y, 'words': []}
        elif '</line>' in line and current_line:
            current_lines.append(current_line)
            current_line = None
        elif '<word ' in line and current_line:
            # Extraire le texte du mot
            word_match = re.search(r'<word[^>]*>([^<]+)</word>', line)
            if word_match:
                current_line['words'].append({'t': word_match.group(1)})
    
    if current_page is not None:
        if current_line:
            current_lines.append(current_line)
        pages[current_page] = current_lines
    return pages

def parse_header(lines):
    """Extrait Do dia et métrique depuis les premières lignes."""
    key = None
    meter = (4, 4)
    
    for ln in lines[:10]:
        text = ' '.join(w['t'] for w in ln['words'])
        # Do dia X
        m = re.search(r'Do dia\s+([A-G])', text)
        if m:
            key = m.group(1)
        # X/Y
        m = re.search(r'(\d+)/(\d+)', text)
        if m:
            meter = (int(m.group(1)), int(m.group(2)))
    
    return key or 'C', meter

def collect_systems(pages):
    """Collecte les systèmes musicaux (groupes de lignes)."""
    rows = []
    for p, lines in pages.items():
        for ln in lines:
            if is_music_line(ln):
                rows.append({'page': p, 'y': ln['y'], 'words': ln['words']})
    rows.sort(key=lambda r: (r['page'], r['y']))
    
    systems = []
    cur = []
    prev = None
    for r in rows:
        if prev is None or (r['page'] == prev['page'] and r['y'] - prev['y'] < 28):
            cur.append(r)
        else:
            systems.append(cur)
            cur = [r]
        prev = r
    if cur:
        systems.append(cur)
    return systems

def collect_lyrics(pages, systems):
    """Collecte les lignes de paroles."""
    out = []
    for p, lines in pages.items():
        for ln in lines:
            if not is_music_line(ln):
                txt = ' '.join(w['t'] for w in ln['words']).strip()
                if txt and not is_header_line(txt):
                    out.append({'page': p, 'y': ln['y'], 'text': txt})
    out.sort(key=lambda l: (l['page'], l['y']))
    return out

def segment_voice(units, bar_after, num):
    """Segmente en mesures par signature (méthode milieu de mesure)."""
    n = len(units)
    bars = [i + 1 for i, b in enumerate(bar_after) if b == '|']
    if not bars or num % 2:
        return [(i, min(i + num, n), 0) for i in range(0, n, num)], 'count'
    
    half = num // 2
    best_r, best_hits = 0, -1
    for r in range(num):
        hits = sum(1 for p in bars if (p - r) % num == half)
        if hits > best_hits or (hits == best_hits and r == 0):
            best_r, best_hits = r, hits
    
    r = best_r
    starts = list(range(r, n, num))
    specs = []
    if r > 0:
        specs.append((0, r, num - r))
    for i, s in enumerate(starts):
        e = starts[i + 1] if i + 1 < len(starts) else n
        specs.append((s, e, 0))
    return specs, f'midbar(phase={r},hits={best_hits}/{len(bars)})'

def specs_to_measures(units, specs, num):
    """Convertit specs en mesures."""
    measures = []
    for s, e, lead in specs:
        measures.append([''] * lead + units[s:e])
    if measures and len(measures[-1]) < num:
        measures[-1] += [''] * (num - len(measures[-1]))
    return measures

def build_source(measures_units, num, den):
    """Construit la source Tonic Sol-fa."""
    segs = []
    for units in measures_units:
        body = ''
        for i, u in enumerate(units):
            if i > 0:
                if not units[i-1]:
                    body += ':'
                else:
                    body += ':' if i == 2 else ':'
            body += u
        segs.append(':' + body)
    return '|'.join(segs) + '|'

def has_note(unit):
    return bool(re.search(r'[drmfslt]', unit))

def assign_lyrics(lyric_lines, sys_last, flat_units, measure_of):
    """Assigne les paroles sur les unités de la voix 0, groupées par système.
    sys_last : liste {page, y, span} — span = (début, fin) unités plates.
    Retourne (couplets, shared, reprises, leftovers)."""
    # regrouper les lignes de paroles par système : une ligne appartient au
    # dernier système musical qui la précède (même page ou page précédente)
    groups = {}
    shared = []
    leftovers = []
    sys_sorted = sorted(range(len(sys_last)),
                        key=lambda i: (sys_last[i]['page'], sys_last[i]['y']))
    for ln in lyric_lines:
        best = None
        for i in sys_sorted:
            sl = sys_last[i]
            if sl['page'] < 0:
                continue
            if (sl['page'], sl['y']) <= (ln['page'], ln['y']):
                best = i
        if best is not None:
            t = ln['text'].replace('&apos;', "'").replace('&amp;', '&')
            # ignorer les titres de couplet numérotés (« 2. … ») et les
            # lignes trop courtes pour être des paroles
            if re.match(r'^\d+\.', t.strip()):
                continue
            groups.setdefault(best, []).append(t)

    all_entries = []
    all_texts = []
    for si in sorted(groups):
        text = ' '.join(groups[si]).strip()
        if not text:
            continue
        all_texts.append(text)
        span = sys_last[si]['span']
        tokens = [t for t in re.split(r'\s+', text) if t.strip()
                  and not re.fullmatch(r'[.,;:!?…«»"\'()]+', t)]
        a, b = span if span else (0, len(flat_units))
        ui, ti = a, 0
        centry = []
        first_token = True
        while ti < len(tokens) and ui < b:
            tok = tokens[ti]
            if re.fullmatch(r'[-–—]+', tok):
                ui += 1; ti += 1
                first_token = False
                continue
            if first_token:
                m_i, u_i = measure_of[ui] if ui < len(measure_of) else (0, 0)
                centry.append({'measure': m_i + 1, 'unit': u_i + 1,
                               'position': '0/1', 'text': tok})
                ui += 1; ti += 1
                first_token = False
                continue
            hold_fb = empty_fb = None
            while ui < b:
                if has_note(flat_units[ui]):
                    break
                if hold_fb is None and '-' in flat_units[ui]:
                    hold_fb = ui
                if empty_fb is None and not flat_units[ui]:
                    empty_fb = ui
                ui += 1
            if ui >= b:
                if hold_fb is not None:
                    ui = hold_fb
                elif empty_fb is not None:
                    ui = empty_fb
                else:
                    break
            if ui >= len(measure_of):
                break
            m_i, u_i = measure_of[ui]
            centry.append({'measure': m_i + 1, 'unit': u_i + 1,
                           'position': '0/1', 'text': tok})
            ui += 1; ti += 1
        all_entries.extend(centry)
        if ti < len(tokens):
            leftovers.append(f'sys{si}: ' + ' '.join(tokens[ti:]))
    couplets = []
    if all_entries:
        couplets.append({'entries': all_entries,
                         'text': ' '.join(all_texts)})
    return couplets, shared, [], leftovers

def process_pdf(pdf_path):
    """Traite un PDF et retourne les données pour gen.mrd.mjs."""
    pdf_name = pdf_path.stem
    pages = extract_pdf(pdf_path)
    if not pages:
        return None
    
    # Extraire header depuis la première page
    first_page_lines = []
    for p, lines in pages.items():
        first_page_lines.extend(lines)
    key, meter = parse_header(first_page_lines)
    
    systems = collect_systems(pages)
    lyrics = collect_lyrics(pages, systems)
    
    # Extraire les unités par voix
    max_rows = min(max(len(s) for s in systems) if systems else 0, 4)
    voices = []
    vnames = ['soprano', 'alto', 'tenor', 'bass']
    vnames_fr = ['Soprano', 'Alto', 'Ténor', 'Basse']
    num, den = meter

    # unités par voix (brutes)
    raw_voices = []
    for vi in range(max_rows):
        units, bar_after = [], []
        for sysrows in systems:
            if vi < len(sysrows):
                u, b = row_units(sysrows[vi]['words'])
                units += u
                bar_after += b
        raw_voices.append({'units': units, 'bar_after': bar_after})

    # segmentation unique depuis la voix 0, appliquée à toutes les voix
    specs0, mode0 = segment_voice(raw_voices[0]['units'],
                                  raw_voices[0]['bar_after'], num) if raw_voices else ([], 'count')

    n0 = len(raw_voices[0]['units']) if raw_voices else 0
    for vi, rv in enumerate(raw_voices):
        # aligner : compléter avec des silences si la voix est plus courte
        units = rv['units'] + [''] * max(0, n0 - len(rv['units']))
        measures = specs_to_measures(units, specs0, num)
        voices.append({
            'id': vnames[vi] if vi < 4 else f'voice{vi+1}',
            'name': vnames_fr[vi] if vi < 4 else f'Voix {vi+1}',
            'units': rv['units'],
            'measures': measures,
            'mode': mode0,
            'source': build_source(measures, num, den),
        })
    
    # ---- paroles : ne garder que le premier couplet ----
    # un titre numéroté « N. … » ouvre un nouveau couplet ; on s'arrête au 2e
    first_couplet = []
    verse_count = 0
    for ln in lyrics:
        t = ln['text'].strip()
        if re.match(r'^\d+\.', t):
            verse_count += 1
            if verse_count >= 2:
                break
            continue
        first_couplet.append(ln)
    if verse_count == 0:
        first_couplet = lyrics  # pas de couplets numérotés : tout prendre

    # ---- paroles : alignement sur les unités de la voix 0 ----
    # unités plates voix 0 + barres (reconstruites depuis systems)
    u0_flat, b0_flat = [], []
    for sysrows in systems:
        if sysrows:
            u, b = row_units(sysrows[0]['words'])
            u0_flat += u; b0_flat += b
    specs0, _ = segment_voice(u0_flat, b0_flat, num)

    # measure_of : index d'unité plate -> (index mesure, index unité)
    measure_of = []
    for mi, (s, e, lead) in enumerate(specs0):
        for fi in range(s, e):
            while len(measure_of) <= fi:
                measure_of.append((0, 0))
            measure_of[fi] = (mi, lead + (fi - s))

    # spans d'unités plates par système (voix 0)
    spans = []
    pos = 0
    sys_last = []
    for si, sysrows in enumerate(systems):
        if sysrows:
            u, _b = row_units(sysrows[0]['words'])
            spans.append((pos, pos + len(u)))
            pos += len(u)
            last = sysrows[-1]
            sys_last.append({'page': last['page'], 'y': last['y'],
                             'span': spans[-1]})
        else:
            spans.append((pos, pos))
            sys_last.append({'page': -1, 'y': -1, 'span': (pos, pos)})

    couplets, shared, reprises, leftovers = assign_lyrics(
        first_couplet, sys_last, u0_flat, measure_of)
    
    return {
        'id': pdf_name,
        'title': pdf_name,
        'key': key,
        'meter': meter,
        'key_sig': f'{meter[0]}/{meter[1]}',
        'is_pickup': False,  # TODO: détecter
        'pickup_position': None,
        'pad_last': 0,
        'aligned': True,  # TODO: vérifier
        'measure_sizes': [len(m) for m in voices[0]['measures']] if voices else [],
        'voices': voices,
        'lyric_lines': lyrics,
        'couplets': couplets,
        'lyric_shared': shared,
        'reprises': reprises,
        'lyric_leftovers': leftovers,
        'systems': [{'page': r['page'], 'y': r['y']} for s in systems for r in s],
        'n_systems': len(systems),
        'rows_per_system': [len(s) for s in systems],
        'note': f'Extrait de {pdf_path.name}',
    }

PARTS_DIR = TMP_DIR / 'parts'
PARTS_DIR.mkdir(exist_ok=True)

def main():
    pdfs = sorted(PDF_DIR.glob('*.pdf'), key=lambda p: int(p.stem) if p.stem.isdigit() else 999)
    done = 0
    for i, pdf in enumerate(pdfs):
        part_file = PARTS_DIR / f'{pdf.stem}.json'
        if part_file.exists():
            done += 1
            continue
        print(f"[{i+1}/{len(pdfs)}] {pdf.name}", flush=True)
        try:
            data = process_pdf(pdf)
            if data:
                with open(part_file, 'w') as f:
                    json.dump(data, f, ensure_ascii=False)
                done += 1
        except Exception as e:
            print(f"  Erreur: {e}", flush=True)

    # fusionner toutes les partitions
    results = {}
    for pf in sorted(PARTS_DIR.glob('*.json'), key=lambda p: int(p.stem) if p.stem.isdigit() else 9999):
        try:
            results[pf.stem] = json.loads(pf.read_text())
        except Exception:
            pass
    out_path = TMP_DIR / 'gen.json'
    with open(out_path, 'w') as f:
        json.dump(results, f, ensure_ascii=False, indent=1)
    print(f"\nTerminé: {done} PDFs traités, {len(results)} partitions")
    print(f"Résultats dans: {out_path}")

if __name__ == '__main__':
    main()
