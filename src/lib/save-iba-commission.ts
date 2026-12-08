export async function saveIbaCommission(
  token: string,
  configuration: { ibaUid: string; rate: number | null; mockLimit?: number | null; discountRate?: number | null } |
    { paidRate: number; freeRate: number; primaryShare: number },
) {
  const response = await fetch("/api/admin/iba/commission", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...configuration, operationId: crypto.randomUUID() }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error ?? "Commission configuration could not be saved.");
  }
}
