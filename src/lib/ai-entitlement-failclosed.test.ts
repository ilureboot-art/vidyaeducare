import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const files=['src/app/ai-tutor/page.tsx','src/app/ai-notes/page.tsx'];
describe('Premium AI access fail-closed safeguards',()=>{
 for(const name of files){
  it(name+' cannot infer premium entitlement from student enrollment after a listener error',()=>{
   const source=readFileSync(resolve(process.cwd(),name),'utf8');
   expect(source).not.toContain('setHasActivePackage(!studentSnap.empty)');
   expect(source).toMatch(/onSnapshot\(codesDocRef,[\s\S]*?\(\) => \{\s*\/\/ An interrupted entitlement lookup cannot grant premium AI access\.\s*setHasActivePackage\(false\);/);
   expect(source).toContain('aiAccess');
   expect(source).toContain('setHasActivePackage(hasActiveSubscription || (!!isFreeAccessAllowed && hasMockArena))');
  });
 }
});