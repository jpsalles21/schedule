"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/trpc";
import { Loading } from "./ui";

const links = [
  { href: "/", label: "Agenda" },
  { href: "/security", label: "Security" },
];

/**
 * Sends anyone without a verified session to sign-in. This is only the screen:
 * the API checks the session on every call.
 */
export function PanelShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const utils = api.useUtils();
  const me = api.adminAuth.me.useQuery(undefined, { retry: false });
  const admin = me.isError ? null : me.data;
  const redirect = me.isLoading
    ? null
    : !admin
      ? "/login"
      : admin.mfaVerified
        ? null
        : "/verify";
  React.useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);
  const logout = api.adminAuth.logout.useMutation({
    onSuccess: async () => {
      await utils.adminAuth.me.reset();
      router.replace("/login");
    },
  });
  if (!admin?.mfaVerified)
    return (
      <main className="mx-auto w-[min(100%-2.5rem,42rem)] py-12">
        <Loading />
      </main>
    );
  // The agenda is a full-screen terminal, with its own way out.
  if (pathname === "/") return children;
  return (
    <div className="mx-auto w-[min(100%-2.5rem,42rem)] py-10">
      <nav className="mb-12 flex items-baseline gap-5 text-sm text-ink-2">
        <span className="mr-auto font-mono text-xs text-ink-3">Agenda · Admin</span>
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={pathname === link.href ? "page" : undefined}
            className="hover:text-ink aria-[current=page]:text-ink"
          >
            {link.label}
          </Link>
        ))}
        <button
          type="button"
          className="cursor-pointer hover:text-ink"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          Sign out
        </button>
      </nav>
      <main>{children}</main>
    </div>
  );
}
