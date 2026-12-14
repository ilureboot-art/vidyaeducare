import { describe, expect, it, vi } from "vitest";
import { classifyExpiryFailure, retryExpiry } from "./quizclash-expiry";
describe("expiry retry", () => {
  it.each([[10,"transaction-conflict",true],[14,"unavailable",true],[4,"deadline-exceeded",true],[8,"resource-exhausted",true],[7,"permission-denied",false],["unknown","unclassified",false]] as const)("classifies %s", (code,reason,retryable) => {
    expect(classifyExpiryFailure({code})).toEqual({reason,retryable});
  });
  it("retries transient failures with bounded backoff", async () => {
    const op=vi.fn().mockRejectedValueOnce({code:14}).mockRejectedValueOnce({code:10}).mockResolvedValueOnce(true);
    const sleep=vi.fn(async (_ms:number)=>{});
    expect(await retryExpiry(op,3,sleep)).toBe(true);
    expect(op).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[100],[200]]);
  });
  it("exhausts retries", async () => {
    const op=vi.fn().mockRejectedValue({code:8});
    await expect(retryExpiry(op,3,async()=>{})).rejects.toEqual({code:8});
    expect(op).toHaveBeenCalledTimes(3);
  });
  it("does not retry permission errors", async () => {
    const op=vi.fn().mockRejectedValue({code:7});
    await expect(retryExpiry(op)).rejects.toEqual({code:7});
    expect(op).toHaveBeenCalledTimes(1);
  });
  it("rejects excessive retry budgets", async () => {
    await expect(retryExpiry(async()=>true,6)).rejects.toThrow("Invalid retry limit");
  });
});
