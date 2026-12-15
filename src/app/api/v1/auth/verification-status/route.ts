import { NextRequest } from "next/server";
import { apiSuccess } from "@/contracts/api";
import { ensureDemoSeeded } from "@/infrastructure/db/seed";
import { handleRouteError } from "@/infrastructure/http/routeHelpers";
import { getVerificationStatusForRequest } from "@/infrastructure/auth/verificationProofs";

export async function GET(req: NextRequest) {
  try {
    await ensureDemoSeeded();
    const status = await getVerificationStatusForRequest(req);
    return apiSuccess(status);
  } catch (err) {
    return handleRouteError(err);
  }
}
