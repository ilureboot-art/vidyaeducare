import { NextRequest, NextResponse } from "next/server";
import { adminDb, adminStorage } from "@/firebase/admin-init";
import { RequestAuthError, verifyRequester } from "@/lib/server-auth";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyRequester(request);
    const { id } = await params;
    const snap = await adminDb.collection("storytellerProjects").doc(id).get();
    const data = snap.data();
    if (!snap.exists || data?.userId !== user.uid) return NextResponse.json({ error: "Reel not found." }, { status: 404 });
    if (data?.paymentStatus !== "PAID" || data?.generationStatus !== "READY" || !data?.finalAssetPath) return NextResponse.json({ error: "Reel is not ready for download." }, { status: 409 });
    const safeFileId = id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 100);
    const [url] = await adminStorage.bucket().file(data.finalAssetPath).getSignedUrl({ action: "read", expires: Date.now() + 5 * 60 * 1000, responseType: "audio/mpeg", ...(request.nextUrl.searchParams.get("download") === "1" ? { responseDisposition: `attachment; filename="vidya-storyteller-${safeFileId}.mp3"` } : {}) });
    return NextResponse.json({ url, expiresInSeconds: 300 });
  } catch (error) {
    const status = error instanceof RequestAuthError ? error.status : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Download failed." }, { status });
  }
}
