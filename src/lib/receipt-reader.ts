import "server-only";
import Anthropic from "@anthropic-ai/sdk";

// Reads a receipt or invoice (photo or PDF) and suggests the amount, the day, who was paid and the
// category. Only when ANTHROPIC_API_KEY is set; nothing is saved — the fields are filled in the
// form and the owner checks them and taps Save.

export const receiptReaderOn = () => !!process.env.ANTHROPIC_API_KEY;

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

export type ReceiptFields = { amount?: number; day?: string; payee?: string; category?: string };

const SCHEMA = {
  type: "object",
  properties: {
    amount: { type: ["number", "null"], description: "The total paid, in dollars (e.g. 45.2). null if not readable." },
    day: { type: ["string", "null"], description: "The date of the purchase as YYYY-MM-DD. null if not readable." },
    payee: { type: ["string", "null"], description: "The business that was paid, short (e.g. Shell). null if unknown." },
    category: { type: ["string", "null"], description: "One of the given categories, exactly as written. null if none fits." },
  },
  required: ["amount", "day", "payee", "category"],
  additionalProperties: false,
} as const;

export async function readReceipt(bytes: Uint8Array, type: string, categories: string[]): Promise<ReceiptFields | null> {
  if (!receiptReaderOn()) return null;
  const data = Buffer.from(bytes).toString("base64");
  const file: Anthropic.Beta.BetaContentBlockParam = type === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
    : { type: "image", source: { type: "base64", media_type: type as "image/jpeg" | "image/png" | "image/webp", data } };
  try {
    const response = await anthropic().beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{
        role: "user",
        content: [file, {
          type: "text",
          text: `This is a receipt or invoice for a mobile dog grooming business. Read the total paid, the date, who was paid, and pick the category from: ${categories.join(", ")}.`,
        }],
      }],
    }, { timeout: 60_000 });
    if (response.stop_reason === "refusal") return null;
    const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const r = JSON.parse(text) as { amount: number | null; day: string | null; payee: string | null; category: string | null };
    return {
      amount: typeof r.amount === "number" && r.amount > 0 ? Math.round(r.amount * 100) / 100 : undefined,
      day: r.day && /^\d{4}-\d{2}-\d{2}$/.test(r.day) ? r.day : undefined,
      payee: r.payee?.slice(0, 80) || undefined,
      category: r.category && categories.includes(r.category) ? r.category : undefined,
    };
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`receipt reader: API error ${e.status}`, e.message);
    else console.error("receipt reader:", e);
    return null;
  }
}
