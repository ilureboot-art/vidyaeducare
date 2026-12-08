import test from 'node:test';
import assert from 'node:assert/strict';
import { registry } from './academic-id-registry.mjs';
test('a declared destination binding cannot also belong to a new source identity',()=>{
 const a={originalId:'source:1',entityType:'chapter',curriculumVersion:'2026-27',existingImportId:'published_1'};
 const b={originalId:'source:2',entityType:'chapter',curriculumVersion:'2026-27',existingImportId:'published_1'};
 assert.throws(()=>registry([a,b]),/colliding/);
});
test('a preserved alias may not collide with a derived alias',()=>{
 const a={originalId:'source:1',entityType:'chapter',curriculumVersion:'2026-27'};
 const generated=registry([a]).toImport(a);
 const b={originalId:'source:2',entityType:'chapter',curriculumVersion:'2026-27',existingImportId:generated};
 assert.throws(()=>registry([a,b]),/colliding/);
});
