#!/usr/bin/env python3
"""
Convert 2026_Goalty_Stats.xlsx (and optional Goalty Studio .json backups)
into the unified league_data.json used by the Sunday Goalty World Championships website.

Usage:
  python3 scripts/convert_excel.py \
    --excel /home/antigravity/2026_Goalty_Stats.xlsx \
    --out /home/antigravity/league_site/data/league_data.json \
    [--merge path/to/goaltimate-season-backup.json ...]
"""
import argparse
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime

NS = {
    's': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
}

MONTH_MAP = {
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'july': 7, 'aug': 8, 'sep': 9, 'sept': 9, 'oct': 10, 'nov': 11, 'dec': 12
}


def col_to_idx(ref):
    m = re.match(r'([A-Z]+)', ref)
    idx = 0
    for ch in m.group(1):
        idx = idx * 26 + (ord(ch) - ord('A') + 1)
    return idx - 1


def to_int(v):
    if v is None or str(v).strip() == '':
        return 0
    try:
        return int(round(float(v)))
    except Exception:
        return 0


def parse_sheet_date(sheet_name, year=2026):
    m = re.match(r'^([A-Za-z]+)\s+(\d{1,2})', sheet_name.strip())
    if not m:
        return f"{year}-01-01"
    mon = MONTH_MAP.get(m.group(1).lower(), 1)
    day = int(m.group(2))
    return f"{year}-{mon:02d}-{day:02d}"


def clean_player_name(name):
    return re.sub(r'\s+', ' ', str(name or '').strip())


def parse_2026_excel(xlsx_path, year=2026):
    series_list = []
    with zipfile.ZipFile(xlsx_path) as z:
        sst = []
        if 'xl/sharedStrings.xml' in z.namelist():
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            for si in root.findall('.//s:si', NS):
                sst.append(''.join(t.text or '' for t in si.findall('.//s:t', NS)))

        wb = ET.fromstring(z.read('xl/workbook.xml'))
        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        rid_to_target = {rel.attrib['Id']: rel.attrib['Target'] for rel in rels}

        def read_grid(target):
            root = ET.fromstring(z.read(target))
            grid = []
            for row in root.findall('.//s:sheetData/s:row', NS):
                rd = {}
                mc = 0
                for c in row.findall('s:c', NS):
                    ci = col_to_idx(c.attrib['r'])
                    mc = max(mc, ci)
                    t = c.attrib.get('t')
                    v = c.find('s:v', NS)
                    rd[ci] = '' if v is None else (sst[int(v.text)] if t == 's' else v.text)
                grid.append([rd.get(i, '') for i in range(mc + 1)])
            return grid

        # Collect sheets in workbook order (newest first in file, we'll sort cleanly by date + index)
        raw_sheets = []
        for idx, sh in enumerate(wb.findall('.//s:sheet', NS)):
            name = sh.attrib['name']
            low = name.lower()
            if 'season stats' in low or 'template' in low or low == 'sheet2':
                continue
            rid = sh.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
            target = 'xl/' + rid_to_target[rid].lstrip('/')
            raw_sheets.append((idx, name, target))

        tourney_counter = 0
        for sheet_order, sheet_name, target in reversed(raw_sheets):
            grid = read_grid(target)
            hdr_idx = None
            for i, r in enumerate(grid):
                if len(r) > 5 and str(r[1]).strip() == 'G' and str(r[2]).strip() == 'A':
                    hdr_idx = i
                    break
            if hdr_idx is None:
                continue

            notes = []
            for i in range(hdr_idx):
                for cell in grid[i]:
                    s = str(cell).strip()
                    if not s or s.lower() in ('light', 'dark') or s.startswith('Goal turns') or re.match(r'^[\d\.]+$', s):
                        continue
                    if s not in notes:
                        notes.append(s)

            light_players = []
            dark_players = []
            mode = 'Light'
            seen_first_total = False

            for r in grid[hdr_idx + 1:]:
                c0 = clean_player_name(r[0] if len(r) > 0 else '')
                c0_low = c0.lower()
                if c0_low.startswith(('posses', 'games won', 'did not clear')):
                    break
                if c0_low == 'dark':
                    mode = 'Dark'
                    continue
                if c0 == '':
                    g_val = to_int(r[1]) if len(r) > 1 else 0
                    a_val = to_int(r[2]) if len(r) > 2 else 0
                    if (g_val > 0 or a_val > 0) and not seen_first_total:
                        seen_first_total = True
                        mode = 'Dark'
                    continue

                goals = to_int(r[1]) if len(r) > 1 else 0
                assist = to_int(r[2]) if len(r) > 2 else 0
                block = to_int(r[5]) if len(r) > 5 else 0
                block_gs = to_int(r[6]) if len(r) > 6 else 0
                drop = to_int(r[7]) if len(r) > 7 else 0
                throwaway = to_int(r[8]) if len(r) > 8 else 0
                ta_gs = to_int(r[9]) if len(r) > 9 else 0
                stall = to_int(r[10]) if len(r) > 10 else 0
                gp = to_int(r[11]) if len(r) > 11 else 0
                gw = to_int(r[12]) if len(r) > 12 else 0

                rec = {
                    'name': c0,
                    'team': mode,
                    'pts': goals,  # 2026 Excel tracked total Goals (no 1-pt / 2-pt split)
                    'goal1': goals,
                    'goal2': 0,
                    'goals': goals,
                    'assist': assist,
                    'block': block,
                    'blockGS': block_gs,
                    'drop': drop,
                    'throwaway': throwaway,
                    'taGS': ta_gs,
                    'stall': stall,
                    'gamesPlayed': gp,
                    'gameWins': gw
                }
                if mode == 'Light':
                    light_players.append(rec)
                else:
                    dark_players.append(rec)

            if not light_players and not dark_players:
                continue

            light_wins = max((p['gameWins'] for p in light_players), default=0)
            dark_wins = max((p['gameWins'] for p in dark_players), default=0)
            iso_date = parse_sheet_date(sheet_name, year=year)

            # Friendly label for the Jan 18th tournament tabs
            display_label = f"{sheet_name}, {year}"
            tag = None
            note_text = ' · '.join(notes)
            if 'bonus game' in note_text.lower():
                display_label = f"Jan 18, {year} · Bonus Game"
                iso_date = f"{year}-01-18"
                tag = 'Bonus'
            elif '4 team tournament' in note_text.lower():
                tourney_counter += 1
                display_label = f"Jan 18, {year} · Tourney #{tourney_counter}"
                iso_date = f"{year}-01-18"
                tag = 'Tournament'

            series_list.append({
                'id': f"{year}-{re.sub(r'[^a-z0-9]+', '-', sheet_name.lower()).strip('-')}",
                'season': str(year),
                'date': iso_date,
                'label': display_label,
                'shortLabel': sheet_name,
                'tag': tag,
                'source': 'excel',
                'has2Pt': False,
                'hasLocations': False,
                'notes': note_text,
                'videoUrl': '',
                'teams': {
                    'A': {'name': 'Dark', 'wins': dark_wins, 'players': [p['name'] for p in dark_players]},
                    'B': {'name': 'Light', 'wins': light_wins, 'players': [p['name'] for p in light_players]}
                },
                'playerStats': dark_players + light_players,
                'events': []
            })

    # Sort newest first (by date descending, preserving tournament order cleanly)
    series_list.reverse()
    return series_list


