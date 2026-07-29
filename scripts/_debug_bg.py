import json
data = json.load(open('data/external/5e-database-2024/5e-SRD-Backgrounds.json', encoding='utf-8'))
print(f"Total backgrounds: {len(data)}")
for bg in data:
    feat = bg.get('feat', {})
    prof_count = len(bg.get('proficiencies', []))
    print(f"  {bg['index']}: {bg['name']} - feat={feat.get('name','')}, profs={prof_count}")
