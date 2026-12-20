import { RotateCcw } from "lucide-react";
export type Mode = "idle" | "instant" | "protected" | "invalid" | "returned";

export function GuardianPractice({
  step,
  setStep,
}: {
  step: Mode;
  setStep: (step: Mode) => void;
}) {
  return (
    <div className="practice">
      {step !== "idle" && (
        <>
          <p>Example only · No wallet or signature needed</p>

          <p role="status">
            {step === "protected"
              ? "1.20 USDC is on hold in the vault."
              : "1.20 USDC is available again. The recipient got 0 USDC."}
          </p>
        </>
      )}
      <button
        type="button"
        data-testid="practice"
        onClick={() => setStep(step === "protected" ? "returned" : "protected")}
      >
        {step === "idle" ? (
          "See how STOP works"
        ) : step === "protected" ? (
          "Simulate STOP"
        ) : (
          <>
            <RotateCcw size={15} />
            Replay example
          </>
        )}
      </button>
    </div>
  );
}

export function HoldTime({
  end,
  created,
  ledger,
  elapsed,
}: {
  end: bigint;
  created: bigint;
  ledger: bigint;
  elapsed: number;
}) {
  const left = Number(end - ledger) - elapsed;
  const ratio = Math.max(
    0,
    Math.min(1, left / Math.max(1, Number(end - created))),
  );
  return (
    <div className="hold-time">
      <div aria-hidden="true">
        <span style={{ transform: "scaleX(" + ratio + ")" }} />
      </div>
      <p>
        {end <= ledger
          ? "The owner can release now. STOP remains available until release."
          : "No automatic payout. The owner must sign to release."}
      </p>
    </div>
  );
}
