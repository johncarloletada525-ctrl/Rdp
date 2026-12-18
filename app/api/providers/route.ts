import { getAuthenticatedUser, errorResponse } from "@/lib/api-auth";
import { listProviderStatuses } from "@/lib/providers/registry";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return errorResponse("Sign in to view cloud providers.", 401);
  return Response.json({ providers: await listProviderStatuses() });
}
