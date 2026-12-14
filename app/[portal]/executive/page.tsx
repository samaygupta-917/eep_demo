"use client";

import { isHeadOffice } from "@/lib/perms";

import { useStore } from "@/lib/store";
import { NoAccess } from "@/components/ui";
import ExecutiveDashboard from "@/components/erp/ExecutiveDashboard";

/** the executive portal's dashboard, opened from the admin portal */
export default function ExecutiveViewPage() {
  const { user } = useStore();
  if (!isHeadOffice(user)) return <NoAccess />;
  return <ExecutiveDashboard />;
}
