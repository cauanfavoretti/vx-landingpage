import { NextResponse } from "next/server";
import { enviarLeadMeta } from "@/lib/meta-capi";
import {
  GHL_API,
  createOpportunity,
  ghlHeaders,
  isEmail,
  isUuidV4,
  str,
  toE164BR,
} from "@/lib/ghl";

export const runtime = "nodejs";

/**
 * Recebe o formulário da LP e cria/atualiza o contato no GHL.
 *
 * Roda apenas no servidor: o token nunca chega ao browser e não há
 * requisição cross-origin no cliente (portanto, sem problema de CORS).
 */

/** Campo de texto livre "Qual a média de faturamento mensal da sua empresa?" */
const CF_FATURAMENTO = "8iwrZAOctIMCP7NS0QHu";

type Payload = {
  eventId?: unknown;
  nome?: unknown;
  email?: unknown;
  whatsapp?: unknown;
  empresa?: unknown;
  faturamento?: unknown;
};

export async function POST(request: Request) {
  const token = process.env.GHL_API_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!token || !locationId) {
    console.error("[lead] GHL_API_TOKEN ou GHL_LOCATION_ID ausente no ambiente");
    return NextResponse.json(
      { ok: false, error: "Integração indisponível no momento." },
      { status: 500 },
    );
  }

  let body: Payload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Requisição inválida." },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "Requisição inválida." }, { status: 400 });
  }

  const eventId = str(body.eventId);
  const nome = str(body.nome);
  const email = str(body.email);
  const whatsapp = str(body.whatsapp);
  const empresa = str(body.empresa);
  const faturamento = str(body.faturamento);

  const errors: string[] = [];
  if (!isUuidV4(eventId)) {
    errors.push("Atualize a página e envie novamente.");
  }
  if (nome.length < 2) errors.push("Informe seu nome completo.");
  if (!isEmail(email)) errors.push("Informe um e-mail válido.");
  const phone = toE164BR(whatsapp);
  if (!phone) errors.push("Informe um WhatsApp válido com DDD.");

  if (errors.length) {
    return NextResponse.json(
      { ok: false, error: errors.join(" ") },
      { status: 422 },
    );
  }

  const [firstName, ...rest] = nome.split(/\s+/);

  const contact: Record<string, unknown> = {
    locationId,
    firstName,
    lastName: rest.join(" "),
    name: nome,
    email,
    phone,
    source: "Landing Page VX",
    tags: ["landing-page-vx", "diagnostico-gratuito"],
  };

  if (empresa) contact.companyName = empresa;
  if (faturamento) {
    // Tag facilita segmentação; o campo guarda o texto exato escolhido.
    (contact.tags as string[]).push(`faturamento: ${faturamento}`);
    contact.customFields = [{ id: CF_FATURAMENTO, field_value: faturamento }];
  }

  try {
    // upsert: se o e-mail/telefone já existe, atualiza em vez de duplicar.
    const res = await fetch(`${GHL_API}/contacts/upsert`, {
      method: "POST",
      headers: ghlHeaders(token),
      body: JSON.stringify(contact),
    });

    const text = await res.text();

    if (!res.ok) {
      // Loga o detalhe no servidor; o visitante recebe mensagem genérica.
      console.error(`[lead] GHL respondeu ${res.status}: ${text.slice(0, 500)}`);
      return NextResponse.json(
        { ok: false, error: "Não conseguimos registrar seus dados. Tente novamente." },
        { status: 502 },
      );
    }

    let contactId: string | undefined;
    try {
      const json = JSON.parse(text);
      contactId = json?.contact?.id ?? json?.id;
    } catch {
      // resposta sem JSON não invalida o sucesso
    }

    console.log(`[lead] contato registrado no GHL${contactId ? ` (${contactId})` : ""}`);

    // O contato já está salvo. Se a oportunidade falhar, o lead não se perde:
    // registramos o erro no servidor e seguimos o fluxo do visitante.
    let opportunity: string | "existing" | null = null;
    if (contactId) {
      opportunity = await createOpportunity(
        token,
        locationId,
        contactId,
        nome,
        empresa,
      );
      if (opportunity === "existing") {
        console.log("[lead] contato já possuía oportunidade aberta no funil");
      } else if (opportunity) {
        console.log(`[lead] oportunidade criada (${opportunity})`);
      }
    }

    await enviarLeadMeta(request, { nome, email, whatsapp: phone, eventId });

    return NextResponse.json({ ok: true, contactId, opportunity });
  } catch (err) {
    console.error("[lead] falha de rede ao chamar o GHL:", err);
    return NextResponse.json(
      { ok: false, error: "Não conseguimos registrar seus dados. Tente novamente." },
      { status: 502 },
    );
  }
}
