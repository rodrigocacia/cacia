import { describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { ProxyScope } from '@cacia/database';
import { ConnectionsService } from './connections.service';
import type { PrismaService } from '@/infra/prisma/prisma.service';
import type { EvomiService } from '@/integrations/evomi/evomi.service';
import type { WahaService } from '@/integrations/waha/waha.service';

/**
 * O achado crítico do diagnóstico: no sistema anterior a sessão de WhatsApp
 * nascia SEM proxy residencial. A integração com a Evomi existia e funcionava,
 * mas só era acionada se um operador configurasse manualmente no painel — o que
 * quase nunca acontecia. Todo número novo operava pelo IP do datacenter, que é
 * exatamente o cenário de bloqueio pela Meta que o proxy evita.
 */

const ESCRITORIO = 'aaaaaaaa-0000-0000-0000-000000000001';

const PROXY_RESOLVIDO = {
  server: 'proxy.evomi.com:1000',
  username: 'usuario',
  password: 'senha_country-BR_region-sao.paulo',
  scope: ProxyScope.STATE,
  country: 'BR',
  state: 'São Paulo',
  city: undefined,
};

const CONEXAO = {
  id: 'conexao-1',
  wahaSession: 'sessao-1',
  wahaApiHost: 'https://waha.local',
  wahaApiKey: 'chave',
  proxyState: null,
  proxyCity: null,
};

const naoEncontrada = () => new HttpException('Not Found', 404);

function montar(opcoes: {
  evomiConfigurado?: boolean;
  evomiFalha?: boolean;
  enderecoEscritorio?: { state: string; city: string } | null;
  /** Conexão já cadastrada no escritório; ausente = escritório sem conexão */
  conexao?: typeof CONEXAO | null;
  /** Status da sessão no provedor; ausente = sessão não existe (404) */
  estadoSessao?: string | null;
}) {
  const criarSessao = vi
    .fn()
    .mockResolvedValue({ name: 's', status: 'STARTING' });
  const estado = opcoes.estadoSessao ?? null;
  const obterSessao =
    estado === null
      ? vi.fn().mockRejectedValue(naoEncontrada())
      : vi.fn().mockResolvedValue({ name: 'sessao-1', status: estado });
  const pararSessao = vi.fn().mockResolvedValue({});
  const iniciarSessao = vi.fn().mockResolvedValue({});
  const atualizarSessao = vi.fn().mockResolvedValue({});
  const obterQrCode = vi
    .fn()
    .mockResolvedValue({ mimetype: 'image/png', data: 'iVBORw0KGgo=' });
  const removerSessao = vi.fn().mockResolvedValue(undefined);
  const waha = {
    criarSessao,
    obterSessao,
    pararSessao,
    iniciarSessao,
    atualizarSessao,
    obterQrCode,
    removerSessao,
    configPadrao: () => ({ apiUrl: 'https://waha.local', apiKey: 'chave' }),
  } as unknown as WahaService;

  const resolverParaLocalizacao = opcoes.evomiFalha
    ? vi.fn().mockRejectedValue(new Error('sem saída disponível'))
    : vi.fn().mockResolvedValue(PROXY_RESOLVIDO);

  const evomi = {
    estaConfigurado: () => opcoes.evomiConfigurado ?? true,
    resolverParaLocalizacao,
  } as unknown as EvomiService;

  const create = vi.fn().mockResolvedValue({ id: 'conexao-1' });
  const findFirst = vi.fn().mockResolvedValue(opcoes.conexao ?? null);
  const deleteConexao = vi.fn();
  const prisma = {
    office: {
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        name: 'Escritório',
        addresses: opcoes.enderecoEscritorio ? [opcoes.enderecoEscritorio] : [],
      }),
      findUnique: vi.fn().mockResolvedValue({
        addresses: opcoes.enderecoEscritorio ? [opcoes.enderecoEscritorio] : [],
      }),
    },
    connection: {
      create,
      findMany: vi.fn(),
      findFirst,
      update: vi.fn(),
      delete: deleteConexao,
    },
  } as unknown as PrismaService;

  const config = {
    getOrThrow: () => 'https://api.cacia.ai',
  } as unknown as ConfigService;

  return {
    servico: new ConnectionsService(prisma, config, waha, evomi),
    criarSessao,
    resolverParaLocalizacao,
    create,
    obterSessao,
    pararSessao,
    iniciarSessao,
    atualizarSessao,
    obterQrCode,
    removerSessao,
    deleteConexao,
  };
}

