// Run each tick from a local scheduler. The API retains failed rows for retry.
const endpoint = new URL(process.env.VIDYA_EXPIRY_URL ?? 'http://127.0.0.1:3000/api/admin/schedule/expire-v2');
if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(endpoint.hostname) ||
    !/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '') ||
    endpoint.pathname !== '/api/admin/schedule/expire-v2' || !process.env.VIDYA_LOCAL_ADMIN_TOKEN) {
  throw new Error('A local emulator, local application endpoint and academic admin token are required.');
}
const response = await fetch(endpoint, {
  method: 'POST', headers: { Authorization: `Bearer ${process.env.VIDYA_LOCAL_ADMIN_TOKEN}` },
  redirect: 'error', signal: AbortSignal.timeout(45_000),
});
if (!response.ok) throw new Error(`Expiry sweep failed (HTTP ${response.status}).`);
const result = await response.json();
console.log(JSON.stringify(result));
if (result.failed.length) process.exitCode = 1;
