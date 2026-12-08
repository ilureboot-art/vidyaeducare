import test from 'node:test';
import assert from 'node:assert/strict';
import { registry } from './academic-id-registry.mjs';
const chapter = { originalId:'BAL-403060004:CH:2', entityType:'chapter', curriculumVersion:'2026-27' };
const topic = { originalId:'BAL-403060004:TOP:2:shapes', entityType:'topic', curriculumVersion:'2026-27' };
test('deterministic regardless of ordering, valid alphabet, reverse lookup', () => {
  const a = registry([chapter,topic], [{from:topic,to:chapter}]);
  assert.deepEqual(a.rows,registry([topic,chapter]).rows);
  assert.match(a.toImport(chapter),/^[A-Za-z0-9_-]{1,150}$/);
  assert.equal(a.toOriginal(a.toImport(chapter)).originalId,chapter.originalId);
});
test('different curricula preserve historical namespace', () => {
  const newer = {...chapter,curriculumVersion:'2027-28'};
  const a = registry([chapter,newer]);
  assert.notEqual(a.toImport(chapter),a.toImport(newer));
});
test('retains approved historical binding and catches collisions', () => {
  const bound = {...chapter,existingImportId:'existing-123'};
  assert.equal(registry([bound]).toImport(chapter),'existing-123');
  assert.throws(() => registry([bound,{...topic,existingImportId:'existing-123'}]),/colliding/);
});
test('rejects duplicates, missing references, and invalid preserved IDs', () => {
  assert.throws(() => registry([chapter,chapter]),/Duplicate/);
  assert.throws(() => registry([chapter,{...chapter,entityType:'topic'}]),/Conflicting/);
  assert.throws(() => registry([chapter],[{from:chapter,to:topic}]),/Dangling/);
  assert.throws(() => registry([{...chapter,existingImportId:'invalid:id'}]),/Invalid/);
});
