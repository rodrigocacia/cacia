"use client"

import { useCallback, useState } from "react"
import useSWR from "swr"
import {
  Check,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/custom-button"
import { CustomSelect } from "@/components/ui/custom-select"
import { Input } from "@/components/ui/custom-input"
import {
  EstadoAoVivo,
  criarConexao,
  desconectarConexao,
  excluirConexao,
  reconstruirConexao,
  renomearConexao,
  statusDaConexao,
} from "@/http/connection/acoes"
import { useConnection } from "@/http/hooks/connection"
import { BR_STATES } from "@/constants/br-states"
import { Connection } from "@/types/connection"

import { ConfirmarAcao } from "./confirmar-acao"
import { PainelDePareamento } from "./pareamento-waha"
import {
  ChipSituacao,
  ErroConexao,
  PerfilConexao,
  SecaoConexao,
} from "./partes-conexao"

/** O que a tela diz em cada situação da sessão — sempre com a próxima ação. */
const SITUACAO: Record<
  EstadoAoVivo,
  {
    chip: "conectado" | "desconectado" | "aguardando"
    rotulo: string
    explicacao: string
  }
> = {
  WORKING: {
    chip: "conectado",
    rotulo: "Conectado",
    explicacao: "A CacIA está atendendo por este número.",
  },
  SCAN_QR_CODE: {
    chip: "aguardando",
    rotulo: "Aguardando leitura do QR",
    explicacao: "Gere o QR Code e leia com o celular para concluir.",
  },
  STARTING: {
    chip: "aguardando",
    rotulo: "Iniciando…",
    explicacao: "A sessão está subindo. Em instantes ela pede o QR Code.",
  },
  STOPPED: {
    chip: "desconectado",
    rotulo: "Pronta para conectar",
    explicacao: "Gere o QR Code e leia com o celular que vai atender.",
  },
  FAILED: {
    chip: "desconectado",
    rotulo: "Desconectado",
    explicacao:
      "A sessão parou: o QR expirou sem leitura ou a conexão caiu. Gere um novo QR Code para reconectar.",
  },
  ORPHANED: {
    chip: "desconectado",
    rotulo: "Sessão não encontrada",
    explicacao:
      "A sessão não existe mais no provedor. Ao gerar o QR Code ela é recriada automaticamente.",
  },
  UNREACHABLE: {
    chip: "desconectado",
    rotulo: "Sem resposta do provedor",
    explicacao:
      "O serviço de WhatsApp não respondeu. Atualize em alguns minutos; se continuar, reconstrua a conexão.",
  },
}

export function FormWaha() {
  const { connection, isLoading, mutate } = useConnection()

  if (isLoading) return null

  if (!connection) return <NovaConexao onCriada={() => mutate()} />

  return <CartaoConexao conexao={connection} onMudou={() => mutate()} />
}

function NovaConexao({ onCriada }: { onCriada: () => void }) {
  const [nome, setNome] = useState("")
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const criar = async () => {
    setCriando(true)
    setErro(null)

    const resultado = await criarConexao(nome.trim())

    setCriando(false)

    if (!resultado.ok) {
      setErro(resultado.erro)
      return
    }

    onCriada()
  }

  return (
    <div className="mt-6 flex w-full flex-col gap-6">
      <SecaoConexao
        titulo="Nova conexão"
        descricao="Primeiro crie a conexão; depois você gera o QR Code e lê com o celular que vai atender."
      >
        <div className="flex items-end gap-3 max-sm:flex-col max-sm:items-stretch">
          <div className="flex-1">
            <Input
              type="text"
              label="Nome da conexão (opcional)"
              iconName={null}
              placeholder="Ex.: Atendimento do escritório"
              maxLength={60}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="primary"
            iconLeft={<Plus size={16} strokeWidth={1.8} />}
            disabled={criando}
            isLoading={criando}
            onClick={criar}
          >
            Criar conexão
          </Button>
        </div>

        {erro && <ErroConexao>{erro}</ErroConexao>}
      </SecaoConexao>
    </div>
  )
}

function CartaoConexao({
  conexao,
  onMudou,
}: {
  conexao: Connection
  onMudou: () => void
}) {
  const [pareando, setPareando] = useState(false)
  const [reconstruindo, setReconstruindo] = useState(false)
  const [confirmar, setConfirmar] = useState<"desconectar" | "excluir" | null>(
    null
  )
  const [aviso, setAviso] = useState<string | null>(null)

  const {
    data: status,
    isValidating,
    mutate: atualizarStatus,
  } = useSWR(
    ["connection-status", conexao._id],
    async () => {
      const resultado = await statusDaConexao(conexao._id)
      if (!resultado.ok) throw new Error(resultado.erro)
      return resultado.dados
    },
    {
      // Com o painel de pareamento aberto, ele mesmo acompanha a sessão
      refreshInterval: (dados) =>
        pareando ? 0 : dados?.state === "WORKING" ? 30_000 : 5_000,
      revalidateOnFocus: true,
    }
  )

  const estado: EstadoAoVivo = status?.state ?? toEstado(conexao.waha_state)
  const situacao = SITUACAO[estado]
  const conectado = estado === "WORKING"

  const aoConectar = useCallback(() => {
    setPareando(false)
    setAviso("WhatsApp conectado. A CacIA já pode atender por este número.")
    void atualizarStatus()
    onMudou()
  }, [atualizarStatus, onMudou])

  const atualizarTudo = () => {
    void atualizarStatus()
    onMudou()
  }

  return (
    <div className="mt-6 flex w-full flex-col gap-6">
      {conexao.fallback_enabled && (
        <p className="text-[13px] text-tinta-3">
          Provedor ativo: <strong className="text-tinta-2">Provedor 1</strong> ·
          reserva: <strong className="text-tinta-2">Provedor 2</strong>
        </p>
      )}

      <SecaoConexao
        titulo={<NomeDaConexao conexao={conexao} onSalvo={onMudou} />}
        acao={
          <Button
            type="button"
            variant="outline"
            iconLeft={
              <RefreshCw
                size={15}
                strokeWidth={1.7}
                className={isValidating ? "animate-spin" : undefined}
              />
            }
            onClick={atualizarTudo}
            className="max-sm:w-full"
          >
            Atualizar
          </Button>
        }
      >
        <div className="flex flex-col gap-2">
          <ChipSituacao situacao={situacao.chip}>{situacao.rotulo}</ChipSituacao>
          <p className="text-[13.5px] text-tinta-2">{situacao.explicacao}</p>
        </div>

        {conexao.waha_phone && (
          <PerfilConexao
            nome={conexao.waha_profile_name}
            telefone={conexao.waha_phone}
            foto={conexao.waha_profile_picture_url}
          />
        )}

        <ProtecaoDeRede conexao={conexao} configurado={status?.proxy_configured} />

        {aviso && (
          <p role="status" className="text-[13.5px] text-turquesa-profundo">
            {aviso}
          </p>
        )}

        {pareando ? (
          <PainelDePareamento
            conexaoId={conexao._id}
            onConectado={aoConectar}
            onFechar={() => {
              setPareando(false)
              void atualizarStatus()
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2.5 max-sm:flex-col">
            {conectado ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmar("desconectar")}
              >
                Desconectar
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                iconLeft={<QrCode size={16} strokeWidth={1.8} />}
                onClick={() => {
                  setAviso(null)
                  setReconstruindo(false)
                  setPareando(true)
                }}
              >
                {estado === "FAILED" || estado === "ORPHANED"
                  ? "Gerar novo QR Code"
                  : "Gerar QR Code"}
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              iconLeft={<Wrench size={15} strokeWidth={1.7} />}
              onClick={() => {
                setAviso(null)
                setReconstruindo((aberto) => !aberto)
              }}
            >
              Reconstruir conexão
            </Button>

            <Button
              type="button"
              variant="ghost"
              iconLeft={<Trash2 size={15} strokeWidth={1.7} />}
              onClick={() => setConfirmar("excluir")}
              className="text-[#A23B2A] hover:bg-[#FBEDEA]"
            >
              Excluir conexão
            </Button>
          </div>
        )}
      </SecaoConexao>

      {reconstruindo && !pareando && (
        <ReconstruirConexao
          conexao={conexao}
          onFechar={() => setReconstruindo(false)}
          onReconstruida={(mensagem) => {
            setReconstruindo(false)
            setAviso(mensagem)
            atualizarTudo()
          }}
        />
      )}

      <ConfirmarAcao
        aberto={confirmar === "desconectar"}
        titulo="Desconectar este WhatsApp?"
        descricao="O número sai da CacIA e as mensagens param de chegar. A conexão continua aqui: para voltar, gere um novo QR Code."
        rotuloConfirmar="Desconectar"
        onFechar={() => setConfirmar(null)}
        onConfirmar={async () => {
          const resultado = await desconectarConexao(conexao._id)
          if (!resultado.ok) return resultado.erro
          setAviso("WhatsApp desconectado.")
          atualizarTudo()
          return null
        }}
      />

      <ConfirmarAcao
        aberto={confirmar === "excluir"}
        titulo="Excluir esta conexão?"
        descricao="O número é desconectado e a conexão é removida de vez. O histórico de conversas continua na CacIA. Depois você pode criar uma conexão nova."
        rotuloConfirmar="Excluir conexão"
        onFechar={() => setConfirmar(null)}
        onConfirmar={async () => {
          const resultado = await excluirConexao(conexao._id)
          if (!resultado.ok) return resultado.erro
          onMudou()
          return null
        }}
      />
    </div>
  )
}

function NomeDaConexao({
  conexao,
  onSalvo,
}: {
  conexao: Connection
  onSalvo: () => void
}) {
  const [editando, setEditando] = useState(false)
  const [nome, setNome] = useState(conexao.name ?? "")
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const salvar = async () => {
    if (!nome.trim()) {
      setErro("Informe um nome")
      return
    }

    setSalvando(true)
    setErro(null)

    const resultado = await renomearConexao(conexao._id, nome.trim())

    setSalvando(false)

    if (!resultado.ok) {
      setErro(resultado.erro)
      return
    }

    setEditando(false)
    onSalvo()
  }

  const cancelar = () => {
    setNome(conexao.name ?? "")
    setErro(null)
    setEditando(false)
  }

  if (!editando) {
    return (
      <span className="inline-flex items-center gap-2">
        {conexao.name || "Conexão WhatsApp"}
        <button
          type="button"
          aria-label="Editar nome"
          onClick={() => setEditando(true)}
          className="rounded-md p-1 text-tinta-3 hover:bg-gray-100 hover:text-tinta"
        >
          <Pencil size={14} strokeWidth={1.8} />
        </button>
      </span>
    )
  }

  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <input
          autoFocus
          value={nome}
          maxLength={60}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void salvar()
            if (e.key === "Escape") cancelar()
          }}
          aria-label="Nome da conexão"
          className="h-9 min-w-0 rounded-[8px] border border-filete-forte bg-white px-3 text-[14px] font-medium text-tinta outline-none focus:ring-[3px] focus:ring-nevoa-2"
        />
        <button
          type="button"
          aria-label="Salvar nome"
          disabled={salvando}
          onClick={salvar}
          className="rounded-md p-1.5 text-acao hover:bg-gray-100"
        >
          <Check size={16} strokeWidth={2} />
        </button>
        <button
          type="button"
          aria-label="Cancelar"
          onClick={cancelar}
          className="rounded-md p-1.5 text-tinta-3 hover:bg-gray-100"
        >
          <X size={16} strokeWidth={2} />
        </button>
      </span>
      {erro && <ErroConexao>{erro}</ErroConexao>}
    </span>
  )
}

