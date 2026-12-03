export const MAX_CHARACTER_NAME_LENGTH = 200;
const copySuffix = '（副本）';
const graphemes = new Intl.Segmenter(undefined, {granularity: 'grapheme'});

function clipName(name: string, maximum: number) {
  let count = 0;
  for (const {index} of graphemes.segment(name)) {
    if (count++ === maximum) return name.slice(0, index);
  }
  return name;
}

export function validCharacterNameLength(name: string) {
  return clipName(name, MAX_CHARACTER_NAME_LENGTH) === name;
}

export function copiedCharacterName(name: string) {
  return `${clipName(name.trim(), MAX_CHARACTER_NAME_LENGTH - copySuffix.length).trimEnd()}${copySuffix}`;
}

export function restoredCharacterName(name: string) {
  return name.endsWith(copySuffix) && !validCharacterNameLength(name)
    ? copiedCharacterName(name.slice(0, -copySuffix.length)) : name;
}

export function withCharacterName<T extends {name?: unknown; input_json?: unknown}>(payload: T, name: string) {
  const result = {...payload, name};
  if (typeof result.input_json === 'string') {
    try {
      const input: unknown = JSON.parse(result.input_json);
      if (input && typeof input === 'object' && !Array.isArray(input)) {
        result.input_json = JSON.stringify({...input, characterName: name});
      }
    } catch { /* Preserve unverifiable legacy snapshots for the document validator. */ }
  }
  return result;
}
