import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectionStatus,
  ConnectionType,
  WahaSessionStatus,
  WhatsappProvider,
} from '@cacia/database';
import { PrismaService } from '@/infra/prisma/prisma.service';
import {
  EvomiService,
  type ProxyResolvido,
} from '@/integrations/evomi/evomi.service';
import {
  WahaService,
  type ConfigWaha,
  type ProxyWaha,
  type SessaoWaha,
} from '@/integrations/waha/waha.service';
import type {
  CodigoDePareamentoDto,
  CriarConexaoDto,
  ReconstruirConexaoDto,
  RenomearConexaoDto,
} from './dto/connection.dto';

const CAMPOS = {
  id: true,
  name: true,
  type: true,
  provider: true,
  status: true,
  fallbackEnabled: true,
  wahaSession: true,
  wahaState: true,
  wahaPhone: true,
  wahaProfileName: true,
  wahaProfilePictureUrl: true,
  evolutionApiInstance: true,
  evolutionState: true,
  evolutionPhone: true,
  proxyCountry: true,
  proxyState: true,
  proxyCity: true,
  proxyScope: true,
  proxyAppliedAt: true,
  createdAt: true,
} as const;

/**
 * `message.any` no lugar de `message`: além do que chega, avisa o que SAI do
 * número, inclusive o que o advogado digita no próprio celular. Sem isso a
 * tela de conversas mostraria só metade do diálogo. `message.ack` traz a
 * entrega e a leitura.
 */
export const EVENTOS_DO_WEBHOOK = [
  'message.any',
  'message.ack',
  'session.status',
];

/**
 * Situação da sessão no Provedor 1, consultada na hora. Além dos estados do
 * WAHA, ORPHANED (a sessão sumiu do provedor) e UNREACHABLE (o provedor não
 * respondeu) — os dois têm saída na tela, em vez de um erro genérico.
 */
export type EstadoAoVivo = WahaSessionStatus | 'ORPHANED' | 'UNREACHABLE';

interface ConsultaSessao {
  estado: EstadoAoVivo;
  sessao: SessaoWaha | null;
}

interface ConexaoComCredenciais {
  id: string;
  wahaSession: string;
  wahaApiHost: string;
  wahaApiKey: string;
  proxyState: string | null;
  proxyCity: string | null;
}

/** Espera entre tentativas de buscar o QR: ~20 s no total. */
const ESPERAS_DO_QR_MS = [1000, 1500, 2000, 2500, 3000, 3000, 3500, 3500];

const esperar = (ms: number) =>
  new Promise((resolver) => setTimeout(resolver, ms));

function ehErroHttp(erro: unknown, status: number): boolean {
  return erro instanceof HttpException && erro.getStatus() === status;
}

@Injectable()
export class ConnectionsService {
  private readonly logger = new Logger(ConnectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly waha: WahaService,
    private readonly evomi: EvomiService,
  ) {}

  listar(officeId: string) {
    return this.prisma.connection.findMany({
      where: { officeId, deletedAt: null },
      select: CAMPOS,
      orderBy: { createdAt: 'asc' },
    });
  }

  async detalhar(officeId: string, id: string) {
    const conexao = await this.prisma.connection.findFirst({
      where: { id, officeId, deletedAt: null },
      select: CAMPOS,
    });

    if (!conexao) throw new NotFoundException('Conexão não encontrada');

    return conexao;
  }

