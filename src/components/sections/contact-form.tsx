"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Check, Loader2, Send, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useReveal } from "@/hooks/use-reveal";

const ENDPOINT = "/api/contato";
const MENSAGEM_MAX = 2000;

const STEPS = [
  "Você envia sua mensagem",
  "Nossa equipe analisa o seu cenário",
  "Retornamos pelo telefone ou e-mail informado",
];

type FormData = {
  nome: string;
  sobrenome: string;
  email: string;
  telefone: string;
  mensagem: string;
  site: string;
};

const EMPTY: FormData = {
  nome: "",
  sobrenome: "",
  email: "",
  telefone: "",
  mensagem: "",
  site: "",
};

/** Formata enquanto digita: (92) 99999-9999 ou (92) 3333-4444. */
function maskPhone(value: string) {
  let d = value.replace(/\D/g, "");
  // Autopreenchimento do navegador costuma trazer o +55 na frente.
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function ContactForm() {
  const ref = useReveal<HTMLElement>({ stagger: 0.09 });
  const [data, setData] = useState<FormData>(EMPTY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const sendingRef = useRef(false);

  const set =
    (k: keyof FormData) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = k === "telefone" ? maskPhone(e.target.value) : e.target.value;
      setData((d) => ({ ...d, [k]: value }));
    };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError("");

    try {
      const eventId = crypto.randomUUID();
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, eventId }),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.ok) {
        setError(
          json?.error ??
            "Não conseguimos enviar sua mensagem. Tente novamente em instantes.",
        );
        return;
      }
      // No modo local nada vai para o GHL, então também não conta conversão.
      if (!json.simulado) {
        try {
          (window as Window & { fbq?: (...args: unknown[]) => void }).fbq?.(
            "track", "Lead", {}, { eventID: eventId },
          );
        } catch {
          // Falha de rastreamento nunca pode esconder um envio que deu certo.
        }
      }
      setSentTo(data.nome);
      setData(EMPTY);
    } catch {
      setError("Falha de conexão. Verifique sua internet e tente novamente.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  return (
    <section
      ref={ref}
      id="contato"
      className="relative overflow-hidden py-24 lg:py-32"
    >
      <div className="pointer-events-none absolute top-10 right-[-10%] size-[520px] rounded-full bg-orange-vx-600/18 blur-[140px]" />
      <div className="pointer-events-none absolute bottom-0 left-[-8%] size-[420px] rounded-full bg-orange-vx-500/12 blur-[130px]" />

      <div className="wrap grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div className="lg:pt-6">
          <div className="reveal">
            <Badge tone="orange">
              <span className="size-1.5 rounded-full bg-current" />
              Contato
            </Badge>
          </div>
          <h2 className="reveal mt-6 text-[clamp(30px,3.8vw,48px)]">
            Vamos conversar sobre{" "}
            <span className="text-gradient-vx">suas vendas.</span>
          </h2>
          <p className="reveal mt-6 max-w-[460px] text-[17px] leading-relaxed text-mist-300">
            Conte em poucas linhas o momento do seu time comercial e o que
            você quer destravar. Respondemos em até 24 horas úteis.
          </p>

          <ol className="reveal mt-9 flex flex-col gap-3.5">
            {STEPS.map((step, i) => (
              <li key={step} className="flex items-center gap-3 text-[15.5px] text-mist-300">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-orange-vx-500/15 font-mono text-[12px] text-orange-vx-400">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <div className="reveal glass-card rounded-[22px] p-7 shadow-[0_40px_100px_-50px_rgba(0,0,0,0.9)] sm:p-9">
          <AnimatePresence mode="wait" initial={false}>
            {sentTo ? (
              <motion.div
                key="sucesso"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
                role="status"
                className="flex min-h-[420px] flex-col items-center justify-center text-center"
              >
                <span className="grid size-20 place-items-center rounded-full border-2 border-orange-vx-500/60 bg-orange-vx-500/10 shadow-[0_0_60px_-10px_rgba(255,107,26,0.8)]">
                  <Check className="size-9 text-orange-vx-400" strokeWidth={2.5} />
                </span>
                <h3 className="mt-7 text-[26px] text-white">Mensagem enviada!</h3>
                <p className="mt-3 max-w-[340px] text-[15.5px] leading-relaxed text-mist-300">
                  Obrigado, {sentTo}. Retornamos em até 24 horas úteis.
                </p>
                <Button
                  variant="ghost"
                  className="mt-7"
                  onClick={() => setSentTo("")}
                >
                  Enviar outra mensagem
                </Button>
              </motion.div>
            ) : (
              <motion.div
                key="form"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.3 }}
              >
                <h3 className="text-[24px] text-white">Envie sua mensagem</h3>
                <p className="mt-2 text-[14.5px] text-mist-500">
                  Todos os campos são obrigatórios.
                </p>

                <form onSubmit={handleSubmit} className="mt-7 flex flex-col gap-5">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="contato-nome">Nome</Label>
                      <Input
                        id="contato-nome"
                        required
                        minLength={2}
                        value={data.nome}
                        onChange={set("nome")}
                        placeholder="Seu nome"
                        autoComplete="given-name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="contato-sobrenome">Sobrenome</Label>
                      <Input
                        id="contato-sobrenome"
                        required
                        minLength={2}
                        value={data.sobrenome}
                        onChange={set("sobrenome")}
                        placeholder="Seu sobrenome"
                        autoComplete="family-name"
                      />
                    </div>
                  </div>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="contato-email">E-mail</Label>
                      <Input
                        id="contato-email"
                        type="email"
                        required
                        value={data.email}
                        onChange={set("email")}
                        placeholder="voce@empresa.com"
                        autoComplete="email"
                      />
                    </div>
                    <div>
                      <Label htmlFor="contato-telefone">Telefone</Label>
                      <Input
                        id="contato-telefone"
                        type="tel"
                        inputMode="tel"
                        required
                        pattern="\(\d{2}\) \d{4,5}-\d{4}"
                        title="Telefone com DDD, ex.: (92) 99999-9999"
                        value={data.telefone}
                        onChange={set("telefone")}
                        placeholder="(92) 99999-9999"
                        autoComplete="tel"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between">
                      <Label htmlFor="contato-mensagem">Mensagem</Label>
                      <span className="mb-2 font-mono text-[11px] text-mist-600">
                        {data.mensagem.length}/{MENSAGEM_MAX}
                      </span>
                    </div>
                    <Textarea
                      id="contato-mensagem"
                      required
                      minLength={10}
                      maxLength={MENSAGEM_MAX}
                      rows={5}
                      value={data.mensagem}
                      onChange={set("mensagem")}
                      placeholder="Como podemos ajudar o seu comercial?"
                      data-lenis-prevent
                    />
                  </div>

                  {/* Honeypot: invisível para pessoas, robôs costumam preencher. */}
                  <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                    <label htmlFor="contato-site">Site</label>
                    <input
                      id="contato-site"
                      tabIndex={-1}
                      autoComplete="off"
                      value={data.site}
                      onChange={set("site")}
                    />
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-[14px] leading-snug text-red-200"
                    >
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      {error}
                    </p>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    disabled={sending}
                    className="mt-1 w-full"
                  >
                    {sending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Enviando…
                      </>
                    ) : (
                      <>
                        Enviar mensagem
                        <Send className="size-4" />
                      </>
                    )}
                  </Button>

                  <p className="flex items-center justify-center gap-2 font-mono text-[11px] tracking-[0.1em] text-mist-600 uppercase">
                    <ShieldCheck className="size-3.5" />
                    Seus dados estão seguros
                  </p>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
