import type {
  PublicKeyIntentResult,
  TxIntentParams,
  TxIntentResult,
} from "@albedo-link/intent";

const origin = "https://albedo.link";
type Request =
  { intent: "public_key"; token: string } | ({ intent: "tx" } & TxIntentParams);

// Albedo explicit dialog protocol v3. Bind replies to this exact window and
// request, and release the busy state even when a mobile tab closes manually.
export function albedo(
  request: Request,
): Promise<Partial<PublicKeyIntentResult & TxIntentResult>> {
  const id = crypto.randomUUID();
  const popup = window.open(
    origin + "/confirm",
    "_blank",
    "popup,width=480,height=640",
  );
  if (!popup)
    throw new Error("Allow pop-ups for this site, then choose Albedo again.");
  return new Promise((resolve, reject) => {
    let sent = false;
    const deadline = window.setTimeout(
      () => finish("Albedo timed out. Please try again."),
      120000,
    );
    const watch = window.setInterval(() => {
      if (popup.closed) finish("Albedo closed. No changes were made.");
    }, 400);
    function finish(error?: string) {
      clearTimeout(deadline);
      clearInterval(watch);
      window.removeEventListener("message", receive);
      popup?.close();
      if (error) reject(new Error(error));
    }
    function receive(e: MessageEvent) {
      if (e.origin !== origin || e.source !== popup) return;
      if (e.data?.albedo && !sent) {
        sent = true;
        popup?.postMessage(
          { ...request, __reqid: id, __albedo_intent_version: 3 },
          origin,
        );
      }
      const result = e.data?.albedoIntentResult;
      if (!sent || result?.__reqid !== id) return;
      if (result.error) return finish("Albedo did not approve this request.");
      finish();
      resolve(result);
    }
    window.addEventListener("message", receive);
  });
}