  /**
   * Cria a conexão de WhatsApp com proxy residencial JÁ APLICADO.
   *
   * Esta é a correção do achado crítico do diagnóstico. No sistema anterior a
   * sessão nascia sem proxy — a integração com a Evomi existia, funcionava e
   * era boa, mas só entrava se um operador abrisse o painel e configurasse
   * manualmente naquela conexão. Na prática, quase nunca acontecia, e todo
   * número novo operava pelo IP do datacenter: exatamente o cenário de bloqueio
   * pela Meta que o proxy existe para evitar.
   *
   * Agora o proxy é resolvido antes de criar a sessão e vai junto no payload.
   * Se a Evomi estiver indisponível, a sessão é criada mesmo assim e o fato
   * fica registrado — melhor um número operando sem proxy do que um escritório
   * sem atendimento —, mas `proxyAppliedAt` fica nulo e a conexão aparece na
   * listagem de pendências.
   *
   * A sessão nasce PARADA e só inicia quando o usuário pede o QR: iniciada
   * sem ninguém ler o QR, ela expira e fica em FAILED.
   */
  async criar(officeId: string, dto: CriarConexaoDto) {
    const existente = await this.prisma.connection.findFirst({
      where: { officeId, deletedAt: null },
      select: { id: true },
    });

    if (existente) {
      throw new ConflictException(
        'Este escritório já tem uma conexão de WhatsApp. Use a que já existe ou exclua antes de criar outra.',
      );
    }

    const escritorio = await this.prisma.office.findUniqueOrThrow({
      where: { id: officeId },
      select: {
        name: true,
        addresses: { select: { state: true, city: true }, take: 1 },
      },
    });

    const nomeSessao = this.nomeDaSessao(officeId);
    const endereco = escritorio.addresses[0];

    const proxy = await this.resolverProxy({
      state: dto.proxyState ?? endereco?.state ?? undefined,
      city: dto.proxyCity ?? endereco?.city ?? undefined,
    });

    const credenciais = this.waha.configPadrao();
    const opcoes = {
      webhook: this.webhook(officeId),
      proxy: proxy ? this.paraProxyWaha(proxy) : undefined,
    };

    // Uma sessão com o mesmo nome pode ter sobrado de uma conexão excluída
    // quando o provedor estava fora; nesse caso ela é reaproveitada.
    const sobra = await this.consultarSessao(nomeSessao, credenciais);

    if (sobra.estado === 'UNREACHABLE') throw this.provedorForaDoAr();

    if (sobra.sessao) {
      await this.waha.atualizarSessao(nomeSessao, opcoes, credenciais);
    } else {
      await this.waha.criarSessao(
        nomeSessao,
        { ...opcoes, iniciar: false },
        credenciais,
      );
    }

    return this.prisma.connection.create({
      data: {
        officeId,
        name: dto.name?.trim() || escritorio.name,
        type: ConnectionType.WHATSAPP,
        provider: WhatsappProvider.WAHA,
        status: ConnectionStatus.PENDING,
        fallbackEnabled: dto.fallbackEnabled ?? true,
        wahaSession: nomeSessao,
        wahaState: WahaSessionStatus.STOPPED,
        wahaApiHost: credenciais.apiUrl,
        wahaApiKey: credenciais.apiKey,
        ...(proxy && this.camposDoProxy(proxy)),
      },
      select: CAMPOS,
    });
  }

  async renomear(officeId: string, id: string, dto: RenomearConexaoDto) {
    await this.buscarComCredenciais(officeId, id);

    return this.prisma.connection.update({
      where: { id },
      data: { name: dto.name.trim() },
      select: CAMPOS,
    });
  }

  /**
   * Situação da sessão consultada no provedor, não no banco.
   *
   * O banco depende do webhook; se um evento se perde, a tela mostraria um
   * estado velho. Aproveita a consulta para corrigir o banco.
   */
  async status(officeId: string, id: string) {
    const conexao = await this.buscarComCredenciais(officeId, id);
    const consulta = await this.consultarSessao(
      conexao.wahaSession,
      this.credenciais(conexao),
    );

    if (consulta.sessao) {
      await this.sincronizar(conexao.id, consulta.sessao);
    }

    return {
      state: consulta.estado,
      proxyConfigured: consulta.sessao
        ? this.proxyDaSessao(consulta.sessao) !== null
        : null,
    };
  }

  /**
   * QR Code para parear o número, no formato que a tela usa: `base64` é uma
   * data URL pronta para o `src` da imagem.
   *
   * Recupera a sessão antes: recria se sumiu do provedor e reinicia se está
   * parada ou falhou. Se ela já mostra um QR, não reinicia — isso invalidaria
   * o QR que o usuário pode estar lendo.
   */
  async obterQrCode(officeId: string, id: string) {
    const conexao = await this.buscarComCredenciais(officeId, id);
    const credenciais = this.credenciais(conexao);

    const estado = await this.prepararParaParear(officeId, conexao);

    if (estado === WahaSessionStatus.WORKING) {
      return { status: WahaSessionStatus.WORKING, data: null };
    }

    for (const espera of ESPERAS_DO_QR_MS) {
      try {
        const qr = await this.waha.obterQrCode(
          conexao.wahaSession,
          credenciais,
        );

        return {
          status: WahaSessionStatus.SCAN_QR_CODE,
          data: {
            qr_code: qr.data,
            base64: `data:${qr.mimetype};base64,${qr.data}`,
          },
        };
      } catch (erro) {
        // 422: a sessão ainda está iniciando e o QR não existe
        if (!ehErroHttp(erro, 422)) throw erro;
        await esperar(espera);
      }
    }

    throw new ServiceUnavailableException(
      'O QR Code demorou para aparecer. Tente de novo em instantes.',
    );
  }

