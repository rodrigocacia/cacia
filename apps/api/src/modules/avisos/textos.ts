import { digitosDe } from '@/modules/leads/remotejid';

/**
 * Os textos dos avisos.
 *
 * Separados do serviço para que dê para ler (e testar) a mensagem sem montar
 * fila nem banco. Formatação do WhatsApp: *negrito*.
 */

const FUSO = 'America/Sao_Paulo';

export function quando(data: Date): string {
  return data.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: FUSO,
  });
}

/** Número legível a partir do remotejid: "5511999990000@c.us" → "+55 11 99999-0000". */
export function telefone(remotejid: string | null | undefined): string {
  if (!remotejid) return 'não informado';

  const d = digitosDe(remotejid);

  if (d.length === 13 && d.startsWith('55')) {
    return `+55 ${d.slice(2, 4)} ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  if (d.length === 12 && d.startsWith('55')) {
    return `+55 ${d.slice(2, 4)} ${d.slice(4, 8)}-${d.slice(8)}`;
  }

  return d ? `+${d}` : 'não informado';
}

/**
 * Primeiro nome, para o cumprimento.
 *
 * O lead nasce com o número no lugar do nome quando o WhatsApp não manda um;
 * cumprimentar "Olá, 5511999990000" é pior que não usar nome nenhum.
 */
export function primeiroNome(nome: string | null | undefined): string | null {
  const primeiro = nome?.trim().split(/\s+/)[0];
  if (!primeiro || /^\+?\d/.test(primeiro)) return null;
  return primeiro;
}

function ola(nome: string | null | undefined): string {
  const primeiro = primeiroNome(nome);
  return primeiro ? `Olá, ${primeiro}!` : 'Olá!';
}

function rotuloDoContato(tipo: 'lead' | 'cliente'): string {
  return tipo === 'cliente' ? 'Cliente' : 'Lead';
}

// ─── Para a equipe ──────────────────────────────────────────────────────────

export const paraEquipe = {
  novoLead(p: { nome: string; remotejid: string }) {
    return [
      '🆕 *Novo lead no WhatsApp*',
      '',
      `👤 ${p.nome}`,
      `📱 ${telefone(p.remotejid)}`,
      '',
      'O assistente já está fazendo o atendimento.',
    ].join('\n');
  },

  atendimentoHumano(p: {
    nome: string;
    remotejid: string | null;
    tipo: 'lead' | 'cliente';
    motivo: string;
  }) {
    return [
      '🙋 *Pedido de atendimento humano*',
      '',
      `👤 ${p.nome} (${rotuloDoContato(p.tipo)})`,
      `📱 ${telefone(p.remotejid)}`,
      `📝 ${p.motivo}`,
      '',
      'A IA pausou esta conversa e aguarda alguém do escritório.',
    ].join('\n');
  },

  novoCliente(p: { nome: string; remotejid: string | null }) {
    return [
      '🤝 *Novo cliente cadastrado*',
      '',
      `👤 ${p.nome}`,
      `📱 ${telefone(p.remotejid)}`,
    ].join('\n');
  },

  feedback(p: { nome: string; tipo: 'lead' | 'cliente'; texto: string }) {
    return [
      `💬 *Novo feedback de ${p.tipo}*`,
      '',
      `👤 ${p.nome}`,
      `📝 ${p.texto}`,
    ].join('\n');
  },

  arquivoRecebido(p: {
    nome: string;
    remotejid: string;
    tipo: 'lead' | 'cliente';
    arquivo: string;
  }) {
    return [
      '📎 *Arquivo recebido pelo WhatsApp*',
      '',
      `👤 ${p.nome} (${rotuloDoContato(p.tipo)})`,
      `📱 ${telefone(p.remotejid)}`,
      `📄 ${p.arquivo}`,
    ].join('\n');
  },

  novoCompromisso(p: {
    titulo: string;
    inicio: Date;
    contato: string | null;
  }) {
    return [
      '📅 *Novo compromisso na agenda*',
      '',
      `📌 ${p.titulo}`,
      `🕒 ${quando(p.inicio)}`,
      ...(p.contato ? [`👤 ${p.contato}`] : []),
    ].join('\n');
  },

  andamentos(p: { numero: string; cliente: string; quantidade: number }) {
    return [
      '⚖️ *Novidade em processo*',
      '',
      `📁 ${p.numero}`,
      `👤 ${p.cliente}`,
      `🔔 ${p.quantidade} novo(s) andamento(s)`,
    ].join('\n');
  },
};

// ─── Para o lead/cliente ───────────────────────────────────────────────────

export const paraContato = {
  compromissoAgendado(p: {
    nome: string;
    escritorio: string;
    titulo: string;
    inicio: Date;
  }) {
    return [
      `${ola(p.nome)} Seu compromisso com ${p.escritorio} está agendado. 📅`,
      '',
      `📌 *${p.titulo}*`,
      `🕒 ${quando(p.inicio)}`,
      '',
      'Se precisar remarcar, é só responder esta mensagem.',
    ].join('\n');
  },

  compromissoRemarcado(p: { nome: string; titulo: string; inicio: Date }) {
    return [
      `${ola(p.nome)} Seu compromisso foi remarcado. 🔄`,
      '',
      `📌 *${p.titulo}*`,
      `🕒 Novo horário: ${quando(p.inicio)}`,
    ].join('\n');
  },

  compromissoCancelado(p: { nome: string; titulo: string; inicio: Date }) {
    return [
      `${ola(p.nome)} O compromisso *${p.titulo}* de ${quando(p.inicio)} foi cancelado.`,
      '',
      'Se quiser marcar outro horário, é só responder esta mensagem.',
    ].join('\n');
  },

  movimentacaoNoProcesso(p: { nome: string; numero: string }) {
    return [
      `${ola(p.nome)} Houve uma nova movimentação no seu processo nº ${p.numero}. ⚖️`,
      '',
      'Se quiser saber mais, é só responder esta mensagem.',
    ].join('\n');
  },
};

/** Lembrete: o mesmo texto para o contato e para quem criou o compromisso. */
export function textoDoLembrete(lembrete: {
  title: string;
  description: string | null;
  event: { title: string; startTime: Date } | null;
}): string {
  const linhas = [`🔔 *${lembrete.title}*`];

  if (lembrete.event) linhas.push(`\n📅 ${quando(lembrete.event.startTime)}`);
  if (lembrete.description) linhas.push(`\n${lembrete.description}`);

  return linhas.join('\n');
}
