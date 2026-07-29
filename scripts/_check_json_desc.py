import json, os

SRD = "data/external/5e-database-2024"

files = {
    "Traits": "5e-SRD-Traits.json",
    "Feats": "5e-SRD-Feats.json",
    "Subspecies": "5e-SRD-Subspecies.json",
    "Classes": "5e-SRD-Classes.json",
    "Subclasses": "5e-SRD-Subclasses.json",
    "Backgrounds": "5e-SRD-Backgrounds.json",
    "Equipment": "5e-SRD-Equipment.json",
}

for label, fn in files.items():
    path = os.path.join(SRD, fn)
    if not os.path.exists(path):
        print(f"{label}: FILE NOT FOUND")
        continue
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    print(f"\n=== {label} ({len(data)} items) ===")
    for item in data[:3]:
        name = item.get("name", "?")
        desc_fields = {k: v for k, v in item.items() if "desc" in k.lower()}
        has_desc = bool(desc_fields)
        if has_desc:
            for k, v in desc_fields.items():
                if v:
                    print(f"  {name}.{k}: {str(v)[:120]}")
                else:
                    print(f"  {name}.{k}: (empty)")
        else:
            print(f"  {name}: no desc fields, keys={list(item.keys())[:8]}")