  /** Código para conectar digitando no celular, sem ler QR. */
  async codigoDePareamento(
    officeId: string,
    id: string,
    dto: CodigoDePareamentoDto,
  ) {
    const conexao = await this.buscarComCredenciais(officeId, id);
    const credenciais = this.credenciais(conexao);

    let estado = await this.prepararParaParear(officeId, conexao);

    if (estado === WahaSessionStatus.WORKING) {
      throw new ConflictException('Este WhatsApp já está conectado.');
    }

    // O código só pode ser pedido com a sessão aguardando pareamento
    for (const espera of ESPERAS_DO_QR_MS) {
      if (estado === WahaSessionStatus.SCAN_QR_CODE) break;
      await esperar(espera);
      estado = (await this.consultarSessao(conexao.wahaSession, credenciais))
        .estado;
    }

    try {
      const { code } = await this.waha.pedirCodigoDePareamento(
        conexao.wahaSession,
        dto.phoneNumber,
        credenciais,
      );

      if (!code) throw new Error('código vazio');

      return { code };
    } catch (erro) {
      if (ehErroHttp(erro, 400)) {
        throw new BadRequestException(
          'Número inválido. Use DDI + DDD + número, só dígitos (ex.: 5511999998888).',
        );
      }

      throw new ServiceUnavailableException(
        'O código não pôde ser gerado agora. Use o QR Code ou tente de novo em instantes.',
      );
    }
  }

  /**
   * Refaz a sessão: proxy novo, webhook regravado e reinício.
   *
   * É a saída para conexão que cai toda hora, que ficou sem proxy ou cuja
   * sessão sumiu do provedor. A autenticação fica salva no provedor, então um
   * número conectado volta sozinho, sem novo QR.
   */
  async reconstruir(officeId: string, id: string, dto: ReconstruirConexaoDto) {
    const conexao = await this.buscarComCredenciais(officeId, id);
    const credenciais = this.credenciais(conexao);

    const consulta = await this.consultarSessao(
      conexao.wahaSession,
      credenciais,
    );

    if (consulta.estado === 'UNREACHABLE') throw this.provedorForaDoAr();

    const local = await this.localDoProxy(officeId, conexao, dto);
    const novo = await this.resolverProxy(local);

    // Sem proxy novo, mantém o que a sessão já tinha: o PUT substitui a
    // configuração inteira e apagaria o proxy em uso.
    const anterior = consulta.sessao
      ? this.proxyDaSessao(consulta.sessao)
      : null;
    const proxy = novo ? this.paraProxyWaha(novo) : (anterior ?? undefined);

    const opcoes = { webhook: this.webhook(officeId), proxy };

    if (consulta.sessao) {
      await this.waha.atualizarSessao(conexao.wahaSession, opcoes, credenciais);
      await this.waha
        .pararSessao(conexao.wahaSession, credenciais)
        .catch(() => undefined);
      await this.waha.iniciarSessao(conexao.wahaSession, credenciais);
    } else {
      await this.waha.criarSessao(
        conexao.wahaSession,
        { ...opcoes, iniciar: true },
        credenciais,
      );
    }

    const atualizada = await this.prisma.connection.update({
      where: { id },
      data: {
        wahaState: WahaSessionStatus.STARTING,
        ...(novo && this.camposDoProxy(novo)),
      },
      select: CAMPOS,
    });

    return {
      ...atualizada,
      proxyApplied: novo !== null,
      proxyKept: novo === null && anterior !== null,
    };
  }

  /**
   * Conexões operando sem proxy residencial.
   *
   * Existe para tornar visível o problema que antes era silencioso: uma conexão
   * sem proxy só se descobria quando o número era bloqueado.
   */
  listarSemProxy(officeId: string) {
    return this.prisma.connection.findMany({
      where: {
        officeId,
        deletedAt: null,
        provider: WhatsappProvider.WAHA,
        proxyAppliedAt: null,
      },
      select: { id: true, wahaSession: true, wahaPhone: true, createdAt: true },
    });
  }

