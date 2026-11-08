"use client";

import * as React from "react";
import {
  Button,
  ErrorMessage,
  Field,
  Heading,
  Input,
  RecoveryCodes,
} from "@/components/ui";
import { api } from "@/lib/trpc";

export default function SecurityPage() {
  const utils = api.useUtils();
  const status = api.adminAuth.recoveryStatus.useQuery();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState("");
  const regenerate = api.adminAuth.regenerateRecoveryCodes.useMutation({
    onSuccess: async () => {
      setCode("");
      await utils.adminAuth.recoveryStatus.invalidate();
    },
    onError: (mutationError) => setError(mutationError.message),
  });
  return (
    <>
      <Heading
        title="Security"
        text={
          status.data ? `${status.data.left} of 10 recovery codes left.` : undefined
        }
      />
      {regenerate.data ? (
        <>
          <p className="mb-3 text-sm text-ink-2">
            The old codes no longer work. Save these: they won't be shown again.
          </p>
          <RecoveryCodes codes={regenerate.data.recoveryCodes} />
        </>
      ) : (
        <form
          className="grid max-w-sm gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError("");
            regenerate.mutate({ code });
          }}
        >
          <Field
            label="Generate new codes"
            hint="Confirm with the authenticator code. The old codes will stop working."
          >
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              placeholder="000000"
              className="font-mono tracking-[0.3em]"
            />
          </Field>
          {error ? <ErrorMessage>{error}</ErrorMessage> : null}
          <Button type="submit" disabled={code.length !== 6 || regenerate.isPending}>
            {regenerate.isPending ? "Generating…" : "Generate 10 new codes"}
          </Button>
        </form>
      )}
    </>
  );
}
