import "server-only";

/**
 * Helpers compartilhados pelas rotas que gravam contatos no GHL
 * (/api/lead e /api/contato). Rodam só no servidor: o token nunca
 * chega ao navegador.
 */

export const GHL_API = "https://services.leadconnectorhq.com";
const GHL_VERSION = "2021-07-28";

/** Funil "1. Funil de Vendas", estágio de entrada "Novo Contato". */
const PIPELINE_ID = process.env.GHL_PIPELINE_ID || "3kJ3KNqlbjwk3XvMye24";
const STAGE_ID =
  process.env.GHL_PIPELINE_STAGE_ID || "636861c4-eeac-4629-81a6-d787c7015870";

/** Origem gravada na oportunidade. */
const OPPORTUNITY_SOURCE = "site";
const CF_ORIGEM_OPORTUNIDADE = "siXFVMaQlScufBca8AVf";

export function ghlHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Version: GHL_VERSION,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

export const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

export const isUuidV4 = (v: string) =>
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(v);

/**
 * Telefone brasileiro -> E.164 (+55DDDNUMERO). Devolve "" se implausível.
 * Aceita: 10-11 dígitos (DDD + número) ou 12-13 já com o código do país.
 */
export function toE164BR(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`;
  }
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  return "";
}

/**
 * Cria a oportunidade no funil de vendas, a menos que o contato já tenha uma
 * aberta neste mesmo funil — evita duplicar quem preenche o formulário 2x.
 * Devolve o id criado, "existing" se já havia, ou null se falhou.
 */
export async function createOpportunity(
  token: string,
  locationId: string,
  contactId: string,
  nome: string,
  empresa: string,
): Promise<string | "existing" | null> {
  try {
    const search = await fetch(
      `${GHL_API}/opportunities/search?location_id=${locationId}&contact_id=${contactId}`,
      { headers: ghlHeaders(token) },
    );
    if (search.ok) {
      const { opportunities = [] } = await search.json();
      const jaAberta = opportunities.some(
        (o: { pipelineId?: string; status?: string }) =>
          o.pipelineId === PIPELINE_ID && o.status === "open",
      );
      if (jaAberta) return "existing";
    }

    const res = await fetch(`${GHL_API}/opportunities/`, {
      method: "POST",
      headers: ghlHeaders(token),
      body: JSON.stringify({
        pipelineId: PIPELINE_ID,
        pipelineStageId: STAGE_ID,
        locationId,
        contactId,
        name: empresa ? `${nome} — ${empresa}` : nome,
        status: "open",
        source: OPPORTUNITY_SOURCE,
        customFields: [{ id: CF_ORIGEM_OPORTUNIDADE, field_value: "SITE" }],
      }),
    });

    const text = await res.text();
    if (!res.ok) {
      console.error(
        `[ghl] falha ao criar oportunidade (${res.status}): ${text.slice(0, 500)}`,
      );
      return null;
    }
    const json = JSON.parse(text);
    return json?.opportunity?.id ?? json?.id ?? "created";
  } catch (err) {
    console.error("[ghl] erro de rede ao criar oportunidade:", err);
    return null;
  }
}
