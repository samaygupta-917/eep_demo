"use client";

// Placed on every loyalty page. The pages themselves are in the sidebar under "Customer loyalty";
// this only makes auto campaigns run once a day and scheduled campaigns go out when anyone opens loyalty.

import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { isHeadOffice } from "@/lib/perms";
import { runAuto, runScheduled } from "@/lib/erp/engage";

export default function LoyaltyNav() {
  const { data, user, run } = useStore();
  const today = new Date().toLocaleDateString("en-CA");
  const stale = data.loyalty?.engage?.lastAutoRun !== today;
  const head = !!user && isHeadOffice(user);
  useEffect(() => {
    if (stale && head)
      run((d) => {
        runScheduled(d);
        runAuto(d);
      });
  }, [stale, head, run]);
  return null;
}
