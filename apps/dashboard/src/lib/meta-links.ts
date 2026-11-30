/** Doors into Meta's own consoles. Pure. */

export const META_BUSINESS_SETTINGS = "https://business.facebook.com/settings";

/** WhatsApp Manager's phone numbers for one WABA; with none, Meta opens its default. */
export function whatsappManagerUrl(wabaId?: string | null): string {
  const base = "https://business.facebook.com/latest/whatsapp_manager/phone_numbers/";
  return wabaId ? `${base}?asset_id=${encodeURIComponent(wabaId)}` : base;
}
