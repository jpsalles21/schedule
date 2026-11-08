"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Turnstile, useTurnstile } from "@/components/turnstile";
import { Button, ErrorMessage, Field, Heading, Input } from "@/components/ui";
import { api } from "@/lib/trpc";

export default function LoginPage() {
  const router = useRouter();
  const utils = api.useUtils();
  const turnstile = useTurnstile();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const login = api.adminAuth.login.useMutation({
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
      <Heading title="Sign in" />
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          login.mutate({ email, password, turnstileToken: turnstile.token });
        }}
      >
        <Field label="E-mail">
          <Input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Turnstile ref={turnstile.ref} onToken={turnstile.setToken} />
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Button type="submit" disabled={turnstile.waiting || login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </>
  );
}
