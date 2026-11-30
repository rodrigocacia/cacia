// Recria os monitoramentos da Judit com a URL de callback que leva o token.
//
// Os monitoramentos cadastrados antes de 30/11/2026 apontam para
// /webhooks/judit sem `?token=`. Como a Judit não envia cabeçalhos próprios,
// todas as chamadas deles são recusadas com 403 e os andamentos não chegam.
//
// Para cada processo monitorado: cria o monitoramento novo, grava o novo
// tracking_id e só então cancela o antigo — assim nenhum processo fica sem
// monitoramento no meio do caminho. Consome chamadas da API da Judit.
//
// Uso (a partir de apps/api):
//   DATABASE_URL=... JUDIT_API_KEY=... APP_WEBHOOK_URL=... CACIA_TOOL_API_KEY=... \
//     node scripts/recriar-monitoramentos-judit.mjs            # só lista
//   ... node scripts/recriar-monitoramentos-judit.mjs --executar
import { prisma } from '@cacia/database';

const executar = process.argv.includes('--executar');

function exigir(nome) {
  const valor = process.env[nome];
  if (!valor) {
    console.error(`Variável ${nome} ausente`);
    process.exit(1);
  }
  return valor;
}

const apiUrl = process.env.JUDIT_API_URL ?? 'https://requests.prod.judit.io';
const apiKey = exigir('JUDIT_API_KEY');
const callback = `${exigir('APP_WEBHOOK_URL')}/webhooks/judit?token=${encodeURIComponent(
  exigir('CACIA_TOOL_API_KEY'),
)}`;

async function judit(metodo, caminho, corpo) {
  const resposta = await fetch(`${apiUrl}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!resposta.ok) {
    throw new Error(
      `${metodo} ${caminho} -> ${resposta.status} ${await resposta.text().catch(() => '')}`,
    );
  }
  return resposta.status === 204 ? undefined : resposta.json();
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const processos = await prisma.process.findMany({
  where: { deletedAt: null, juditTrackingId: { not: null } },
  select: { id: true, number: true, juditTrackingId: true },
  orderBy: { createdAt: 'asc' },
});

console.log(
  `${processos.length} monitoramento(s) a recriar${executar ? '' : ' (simulação — use --executar)'}`,
);

let ok = 0;
const falhas = [];

for (const p of processos) {
  if (!executar) {
    console.log(`  ${p.number}  tracking ${p.juditTrackingId}`);
    continue;
  }

  try {
    const novo = await judit('POST', '/tracking', {
      recurrence: 1,
      search: { search_type: 'lawsuit_cnj', search_key: p.number },
      callback_url: callback,
    });

    await prisma.process.update({
      where: { id: p.id },
      data: { juditTrackingId: novo.tracking_id },
    });

    try {
      await judit('DELETE', `/tracking/${p.juditTrackingId}`);
    } catch (erro) {
      // O novo já está valendo; o antigo só segue recusado com 403.
      console.warn(`  ${p.number}: novo ativo, mas o antigo não foi cancelado: ${erro.message}`);
    }

    ok += 1;
    console.log(`  ${p.number}: ${p.juditTrackingId} -> ${novo.tracking_id}`);
  } catch (erro) {
    falhas.push(p.number);
    console.error(`  ${p.number}: FALHOU — ${erro.message}`);
  }

  await espera(500); // não estourar o limite de requisições da Judit
}

if (executar) {
  console.log(`\nRecriados: ${ok}. Falhas: ${falhas.length}${falhas.length ? ` (${falhas.join(', ')})` : ''}`);
}

await prisma.$disconnect();