  /**
   * Desconecta o número: sai da conta no provedor (logout). A conexão fica,
   * pronta para ler um QR novo.
   *
   * Logout e não stop: parada, a sessão guarda a autenticação e o número
   * voltaria sozinho no próximo início.
   */
  async desconectar(officeId: string, id: string): Promise<void> {
    const conexao = await this.buscarComCredenciais(officeId, id);

    await this.waha
      .encerrarSessao(conexao.wahaSession, this.credenciais(conexao))
      .catch((erro: Error) => {
        this.logger.warn(`Falha ao encerrar sessão no WAHA: ${erro.message}`);
      });

    await this.prisma.connection.update({
      where: { id },
      data: {
        status: ConnectionStatus.DISCONNECTED,
        wahaPhone: null,
        wahaProfileName: null,
        wahaProfilePictureUrl: null,
      },
    });
  }

  /**
   * Remove a conexão de vez, no provedor e no banco.
   *
   * Se o provedor não confirma a remoção, a conexão continua aqui: apagar só
   * do banco deixaria um número conectado sem ninguém vendo.
   */
  async excluir(officeId: string, id: string): Promise<void> {
    const conexao = await this.buscarComCredenciais(officeId, id);
    const credenciais = this.credenciais(conexao);

    await this.waha
      .pararSessao(conexao.wahaSession, credenciais)
      .catch(() => undefined);

    try {
      await this.waha.removerSessao(conexao.wahaSession, credenciais);
    } catch (erro) {
      if (!ehErroHttp(erro, 404)) {
        throw new ServiceUnavailableException(
          'Não conseguimos remover este número do WhatsApp agora. A conexão continua aqui; tente excluir de novo em alguns segundos.',
        );
      }
    }

    // Exclusão definitiva: o nome da sessão é único e uma conexão nova do
    // mesmo escritório vai usá-lo de novo.
    await this.prisma.connection.delete({ where: { id } });
  }

  /**
   * Deixa a sessão pronta para mostrar QR ou código.
   *
   * Recria se sumiu do provedor, reinicia se está parada ou falhou, e não
   * mexe se já está iniciando ou mostrando QR.
   */
  private async prepararParaParear(
    officeId: string,
    conexao: ConexaoComCredenciais,
  ): Promise<EstadoAoVivo> {
    const credenciais = this.credenciais(conexao);
    const consulta = await this.consultarSessao(
      conexao.wahaSession,
      credenciais,
    );

    switch (consulta.estado) {
      case 'UNREACHABLE':
        throw this.provedorForaDoAr();

      case 'ORPHANED': {
        const local = await this.localDoProxy(officeId, conexao, {});
        const proxy = await this.resolverProxy(local);

        await this.waha.criarSessao(
          conexao.wahaSession,
          {
            webhook: this.webhook(officeId),
            proxy: proxy ? this.paraProxyWaha(proxy) : undefined,
            iniciar: true,
          },
          credenciais,
        );

        await this.prisma.connection.update({
          where: { id: conexao.id },
          data: {
            wahaState: WahaSessionStatus.STARTING,
            ...(proxy && this.camposDoProxy(proxy)),
          },
        });

        return WahaSessionStatus.STARTING;
      }

      case WahaSessionStatus.FAILED:
      case WahaSessionStatus.STOPPED:
        await this.waha
          .pararSessao(conexao.wahaSession, credenciais)
          .catch(() => undefined);
        await this.waha.iniciarSessao(conexao.wahaSession, credenciais);
        return WahaSessionStatus.STARTING;

      default:
        return consulta.estado;
    }
  }

  private async consultarSessao(
    nome: string,
    credenciais: ConfigWaha,
  ): Promise<ConsultaSessao> {
    try {
      const sessao = await this.waha.obterSessao(nome, credenciais);
      return { estado: sessao.status as WahaSessionStatus, sessao };
    } catch (erro) {
      if (ehErroHttp(erro, 404)) return { estado: 'ORPHANED', sessao: null };

      this.logger.error(
        `Provedor 1 não respondeu ao consultar ${nome}: ${
          erro instanceof Error ? erro.message : 'erro'
        }`,
      );
      return { estado: 'UNREACHABLE', sessao: null };
    }
  }

