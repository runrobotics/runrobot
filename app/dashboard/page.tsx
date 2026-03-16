import { redirect } from "next/navigation";

import { getSiteBaseUrl } from "@/lib/site";

export default function DashboardRedirectPage() {
  redirect(`${getSiteBaseUrl()}/dashboard`);
}