function ProtecaoDeRede({
  conexao,
  configurado,
}: {
  conexao: Connection
  configurado: boolean | null | undefined
}) {
  // Sem consulta ao provedor ainda, decide pelo que o banco registrou
  const ativa = configurado ?? Boolean(conexao.proxy_scope)

  if (ativa) {
    const local = [conexao.proxy_city, conexao.proxy_state]
      .filter(Boolean)
      .join(", ")

    return (
      <p className="inline-flex items-center gap-2 text-[13px] text-tinta-2">
        <ShieldCheck size={15} strokeWidth={1.8} className="text-acao" />
        Proteção de rede ativa{local ? `: ${local}` : ""}
      </p>
    )
  }

  return (
    <p className="inline-flex items-start gap-2 text-[13px] text-ambar">
      <ShieldAlert size={15} strokeWidth={1.8} className="mt-px shrink-0" />
      Sem proteção de rede: o número sai pelo IP do servidor, o que aumenta o
      risco de bloqueio. Reconstrua a conexão para tentar aplicar.
    </p>
  )
}

function ReconstruirConexao({
  conexao,
  onFechar,
  onReconstruida,
}: {
  conexao: Connection
  onFechar: () => void
  onReconstruida: (mensagem: string) => void
}) {
  const [estadoUf, setEstadoUf] = useState(
    BR_STATES.find(
      (uf) =>
        uf.value === conexao.proxy_state || uf.label === conexao.proxy_state
    )?.value ?? ""
  )
  const [cidade, setCidade] = useState(conexao.proxy_city ?? "")
  const [executando, setExecutando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const reconstruir = async () => {
    setExecutando(true)
    setErro(null)

    const resultado = await reconstruirConexao(conexao._id, {
      state: estadoUf || undefined,
      city: cidade.trim() || undefined,
    })

    setExecutando(false)

    if (!resultado.ok) {
      setErro(resultado.erro)
      return
    }

    const { proxy_applied, proxy_kept, proxy_city, proxy_state } =
      resultado.dados
    const local = [proxy_city, proxy_state].filter(Boolean).join(", ")

    onReconstruida(
      proxy_applied
        ? `Conexão reconstruída com proteção de rede${local ? ` por ${local}` : ""}. Se o número não voltar sozinho em instantes, gere um novo QR Code.`
        : proxy_kept
          ? "Conexão reconstruída. Não foi possível renovar a proteção de rede agora; a anterior foi mantida."
          : "Conexão reconstruída, mas sem proteção de rede: o serviço de proxy não está disponível. Se o número não voltar sozinho, gere um novo QR Code."
    )
  }

  return (
    <SecaoConexao
      titulo="Reconstruir conexão"
      descricao="Refaz a sessão do WhatsApp: renova a proteção de rede (proxy residencial), regrava a ligação com a CacIA e reinicia. Use quando a conexão cai toda hora, trava ou aparece sem proteção de rede. Um número conectado volta sozinho, sem novo QR."
    >
      <div className="grid grid-cols-2 gap-3 max-md:grid-cols-1">
        <CustomSelect
          label="Estado onde o celular está"
          iconName="place"
          placeholder="Selecione o estado"
          options={BR_STATES}
          value={estadoUf}
          onChange={setEstadoUf}
        />
        <Input
          type="text"
          label="Cidade (opcional)"
          iconName="place"
          placeholder="Ex.: Campinas"
          value={cidade}
          onChange={(e) => setCidade(e.target.value)}
        />
      </div>

      {erro && <ErroConexao>{erro}</ErroConexao>}

      <div className="flex justify-end gap-2.5 max-sm:flex-col-reverse">
        <Button
          type="button"
          variant="outline"
          onClick={onFechar}
          disabled={executando}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          variant="primary"
          iconLeft={<Wrench size={15} strokeWidth={1.7} />}
          disabled={executando}
          isLoading={executando}
          onClick={reconstruir}
        >
          Reconstruir agora
        </Button>
      </div>
    </SecaoConexao>
  )
}

function toEstado(valor: Connection["waha_state"] | undefined): EstadoAoVivo {
  return valor ?? "STOPPED"
}
