import { WHATSAPP_NUMBER, WHATSAPP_PHONE_E164, WHATSAPP_URL } from "@/src/lib/whatsapp";

export default function ContactChannels({ email, whatsapp }: { email?: string; whatsapp: string }) {
  const link = "inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4";
  return (
    <>
      <a className={link} href={`tel:${WHATSAPP_PHONE_E164}`}>{WHATSAPP_NUMBER}</a>
      {email && <a className={link} href={`mailto:${email}`}>{email}</a>}
      <a className={link} href={WHATSAPP_URL}>{whatsapp}</a>
    </>
  );
}
