"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Turnstile, useTurnstile } from "@/components/turnstile";
import { Button, ErrorMessage, Field, Heading, Input } from "@/components/ui";
import { api } from "@/lib/trpc";

/** Creates the one admin account, with the setup code kept as a server secret. */
export default function SetupPage() {
  const router = useRouter();
  const utils = api.useUtils();
  const turnstile = useTurnstile();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [setupCode, setSetupCode] = React.useState("");
  const [error, setError] = React.useState("");
  const register = api.adminAuth.register.useMutation({
    onSuccess: async () => {
      await utils.adminAuth.me.reset();
      router.replace("/verify");
    },
    onError: (mutationError) => {
      setError(mutationError.message);
      turnstile.reset();
    },
  });
  return (
    <>
      <Heading
        title="Create the account"
        text="Only the e-mail authorized on the server, with the setup code, can create the account. This works only once."
      />
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          register.mutate({
            email,
            password,
            setupCode,
            turnstileToken: turnstile.token,
          });
        }}
      >
        <Field label="E-mail">
          <Input
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password" hint="Use at least 10 characters.">
          <Input
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Setup code">
          <Input
            type="password"
            autoComplete="off"
            required
            maxLength={256}
            value={setupCode}
            onChange={(event) => setSetupCode(event.target.value)}
          />
        </Field>
        <Turnstile ref={turnstile.ref} onToken={turnstile.setToken} />
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Button type="submit" disabled={turnstile.waiting || register.isPending}>
          {register.isPending ? "Creating…" : "Create account"}
        </Button>
      </form>
      <Link href="/login" className="mt-5 text-sm text-ink-2 hover:text-ink">
        I already have an account
      </Link>
    </>
  );
}
