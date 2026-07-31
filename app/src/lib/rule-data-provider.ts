// ============================================================
// ApiRuleDataProvider — bridges engine RuleDataProvider to REST API
// ============================================================
import type {
  RuleDataProvider,
  RaceData,
  RaceTraitData,
  SubraceData,
  ClassData,
  SubclassData,
  ClassFeatureData,
  SpellData,
  EquipmentData,
  BackgroundData,
  FeatData,
  SkillData,
} from '@/engine/types';
import { api } from './api';

const BASE = '/api';

/** Thin fetch wrapper for endpoints not exposed by the api client. */
async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

export class ApiRuleDataProvider implements RuleDataProvider {
  // ---- Caches ----

  private raceCache = new Map<string, RaceData>();
  private subraceMap: Map<string, SubraceData> | null = null;
  private classCache = new Map<string, ClassData>();
  private subclassMap: Map<string, SubclassData> | null = null;

  // Feature caches keyed by "classId:maxLevel" or "sub:subclassId:maxLevel"
  private featuresCache = new Map<string, ClassFeatureData[]>();

  private spellCache = new Map<string, SpellData>();
  private spellsLoaded = false;

  private equipmentCache = new Map<string, EquipmentData>();
  private equipmentLoaded = false;

  private backgroundCache = new Map<string, BackgroundData>();
  private backgroundsLoaded = false;

  private featCache = new Map<string, FeatData>();
  private featsLoaded = false;

  private skillCache: SkillData[] | null = null;

  // ================================================================
  // Race & Subrace
  // ================================================================

  async getRace(id: string): Promise<RaceData> {
    if (this.raceCache.has(id)) return this.raceCache.get(id)!;
    const race = (await api.getRace(id)) as unknown as RaceData;
    this.raceCache.set(id, race);
    return race;
  }

  async getRaceTrait(id: string): Promise<RaceTraitData> {
    return api.getRaceTrait(id);
  }

  async getSubrace(id: string): Promise<SubraceData> {
    if (!this.subraceMap) await this.loadSubraces();
    const subrace = this.subraceMap!.get(id);
    if (!subrace) throw new Error(`Subrace '${id}' not found`);
    return subrace;
  }

  private async loadSubraces(): Promise<void> {
    this.subraceMap = new Map();
    const races = await api.getRaces();
    for (const race of races) {
      const detail = await api.getRace(race.id);
      for (const sub of detail.subraces) {
        this.subraceMap.set(sub.id, {
          ...sub,
          id: sub.id,
          race_id: race.id,
          name_en: sub.name_en,
          name_zh: sub.name_zh,
          ability_bonuses_json: sub.ability_bonuses_json,
          traits_json: sub.traits_json,
        });
      }
    }
  }

  // ================================================================
  // Class & Subclass
  // ================================================================

  async getClass(id: string): Promise<ClassData> {
    if (this.classCache.has(id)) return this.classCache.get(id)!;
    const cls = (await api.getClass(id)) as unknown as ClassData & {
      subclasses?: SubclassData[];
    };
    this.classCache.set(id, cls);

    // Side-effect: seed subclassMap from the loaded class
    if (!this.subclassMap) this.subclassMap = new Map();
    const subs = cls.subclasses || [];
    for (const sub of subs) {
      if (!this.subclassMap.has(sub.id)) {
        this.subclassMap.set(sub.id, {
          ...sub,
          id: sub.id,
          class_id: sub.class_id || id,
          name_en: sub.name_en,
          name_zh: sub.name_zh,
          unlock_level: sub.unlock_level,
        });
      }
    }
    return cls;
  }

  async getSubclass(id: string): Promise<SubclassData> {
    if (this.subclassMap?.has(id)) return this.subclassMap.get(id)!;
    // Lazy-load: fetch all classes to find this subclass
    await this.loadAllSubclasses();
    const sub = this.subclassMap?.get(id);
    if (!sub) throw new Error(`Subclass '${id}' not found`);
    return sub;
  }

  private async loadAllSubclasses(): Promise<void> {
    if (!this.subclassMap) this.subclassMap = new Map();
    const classes = await api.getClasses();
    for (const clsSummary of classes) {
      // Skip if we already have all subclasses for this class
      const fullCls = (await api.getClass(clsSummary.id)) as unknown as {
        subclasses?: SubclassData[];
      };
      const subs = fullCls.subclasses || [];
      for (const sub of subs) {
        if (!this.subclassMap.has(sub.id)) {
          this.subclassMap.set(sub.id, {
            ...sub,
            id: sub.id,
            class_id: sub.class_id || clsSummary.id,
            name_en: sub.name_en,
            name_zh: sub.name_zh,
            unlock_level: sub.unlock_level,
          });
        }
      }
    }
  }

  // ================================================================
  // Features
  // ================================================================

