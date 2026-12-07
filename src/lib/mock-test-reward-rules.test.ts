import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

describe('Legacy MockArena score integrity', () => {
  it.each(['testResults', 'leaderboard'])('denies all client writes to %s', collection => {
    const block = rules.split(`match /${collection}/{id} {`)[1].split('    }')[0];
    expect(block.match(/allow (?:write|create|update|delete)[^;]*;/g)).toEqual(['allow write: if false;']);
  });
});
