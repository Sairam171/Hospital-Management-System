import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getRoleDashboardPath } from "@/lib/auth/rbac";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSessionUser();
  if (user) {
    redirect(getRoleDashboardPath(user.role));
  }
  redirect("/login");
}
