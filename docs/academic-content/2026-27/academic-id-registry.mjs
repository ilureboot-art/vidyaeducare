import { createHash } from 'node:crypto';
export const mappingVersion = 'v1';
const validId = /^[A-Za-z0-9_-]{1,150}$/;
const typePattern = /^[a-z][a-z0-9-]{0,19}$/;
const identity = record => JSON.stringify([record.curriculumVersion, record.entityType, record.originalId]);

export function registry(records, references = []) {
  const ids = new Map();
  const reverse = new Map();
  const originalTypes = new Map();
  for (const record of records) {
    const { originalId, entityType, curriculumVersion } = record;
    if (typeof originalId !== 'string' || !originalId.trim() || !typePattern.test(entityType) ||
        typeof curriculumVersion !== 'string' || !curriculumVersion.trim()) throw Error('Invalid identity');
    const key = identity(record);
    if (ids.has(key)) throw Error('Duplicate source identity');
    const originalKey = JSON.stringify([curriculumVersion, originalId]);
    if (originalTypes.has(originalKey)) throw Error('Conflicting source entity type');
    originalTypes.set(originalKey, entityType);
    const generated = 'ac_v1_' + entityType + '_' + createHash('sha256').update(key, 'utf8').digest('hex');
    const importId = record.existingImportId ?? generated;
    if (typeof importId !== 'string' || !validId.test(importId) || reverse.has(importId)) {
      throw Error('Invalid or colliding importer identity');
    }
    const row = { originalId, entityType, curriculumVersion, mappingVersion, importId,
      origin: record.existingImportId === undefined ? 'DERIVED' : 'PRESERVED_BINDING' };
    ids.set(key, row);
    reverse.set(importId, row);
  }
  for (const { from, to } of references) {
    if (!ids.has(identity(from)) || !ids.has(identity(to))) throw Error('Dangling reference');
  }
  return { rows: [...ids.values()].sort((a,b) => a.importId.localeCompare(b.importId, 'en')),
    toImport: record => ids.get(identity(record))?.importId,
    toOriginal: importId => reverse.get(importId) };
}
