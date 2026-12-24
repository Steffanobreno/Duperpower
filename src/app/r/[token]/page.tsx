import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getReceipt } from "@/lib/data/receipts";
import { getStaff } from "@/lib/auth";
import { phoneLabel } from "@/lib/format";
import { ClientShell, StepCard } from "@/components/client-shell";
import { ReceiptView } from "@/components/receipt-view";
import { ShareReceiptButton } from "@/components/share-receipt";
import { safeReferralCode } from "@/lib/discounts";
import { getI18n } from "@/lib/i18n/server";
import { LOCALES } from "@/lib/i18n";
import { buttonClass } from "@/components/button-styles";

export const metadata: Metadata = { title: "Your receipt", robots: { index: false } };

// The client's receipt, from the link in the email or text. The token is the only key.
export default async function ClientReceiptPage({ params, searchParams }: PageProps<"/r/[token]">) {
  const { token } = await params;
  const { lang, t } = await getI18n((await searchParams).lang);
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const r = await getReceipt({ token });
  if (!r) notFound();
  const viewer = await getStaff();
  return (
    <ClientShell phone={r.business.phone} phoneLabel={phoneLabel(r.business.phone)} website={null} i18n={{ lang, t }}
      brand={{ name: r.business.name, logo: r.business.logo }} referralCode={await safeReferralCode(r.business.id)}
      staffBack={viewer?.businessId === r.business.id ? `/receipts/${r.invoiceId}` : null}>
      <StepCard>
        <ReceiptView r={r} t={t} locale={LOCALES[lang]} />
        <div className="mt-6 grid grid-cols-2 gap-2">
          <a href={`/r/${token}/pdf?download=1`} target="_blank" rel="noopener" className={buttonClass("secondary", "py-3")}>
            {t("Download PDF")}
          </a>
          <ShareReceiptButton pdfUrl={`/r/${token}/pdf`} fileName={`receipt-${r.number}.pdf`} busyLabel={t("Preparing…")}
            className={buttonClass("primary", "py-3")}>
            {t("Share")}
          </ShareReceiptButton>
        </div>
      </StepCard>
    </ClientShell>
  );
}
