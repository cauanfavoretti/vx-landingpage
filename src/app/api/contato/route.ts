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
 * Recebe o formulário de contato da LP: cria/atualiza o contato no GHL,
 * grava a mensagem como nota do contato e abre a oportunidade no funil.
 */

const MENSAGEM_MIN = 10;
const MENSAGEM_MAX = 2000;

type Payload = {
  eventId?: unknown;
  nome?: unknown;
  sobrenome?: unknown;
  email?: unknown;
  telefone?: unknown;
  mensagem?: unknown;
  /** Honeypot: campo invisível que só robôs preenchem. */
  site?: unknown;
};

const erro = (error: string, status: number) =>
  NextResponse.json({ ok: false, error }, { status });

export async function POST(request: Request) {
  let body: Payload;
  try {
    body = await request.json();
  } catch {
    return erro("Requisição inválida.", 400);
  }
  if (!body || typeof body !== "object") return erro("Requisição inválida.", 400);

  // Robô preencheu o campo invisível: finge sucesso e descarta.
  if (str(body.site)) return NextResponse.json({ ok: true });

  const eventId = str(body.eventId);
  const nome = str(body.nome);
  const sobrenome = str(body.sobrenome);
  const email = str(body.email);
  const telefone = str(body.telefone);
  const mensagem = str(body.mensagem);

  const errors: string[] = [];
  if (!isUuidV4(eventId)) errors.push("Atualize a página e envie novamente.");
  if (nome.length < 2) errors.push("Informe seu nome.");
  if (sobrenome.length < 2) errors.push("Informe seu sobrenome.");
  if (!isEmail(email)) errors.push("Informe um e-mail válido.");
  const phone = toE164BR(telefone);
  if (!phone) errors.push("Informe um telefone válido com DDD.");
  if (mensagem.length < MENSAGEM_MIN) {
    errors.push(`Escreva uma mensagem com pelo menos ${MENSAGEM_MIN} caracteres.`);
  }
  if (mensagem.length > MENSAGEM_MAX) {
    errors.push(`A mensagem pode ter no máximo ${MENSAGEM_MAX} caracteres.`);
  }
  if (errors.length) return erro(errors.join(" "), 422);

  const nomeCompleto = `${nome} ${sobrenome}`;
  const token = process.env.GHL_API_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;

  if (!token || !locationId) {
    // Rodando local sem .env.local: simula o envio para dar para testar a tela.
    if (process.env.NODE_ENV === "development") {
      console.log("[contato] GHL não configurado — modo local, nada foi enviado:", {
        nome: nomeCompleto,
        email,
        telefone: phone,
        mensagem,
      });
      return NextResponse.json({ ok: true, simulado: true });
    }
    console.error("[contato] GHL_API_TOKEN ou GHL_LOCATION_ID ausente no ambiente");
    return erro("Envio indisponível no momento. Tente novamente mais tarde.", 500);
  }

  try {
    // upsert: se o e-mail/telefone já existe, atualiza em vez de duplicar.
    const res = await fetch(`${GHL_API}/contacts/upsert`, {
      method: "POST",
      headers: ghlHeaders(token),
      body: JSON.stringify({
        locationId,
        firstName: nome,
        lastName: sobrenome,
        name: nomeCompleto,
        email,
        phone,
        source: "Landing Page VX",
        tags: ["landing-page-vx", "formulario-contato"],
      }),
    });

    const text = await res.text();
    if (!res.ok) {
      console.error(`[contato] GHL respondeu ${res.status}: ${text.slice(0, 500)}`);
      return erro("Não conseguimos enviar sua mensagem. Tente novamente.", 502);
    }

    let contactId: string | undefined;
    try {
      const json = JSON.parse(text);
      contactId = json?.contact?.id ?? json?.id;
    } catch {
      // resposta sem JSON não invalida o sucesso
    }
    console.log(`[contato] contato registrado no GHL${contactId ? ` (${contactId})` : ""}`);

    // O contato já está salvo. Falhas daqui em diante só são registradas
    // no servidor: o visitante não precisa reenviar.
    if (contactId) {
      try {
        const nota = await fetch(`${GHL_API}/contacts/${contactId}/notes`, {
          method: "POST",
          headers: ghlHeaders(token),
          body: JSON.stringify({
            body: `Mensagem enviada pelo formulário de contato do site:\n\n${mensagem}`,
          }),
        });
        if (!nota.ok) {
          const detalhe = await nota.text();
          console.error(
            `[contato] falha ao gravar a mensagem como nota (${nota.status}): ${detalhe.slice(0, 500)}`,
          );
        }
      } catch (err) {
        console.error("[contato] erro de rede ao gravar a nota:", err);
      }

      const opportunity = await createOpportunity(
        token,
        locationId,
        contactId,
        nomeCompleto,
        "",
      );
      if (opportunity === "existing") {
        console.log("[contato] contato já possuía oportunidade aberta no funil");
      } else if (opportunity) {
        console.log(`[contato] oportunidade criada (${opportunity})`);
      }
    }

    await enviarLeadMeta(request, {
      nome: nomeCompleto,
      email,
      whatsapp: phone,
      eventId,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[contato] falha de rede ao chamar o GHL:", err);
    return erro("Não conseguimos enviar sua mensagem. Tente novamente.", 502);
  }
}
