import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const fixture = vi.hoisted(() => ({ verify: vi.fn(), sweep: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken = fixture.verify;
  },
}));
vi.mock("@/firebase/admin-init", () => ({ adminDb: {} }));
vi.mock("@/lib/quizclash-expiry", () => ({ sweepQuizExpiry: fixture.sweep }));
import { POST } from "@/app/api/internal/quizclash-expiry/route";
const url = "https://example.invalid/api/internal/quizclash-expiry";
const invoke = (authorization = "Bearer test-fixture") =>
  POST(new NextRequest(url, { method: "POST", headers: { authorization } }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ENABLE_QUIZCLASH_EXPIRY_SCHEDULER", "1");
  vi.stubEnv("QUIZCLASH_SCHEDULER_AUDIENCE", url);
  vi.stubEnv("QUIZCLASH_SCHEDULER_SUBJECT", "1234");
});
afterEach(() => vi.unstubAllEnvs());
it("fails closed without invoker configuration", async () => {
  vi.stubEnv("QUIZCLASH_SCHEDULER_SUBJECT", "");
  expect((await invoke()).status).toBe(404);
  expect(fixture.verify).not.toHaveBeenCalled();
});
it("does not sweep on missing, rejected or wrong-subject tokens", async () => {
  expect((await invoke("")).status).toBe(401);
  fixture.verify.mockRejectedValueOnce(new Error("invalid token"));
  expect((await invoke()).status).toBe(401);
  fixture.verify.mockResolvedValueOnce({ getPayload: () => ({ sub: "5678" }) });
  expect((await invoke()).status).toBe(403);
  expect(fixture.sweep).not.toHaveBeenCalled();
});
it("passes the exact audience to verification and returns retryable errors without identifiers", async () => {
  fixture.verify.mockResolvedValue({ getPayload: () => ({ sub: "1234" }) });
  fixture.sweep
    .mockResolvedValueOnce({ scanned: 2, finalized: 1, failed: ["private-id"] })
    .mockResolvedValueOnce({ scanned: 1, finalized: 1, failed: [] });
  const partial = await invoke();
  expect(fixture.verify).toHaveBeenCalledWith({
    idToken: "test-fixture",
    audience: url,
  });
  expect(partial.status).toBe(503);
  expect(await partial.json()).toEqual({
    scanned: 2,
    finalized: 1,
    failureCount: 1,
  });
  expect((await invoke()).status).toBe(200);
  expect(fixture.sweep).toHaveBeenCalledTimes(2);
});
