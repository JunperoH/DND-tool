import json
spells_data = json.load(open('data/external/dnd-data/package/data/spells.json', encoding='utf-8'))
phb = [s for s in spells_data if "Player's Handbook (2024)" == s.get('book', '')]
print(f"PHB 2024 spells: {len(phb)}")
props = phb[0].get('properties', {})
print(f"Props type: {type(props).__name__}")
print(json.dumps(props, ensure_ascii=False, indent=2)[:2000])
print()
free = [s for s in spells_data if 'Free Basic Rules (2024)' == s.get('book', '')]
print(f"Free 2024 spells: {len(free)}")
props2 = free[0].get('properties', {})
print(f"Props type: {type(props2).__name__}")
first = json.dumps(props2, ensure_ascii=False, indent=2)[:2000]
print(first)