def convert_studio_backup(backup_path, default_season='2027'):
    """Convert a Goalty Studio .json export into unified series entries."""
    with open(backup_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    out = []
    for s in data.get('savedSeries', []):
        saved_at = s.get('savedAt') or f"{default_season}-01-01T00:00:00Z"
        year = saved_at[:4] if re.match(r'^\d{4}', saved_at) else default_season
        events = s.get('events') or []
        has_loc = any(isinstance(ev.get('loc'), dict) for ev in events)
        has_2pt = any(ev.get('stat') == 'goal2' for ev in events)
        out.append({
            'id': f"{year}-{s.get('id', 'series')}",
            'season': year,
            'date': saved_at[:10],
            'label': f"{s.get('label', 'Series')}, {year}",
            'shortLabel': s.get('label', 'Series'),
            'tag': 'Goalty Studio',
            'source': 'studio',
            'has2Pt': has_2pt,
            'hasLocations': has_loc,
            'notes': s.get('notes', ''),
            'videoUrl': s.get('videoUrl', ''),
            'teams': s.get('teams', {}),
            'playerStats': None,  # Computed dynamically from events in app.js
            'events': events
        })
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--excel', required=True, help='Path to 2026_Goalty_Stats.xlsx')
    parser.add_argument('--year', type=int, default=2026)
    parser.add_argument('--merge', nargs='*', default=[], help='Optional Goalty Studio JSON backup files to merge')
    parser.add_argument('--out', required=True, help='Output path for league_data.json')
    args = parser.parse_args()

    all_series = []
    for mp in args.merge:
        all_series.extend(convert_studio_backup(mp))
    all_series.extend(parse_2026_excel(args.excel, year=args.year))

    payload = {
        'leagueName': 'Sunday Goalty World Championships',
        'generatedAt': datetime.utcnow().isoformat() + 'Z',
        'seasons': ['2027', '2026'],
        'series': all_series
    }

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(payload, f, indent=2)

    print(f"Wrote {len(all_series)} series to {args.out}")


if __name__ == '__main__':
    main()
