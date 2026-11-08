"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { encode } from "uqr";
import {
  Button,
  CopyBox,
  ErrorMessage,
  Field,
  Heading,
  Input,
  Loading,
  RecoveryCodes,
} from "@/components/ui";
import { api } from "@/lib/trpc";

/** Black on white in both themes: not every authenticator reads inverted codes. */
function QrCode({ value }: { value: string }) {
  const { data, size } = React.useMemo(() => encode(value, { ecc: "M" }), [value]);
  const quiet = 2;
  const full = size + quiet * 2;
  return (
    <svg
      viewBox={`0 0 ${full} ${full}`}
      role="img"
      aria-label="QR code for the authenticator app"
      className="mx-auto block size-48 rounded-md"
      shapeRendering="crispEdges"
    >
      <rect width={full} height={full} fill="#fff" />
      {data.flatMap((row, y) =>
        row.map((dark, x) =>
          dark ? (
            <rect
              key={`${x}-${y}`}
              x={x + quiet}
              y={y + quiet}
              width={1}
              height={1}
              fill="#000"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

function CodeInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      required
      maxLength={6}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
      placeholder="000000"
      className="font-mono tracking-[0.3em]"
    />
  );
}

function Setup({ onEnabled }: { onEnabled: (codes: string[]) => void }) {
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState("");
  const setup = api.adminAuth.totpSetup.useMutation();
  const enable = api.adminAuth.totpEnable.useMutation({
    onSuccess: (result) => onEnabled(result.recoveryCodes),
    onError: (mutationError) => {
      setError(mutationError.message);
      setCode("");
    },
  });
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    setup.mutate();
  }, [setup]);
  return (
    <>
      <Heading
        title="Authenticator"
        text="Scan the QR code with an app like 1Password, Authy or Google Authenticator and confirm with the first code."
      />
      {setup.data ? (
        <div className="grid gap-3">
          <QrCode value={setup.data.uri} />
          <p className="text-center text-xs text-ink-3">
            No camera? Enter this key in the app:
          </p>
          <CopyBox value={setup.data.secret} />
        </div>
      ) : setup.error ? (
        <ErrorMessage>{setup.error.message}</ErrorMessage>
      ) : (
        <Loading />
      )}
      <form
        className="mt-6 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          enable.mutate({ code });
        }}
      >
        <Field label="6-digit code">
          <CodeInput value={code} onChange={setCode} disabled={enable.isPending} />
        </Field>
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Button
          type="submit"
          disabled={!setup.data || code.length !== 6 || enable.isPending}
        >
          {enable.isPending ? "Confirming…" : "Enable and sign in"}
        </Button>
      </form>
    </>
  );
}

function Verify({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = React.useState("");
  const [recovery, setRecovery] = React.useState(false);
  const [error, setError] = React.useState("");
  const verify = api.adminAuth.totpVerify.useMutation({
    onSuccess: () => onVerified(),
    onError: (mutationError) => {
      setError(mutationError.message);
      setCode("");
    },
  });
  const complete = recovery ? code.replace(/\W/g, "").length === 10 : code.length === 6;
  return (
    <>
      <Heading
        title="Authenticator code"
        text="Enter the Schedule Admin code from your app."
      />
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          verify.mutate({ code });
        }}
      >
        {recovery ? (
          <Field label="Recovery code" hint="Each code works only once.">
            <Input
              autoComplete="off"
              autoFocus
              required
              maxLength={11}
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="XXXXX-XXXXX"
              className="font-mono tracking-widest"
            />
          </Field>
        ) : (
          <Field label="6-digit code">
            <CodeInput value={code} onChange={setCode} disabled={verify.isPending} />
          </Field>
        )}
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}
        <Button type="submit" disabled={!complete || verify.isPending}>
          {verify.isPending ? "Verifying…" : "Sign in"}
        </Button>
      </form>
      <button
        type="button"
        className="mt-5 cursor-pointer text-left text-sm text-ink-2 hover:text-ink"
        onClick={() => {
          setRecovery((current) => !current);
          setCode("");
          setError("");
        }}
      >
        {recovery ? "Use the authenticator" : "Lost my phone: use a recovery code"}
      </button>
    </>
  );
}

export default function VerificationPage() {
  const router = useRouter();
  const utils = api.useUtils();
  const me = api.adminAuth.me.useQuery(undefined, { retry: false });
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);

  const verified = Boolean(me.data?.mfaVerified) && !me.error;
  React.useEffect(() => {
    if (me.error) router.replace("/login");
    else if (verified && !recoveryCodes) router.replace("/");
  }, [me.error, verified, recoveryCodes, router]);

  const enter = async () => {
    await utils.adminAuth.me.reset();
    router.replace("/");
  };

  if (recoveryCodes)
    return (
      <>
        <Heading
          title="Save these codes"
          text="If you lose your phone, each one signs you in to the panel once. They won't be shown again."
        />
        <RecoveryCodes codes={recoveryCodes} />
        <Button className="mt-6" onClick={() => void enter()}>
          I've saved them, go to the panel
        </Button>
      </>
    );
  if (!me.data) return <Loading />;
  if (!me.data.totpEnabled) return <Setup onEnabled={setRecoveryCodes} />;
  return <Verify onVerified={() => void enter()} />;
}
