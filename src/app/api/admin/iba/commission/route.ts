import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/firebase/admin-init";
import { ibaCommissionPercentage } from "@/lib/iba-remuneration";
import { RequestAuthError, verifyRequester } from "@/lib/server-auth";

export async function POST(request: NextRequest) {
  try {
    const admin = await verifyRequester(request);
    if (!admin.permissions.includes("configuration")) {
      return NextResponse.json({ error: "Configuration access required." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const operationId = body?.operationId;
    if (typeof operationId !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(operationId)) {
      return NextResponse.json({ error: "A valid operation ID is required." }, { status: 400 });
    }

    const uid = body.ibaUid;
    const individual = typeof uid === "string" && uid.length <= 128 && /^[^/]+$/.test(uid);
    if (uid !== undefined && !individual) {
      return NextResponse.json({ error: "Invalid account ID." }, { status: 400 });
    }

    const fields: Record<string, number | null> = individual
      ? { commission_rate: body.rate === null ? null : ibaCommissionPercentage(body.rate) }
      : {
          ibaCommissionRate: ibaCommissionPercentage(body.paidRate),
          freeIbaCommissionRate: ibaCommissionPercentage(body.freeRate),
          ibaPrimarySplitPercentage: ibaCommissionPercentage(body.primaryShare),
        };

    if (Object.values(fields).some((value) => value === null) && !(individual && body.rate === null)) {
      return NextResponse.json({ error: "Rates and shares must be numbers between 0 and 100." }, { status: 400 });
    }

    if (individual && body.mockLimit !== undefined) {
      if (body.mockLimit !== null && (!Number.isSafeInteger(body.mockLimit) || body.mockLimit < 0)) {
        return NextResponse.json({ error: "Invalid mock test limit." }, { status: 400 });
      }
      fields.mock_test_limit = body.mockLimit;
    }
    if (individual && body.discountRate !== undefined) {
      if (body.discountRate !== null && ibaCommissionPercentage(body.discountRate) === null) {
        return NextResponse.json({ error: "Invalid discount rate." }, { status: 400 });
      }
      fields.discount_rate = body.discountRate;
    }

    const target = individual ? adminDb.doc(`users/${uid}`) : adminDb.doc("configs/store");
    const audit = adminDb.doc(`ibaCommissionConfigHistory/${operationId}`);
    const status = await adminDb.runTransaction(async (transaction) => {
      const [existing, previous] = await Promise.all([transaction.get(audit), transaction.get(target)]);
      const configuration = JSON.stringify(fields);
      if (existing.exists) {
        return existing.get("adminId") === admin.uid && existing.get("target") === target.path &&
          existing.get("configuration") === configuration ? 200 : 409;
      }
      if (!previous.exists) return 404;

      transaction.update(target, Object.fromEntries(Object.entries(fields).map(([key, value]) => [
        key, value === null ? FieldValue.delete() : value,
      ])));
      transaction.create(audit, {
        operationId,
        adminId: admin.uid,
        target: target.path,
        previous: Object.fromEntries(Object.keys(fields).map((key) => [key, previous.get(key) ?? null])),
        next: fields,
        configuration,
        timestamp: FieldValue.serverTimestamp(),
      });
      return 200;
    });

    return NextResponse.json(
      status === 200 ? { success: true } : { error: status === 404 ? "Configuration target not found." : "Operation ID conflict." },
      { status },
    );
  } catch (error) {
    if (error instanceof RequestAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Commission configuration could not be saved." }, { status: 500 });
  }
}