  async getClassFeatures(classId: string, maxLevel: number): Promise<ClassFeatureData[]> {
    const key = `${classId}:${maxLevel}`;
    if (this.featuresCache.has(key)) return this.featuresCache.get(key)!;
    const features = await api.getFeatures(classId, maxLevel);
    this.featuresCache.set(key, features);
    return features;
  }

  async getSubclassFeatures(subclassId: string, maxLevel: number): Promise<ClassFeatureData[]> {
    const key = `sub:${subclassId}:${maxLevel}`;
    if (this.featuresCache.has(key)) return this.featuresCache.get(key)!;

    try {
      const sub = await this.getSubclass(subclassId);
      const parentClassId = sub.class_id;
      const subWithFeatures = await fetchJson<{ features?: ClassFeatureData[] }>(
        `/classes/${parentClassId}/subclasses/${subclassId}`,
      );
      const allFeatures: ClassFeatureData[] = subWithFeatures.features || [];
      const filtered = allFeatures.filter((f) => f.level <= maxLevel);
      this.featuresCache.set(key, filtered);
      return filtered;
    } catch {
      // If we can't fetch subclass features, return empty gracefully
      this.featuresCache.set(key, []);
      return [];
    }
  }

  // ================================================================
  // Spells, Equipment, Backgrounds, Feats, Skills
  // ================================================================

  async getSpell(id: string): Promise<SpellData> {
    if (this.spellCache.has(id)) return this.spellCache.get(id)!;
    // Try individual endpoint first (returns full details incl. desc_en/desc_zh)
    try {
      const spell = await fetchJson<SpellData>(`/spells/${id}`);
      this.spellCache.set(id, spell);
      return spell;
    } catch {
      // Fall through to bulk load
    }
    if (!this.spellsLoaded) await this.loadSpells();
    const spell = this.spellCache.get(id);
    if (!spell) throw new Error(`Spell '${id}' not found`);
    return spell;
  }

  private async loadSpells(): Promise<void> {
    const spells = await api.getSpells();
    for (const s of spells) {
      this.spellCache.set(s.id, {
        ...s,
        material: null,
        desc_en: null,
        desc_zh: null,
      });
    }
    this.spellsLoaded = true;
  }

  async getEquipment(id: string): Promise<EquipmentData> {
    if (this.equipmentCache.has(id)) return this.equipmentCache.get(id)!;
    try {
      const equip = await fetchJson<EquipmentData>(`/equipment/${id}`);
      this.equipmentCache.set(id, equip);
      return equip;
    } catch {
      // fall through
    }
    if (!this.equipmentLoaded) await this.loadEquipment();
    const equip = this.equipmentCache.get(id);
    if (!equip) throw new Error(`Equipment '${id}' not found`);
    return equip;
  }

  private async loadEquipment(): Promise<void> {
    const items = await api.getEquipment();
    for (const item of items) this.equipmentCache.set(item.id, item);
    this.equipmentLoaded = true;
  }

  async getBackground(id: string): Promise<BackgroundData> {
    if (this.backgroundCache.has(id)) return this.backgroundCache.get(id)!;
    try {
      const bg = await fetchJson<BackgroundData>(`/backgrounds/${id}`);
      this.backgroundCache.set(id, bg);
      return bg;
    } catch {
      // fall through
    }
    if (!this.backgroundsLoaded) await this.loadBackgrounds();
    const bg = this.backgroundCache.get(id);
    if (!bg) throw new Error(`Background '${id}' not found`);
    return bg;
  }

  private async loadBackgrounds(): Promise<void> {
    const bgs = await api.getBackgrounds();
    for (const bg of bgs) this.backgroundCache.set(bg.id, bg);
    this.backgroundsLoaded = true;
  }

  async getFeat(id: string): Promise<FeatData> {
    if (this.featCache.has(id)) return this.featCache.get(id)!;
    try {
      const feat = await fetchJson<FeatData>(`/feats/${id}`);
      this.featCache.set(id, feat);
      return feat;
    } catch {
      // fall through
    }
    if (!this.featsLoaded) await this.loadFeats();
    const feat = this.featCache.get(id);
    if (!feat) throw new Error(`Feat '${id}' not found`);
    return feat;
  }

  private async loadFeats(): Promise<void> {
    const feats = await api.getFeats();
    for (const f of feats) {
      this.featCache.set(f.id, {
        ...f,
        description_zh: null,
      });
    }
    this.featsLoaded = true;
  }

  async getSkills(): Promise<SkillData[]> {
    if (this.skillCache) return this.skillCache;
    const skills = (await api.getSkills()) as SkillData[];
    this.skillCache = skills;
    return skills;
  }

  async resolveRuleChoiceOptions(id: string) {
    const result = await api.resolveRuleChoice(id);
    return result.options;
  }
}