  private async sincronizar(id: string, sessao: SessaoWaha): Promise<void> {
    const estado = sessao.status as WahaSessionStatus;
    if (!Object.values(WahaSessionStatus).includes(estado)) return;

    const conectada = estado === WahaSessionStatus.WORKING;

    await this.prisma.connection.update({
      where: { id },
      data: {
        wahaState: estado,
        status: conectada
          ? ConnectionStatus.CONNECTED
          : ConnectionStatus.DISCONNECTED,
        ...(conectada &&
          sessao.me && {
            wahaPhone: sessao.me.id.replace('@c.us', ''),
            wahaProfileName: sessao.me.pushName,
          }),
      },
    });
  }

  /** Local do proxy: o pedido, senão o atual da conexão, senão o escritório. */
  private async localDoProxy(
    officeId: string,
    conexao: ConexaoComCredenciais,
    dto: { state?: string; city?: string },
  ): Promise<{ state?: string; city?: string }> {
    if (dto.state) return { state: dto.state, city: dto.city };

    if (conexao.proxyState) {
      return {
        state: conexao.proxyState,
        city: conexao.proxyCity ?? undefined,
      };
    }

    const escritorio = await this.prisma.office.findUnique({
      where: { id: officeId },
      select: { addresses: { select: { state: true, city: true }, take: 1 } },
    });
    const endereco = escritorio?.addresses[0];

    return {
      state: endereco?.state ?? undefined,
      city: endereco?.city ?? undefined,
    };
  }

  private async resolverProxy(local: {
    state?: string;
    city?: string;
  }): Promise<ProxyResolvido | null> {
    if (!this.evomi.estaConfigurado()) {
      this.logger.warn(
        'Evomi não configurado — a sessão será criada sem proxy residencial',
      );
      return null;
    }

    try {
      return await this.evomi.resolverParaLocalizacao(local);
    } catch (erro) {
      // Não impede a criação: um escritório sem atendimento é pior que um
      // número sem proxy. Mas fica registrado e aparece em /connections/no-proxy.
      this.logger.error(
        `Proxy Evomi indisponível; sessão criada sem ele: ${
          erro instanceof Error ? erro.message : 'erro'
        }`,
      );
      return null;
    }
  }

  private proxyDaSessao(sessao: SessaoWaha): ProxyWaha | null {
    const proxy = sessao.config?.proxy as ProxyWaha | null | undefined;
    return proxy?.server ? proxy : null;
  }

  private paraProxyWaha(proxy: ProxyResolvido): ProxyWaha {
    return {
      server: proxy.server,
      username: proxy.username,
      password: proxy.password,
    };
  }

  private camposDoProxy(proxy: ProxyResolvido) {
    return {
      proxyCountry: proxy.country,
      proxyState: proxy.state,
      proxyCity: proxy.city,
      proxyScope: proxy.scope,
      proxyAppliedAt: new Date(),
    };
  }

  private webhook(officeId: string) {
    return {
      url: `${this.config.getOrThrow<string>('APP_WEBHOOK_URL')}/webhooks/waha?office_id=${officeId}`,
      events: EVENTOS_DO_WEBHOOK,
    };
  }

  private nomeDaSessao(officeId: string): string {
    return `office-${officeId}`;
  }

  private credenciais(conexao: ConexaoComCredenciais): ConfigWaha {
    return { apiUrl: conexao.wahaApiHost, apiKey: conexao.wahaApiKey };
  }

  private provedorForaDoAr(): ServiceUnavailableException {
    return new ServiceUnavailableException(
      'O serviço de WhatsApp não respondeu. Tente de novo em alguns minutos.',
    );
  }

  private async buscarComCredenciais(
    officeId: string,
    id: string,
  ): Promise<ConexaoComCredenciais> {
    const conexao = await this.prisma.connection.findFirst({
      where: { id, officeId, deletedAt: null },
      select: {
        id: true,
        wahaSession: true,
        wahaApiHost: true,
        wahaApiKey: true,
        proxyState: true,
        proxyCity: true,
      },
    });

    if (!conexao) throw new NotFoundException('Conexão não encontrada');

    const { wahaSession, wahaApiHost, wahaApiKey } = conexao;

    if (!wahaSession || !wahaApiHost || !wahaApiKey) {
      throw new NotFoundException('Conexão sem configuração do Provedor 1');
    }

    return { ...conexao, wahaSession, wahaApiHost, wahaApiKey };
  }
}