function dadosGravados(create: ReturnType<typeof vi.fn>) {
  return (create.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
}

describe('ConnectionsService — proxy na criação da sessão', () => {
  it('passa o proxy JÁ no payload de criação da sessão', async () => {
    const { servico, criarSessao } = montar({});

    await servico.criar(ESCRITORIO, {});

    const [, opcoes] = criarSessao.mock.calls[0] as [
      string,
      { proxy?: { server: string; username: string; password: string } },
    ];

    expect(opcoes.proxy).toEqual({
      server: PROXY_RESOLVIDO.server,
      username: PROXY_RESOLVIDO.username,
      password: PROXY_RESOLVIDO.password,
    });
  });

  it('registra proxyAppliedAt, para a conexão não constar como pendente', async () => {
    const { servico, create } = montar({});

    await servico.criar(ESCRITORIO, {});

    const dados = dadosGravados(create);
    expect(dados.proxyAppliedAt).toBeInstanceOf(Date);
    expect(dados.proxyScope).toBe(ProxyScope.STATE);
  });

  it('usa o endereço do escritório quando a localização não é informada', async () => {
    // O número deve parecer estar onde o escritório está
    const { servico, resolverParaLocalizacao } = montar({
      enderecoEscritorio: { state: 'RJ', city: 'Niterói' },
    });

    await servico.criar(ESCRITORIO, {});

    expect(resolverParaLocalizacao).toHaveBeenCalledWith({
      state: 'RJ',
      city: 'Niterói',
    });
  });

  it('a localização informada tem prioridade sobre o endereço', async () => {
    const { servico, resolverParaLocalizacao } = montar({
      enderecoEscritorio: { state: 'RJ', city: 'Niterói' },
    });

    await servico.criar(ESCRITORIO, { proxyState: 'SP', proxyCity: 'Santos' });

    expect(resolverParaLocalizacao).toHaveBeenCalledWith({
      state: 'SP',
      city: 'Santos',
    });
  });

  describe('quando o proxy não pode ser aplicado', () => {
    it('ainda cria a sessão — escritório sem atendimento é pior', async () => {
      const { servico, criarSessao } = montar({ evomiFalha: true });

      await servico.criar(ESCRITORIO, {});

      expect(criarSessao).toHaveBeenCalledOnce();
      const [, opcoes] = criarSessao.mock.calls[0] as [
        string,
        { proxy?: unknown },
      ];
      expect(opcoes.proxy).toBeUndefined();
    });

    it('deixa proxyAppliedAt nulo, para a conexão aparecer como pendente', async () => {
      const { servico, create } = montar({ evomiFalha: true });

      await servico.criar(ESCRITORIO, {});

      expect(dadosGravados(create).proxyAppliedAt).toBeUndefined();
    });

    it('nem tenta resolver quando a Evomi não está configurada', async () => {
      const { servico, resolverParaLocalizacao } = montar({
        evomiConfigurado: false,
      });

      await servico.criar(ESCRITORIO, {});

      expect(resolverParaLocalizacao).not.toHaveBeenCalled();
    });
  });

  describe('listagem de conexões sem proxy', () => {
    it('filtra por proxyAppliedAt nulo dentro do escritório', async () => {
      const findMany = vi.fn().mockResolvedValue([]);
      const prisma = {
        connection: { findMany },
      } as unknown as PrismaService;

      const servico = new ConnectionsService(
        prisma,
        {} as ConfigService,
        {} as WahaService,
        {} as EvomiService,
      );

      await servico.listarSemProxy(ESCRITORIO);

      const where = (
        findMany.mock.calls[0]?.[0] as { where: Record<string, unknown> }
      ).where;
      expect(where.officeId).toBe(ESCRITORIO);
      expect(where.proxyAppliedAt).toBeNull();
    });
  });
});

describe('ConnectionsService — ciclo de vida da conexão', () => {
  it('cria a sessão parada: só inicia quando o usuário pede o QR', async () => {
    const { servico, criarSessao } = montar({});

    await servico.criar(ESCRITORIO, {});

    const [, opcoes] = criarSessao.mock.calls[0] as [
      string,
      { iniciar: boolean },
    ];
    expect(opcoes.iniciar).toBe(false);
  });

  it('dá à conexão o nome do escritório quando nenhum é informado', async () => {
    const { servico, create } = montar({});

    await servico.criar(ESCRITORIO, {});

    expect(dadosGravados(create).name).toBe('Escritório');
  });

  it('recusa criar uma segunda conexão no mesmo escritório', async () => {
    const { servico, criarSessao } = montar({ conexao: CONEXAO });

    await expect(servico.criar(ESCRITORIO, {})).rejects.toThrow(
      'já tem uma conexão',
    );
    expect(criarSessao).not.toHaveBeenCalled();
  });

  it('reaproveita a sessão que sobrou no provedor em vez de falhar', async () => {
    const { servico, criarSessao, atualizarSessao } = montar({
      estadoSessao: 'STOPPED',
    });

    await servico.criar(ESCRITORIO, {});

    expect(criarSessao).not.toHaveBeenCalled();
    expect(atualizarSessao).toHaveBeenCalledOnce();
  });

  describe('obterQrCode', () => {
    it('devolve o QR como data URL, no formato que a tela usa', async () => {
      const { servico } = montar({
        conexao: CONEXAO,
        estadoSessao: 'SCAN_QR_CODE',
      });

      const r = await servico.obterQrCode(ESCRITORIO, 'conexao-1');

      expect(r.data?.base64).toBe('data:image/png;base64,iVBORw0KGgo=');
    });

    it('reinicia a sessão que falhou antes de buscar o QR', async () => {
      const { servico, pararSessao, iniciarSessao } = montar({
        conexao: CONEXAO,
        estadoSessao: 'FAILED',
      });

      await servico.obterQrCode(ESCRITORIO, 'conexao-1');

      expect(pararSessao).toHaveBeenCalledOnce();
      expect(iniciarSessao).toHaveBeenCalledOnce();
    });

    it('não reinicia a sessão que já mostra um QR', async () => {
      const { servico, iniciarSessao } = montar({
        conexao: CONEXAO,
        estadoSessao: 'SCAN_QR_CODE',
      });

      await servico.obterQrCode(ESCRITORIO, 'conexao-1');

      expect(iniciarSessao).not.toHaveBeenCalled();
    });

    it('recria a sessão que sumiu do provedor', async () => {
      const { servico, criarSessao } = montar({ conexao: CONEXAO });

      await servico.obterQrCode(ESCRITORIO, 'conexao-1');

      const [nome, opcoes] = criarSessao.mock.calls[0] as [
        string,
        { iniciar: boolean },
      ];
      expect(nome).toBe('sessao-1');
      expect(opcoes.iniciar).toBe(true);
    });

    it('não pede QR quando o número já está conectado', async () => {
      const { servico, obterQrCode } = montar({
        conexao: CONEXAO,
        estadoSessao: 'WORKING',
      });

      const r = await servico.obterQrCode(ESCRITORIO, 'conexao-1');

      expect(r.status).toBe('WORKING');
      expect(obterQrCode).not.toHaveBeenCalled();
    });
  });

  describe('reconstruir', () => {
    it('regrava a configuração com o proxy novo e reinicia a sessão', async () => {
      const { servico, atualizarSessao, pararSessao, iniciarSessao } = montar({
        conexao: CONEXAO,
        estadoSessao: 'WORKING',
      });

      const r = await servico.reconstruir(ESCRITORIO, 'conexao-1', {
        state: 'SP',
        city: 'Caraguatatuba',
      });

      const [, opcoes] = atualizarSessao.mock.calls[0] as [
        string,
        { proxy?: { server: string }; webhook: { url: string } },
      ];
      expect(opcoes.proxy?.server).toBe(PROXY_RESOLVIDO.server);
      expect(opcoes.webhook.url).toContain(`office_id=${ESCRITORIO}`);
      expect(pararSessao).toHaveBeenCalledOnce();
      expect(iniciarSessao).toHaveBeenCalledOnce();
      expect(r.proxyApplied).toBe(true);
    });

    it('sem proxy novo, mantém o que a sessão já tinha', async () => {
      const { servico, obterSessao, atualizarSessao } = montar({
        conexao: CONEXAO,
        evomiFalha: true,
      });
      const antigo = { server: 'antigo:1', username: 'u', password: 'p' };
      obterSessao.mockResolvedValue({
        name: 'sessao-1',
        status: 'WORKING',
        config: { proxy: antigo },
      });

      const r = await servico.reconstruir(ESCRITORIO, 'conexao-1', {});

      const [, opcoes] = atualizarSessao.mock.calls[0] as [
        string,
        { proxy?: unknown },
      ];
      expect(opcoes.proxy).toEqual(antigo);
      expect(r.proxyKept).toBe(true);
    });
  });

  describe('excluir', () => {
    it('mantém a conexão quando o provedor não confirma a remoção', async () => {
      const { servico, removerSessao, deleteConexao } = montar({
        conexao: CONEXAO,
        estadoSessao: 'WORKING',
      });
      removerSessao.mockRejectedValue(new HttpException('erro', 500));

      await expect(servico.excluir(ESCRITORIO, 'conexao-1')).rejects.toThrow(
        'continua aqui',
      );
      expect(deleteConexao).not.toHaveBeenCalled();
    });

    it('apaga do banco quando a sessão já não existe no provedor', async () => {
      const { servico, removerSessao, deleteConexao } = montar({
        conexao: CONEXAO,
      });
      removerSessao.mockRejectedValue(naoEncontrada());

      await servico.excluir(ESCRITORIO, 'conexao-1');

      expect(deleteConexao).toHaveBeenCalledOnce();
    });
  });
});
