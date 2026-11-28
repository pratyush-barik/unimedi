import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, verifyAdminSessionToken } from "@/lib/adminAuth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) {
      return Response.json({ authenticated: false, admin: null }, { status: 401 });
    }

    const payload = verifyAdminSessionToken(token);
    if (!payload) {
      return Response.json({ authenticated: false, admin: null }, { status: 401 });
    }

    return Response.json({
      authenticated: true,
      admin: {
        userId: payload.userId,
        profileId: payload.profileId,
        fullName: payload.fullName,
        roleLabel: payload.roleLabel,
      },
    });
  } catch {
    return Response.json({ authenticated: false, admin: null }, { status: 500 });
  }
}
