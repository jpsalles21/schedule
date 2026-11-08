"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/trpc";
import { Loading } from "./ui";

/**
 * Frame for sign-in. A verified session goes to the panel; one waiting for the
 * authenticator code goes to /verify. That page decides its own exit: it
 * has to stay on screen while it shows the recovery codes, which only appear once.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const me = api.adminAuth.me.useQuery(undefined, { retry: false });
  const verifying = pathname === "/verify";
  // After a failed refetch the query keeps its old data; the error wins.
  const admin = me.isError ? null : me.data;
  const redirect = !admin || verifying ? null : admin.mfaVerified ? "/" : "/verify";
  React.useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);
  return (
    <main className="mx-auto grid min-h-dvh w-[min(100%-2.5rem,24rem)] grid-cols-[minmax(0,1fr)] content-center py-12">
      <p className="mb-8 font-mono text-xs text-ink-3">Agenda · Admin</p>
      {verifying || !(me.isLoading || admin) ? children : <Loading />}
    </main>
  );
}
