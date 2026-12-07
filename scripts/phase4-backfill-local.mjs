// One bounded page per invocation. Review preview output before using --apply.
const [kind, mode, value, cursor] = process.argv.slice(2);
const paths = { keys: "/api/admin/question-bank/legacy-key-migration", utr: '/api/admin/payments/utr-migration', expiry: '/api/admin/schedule/expiry-backfill' };
const path = paths[kind];
const origin = new URL(process.env.VIDYA_LOCAL_ORIGIN ?? 'http://127.0.0.1:3000');
const apply = mode === '--apply';
if (!path || (mode && !apply) || (apply && !/^[a-f0-9]{64}$/.test(value ?? '')) ||
    !['localhost', '127.0.0.1'].includes(origin.hostname) || origin.protocol !== 'http:' ||
    !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
    !process.env.VIDYA_LOCAL_ADMIN_TOKEN) {
  throw new Error('Use a local app, emulator and admin token. Usage: node scripts/phase4-backfill-local.mjs utr|expiry|keys [--apply preview-hash [cursor]]');
}
const response = await fetch(new URL(path, origin), {
  method: 'POST', signal: AbortSignal.timeout(45_000), redirect: 'error',
  headers: { Authorization: `Bearer ${process.env.VIDYA_LOCAL_ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ action: apply ? 'apply' : 'preview', ...(cursor ? { cursor } : {}),
    ...(apply ? { [kind === 'utr' ? 'previewHash' : 'revision']: value } : {}) }),
});
const result = await response.json();
console.log(JSON.stringify(result, null, 2));
if (!response.ok) process.exitCode = 1;
