import React from 'react';
import { CarFront, Edit2, History, MapPin, Radio, StickyNote, User, Waypoints } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatCPF, formatPhone } from '@ktag/shared';
import {
  Alert, Badge, Button, Detail, DetailGrid, InfoCard, NotFoundState, PageContainer, RecordHeader, Skeleton,
} from '../components/ui';
import { PositionSourcesPanel } from '../components/PositionSourcesPanel';
import { VehicleStatusStrip } from './vehicles/components/VehicleStatusStrip';
import { useVehicleRecord, type PartState } from './vehicles/hooks/useVehicleRecord';
import {
  OWNERSHIP_LABEL, STALE_POSITION_MS, STATUS_LABEL, STATUS_TONE, installationLabel, trackingIdOf,
} from './vehicles/utils/vehicleLabels';
import { NOT_INFORMED, buildStripItems, communicationStatus, createdAtLabel, positionLine } from './vehicles/utils/vehicleStatus';

/** Relógio da tela: "há 2 min" continua certo com a ficha aberta. */
function useNow(intervalMs = 30_000): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Valor de um campo que depende de uma lista lida à parte (categoria, empresa): carregando, falhou ou o dado. */
function listValue<T>(part: PartState<T[]>, pick: (list: T[]) => string | undefined): React.ReactNode {
  if (part.state === 'loading') return <Skeleton h={16} className="w-24" />;
  if (part.state === 'ready') return pick(part.data) || NOT_INFORMED;
  return <span className="normal-case text-fg-2">Não foi possível carregar</span>;
}

/** Mapa e histórico do veículo. São os links do próprio mapa: `tagId`, e `history=1` abre o histórico. */
function TrackingLinks({ trackingId, className }: { trackingId: string; className?: string }) {
  const navigate = useNavigate();
  const target = encodeURIComponent(trackingId);
  return (
    <div className={className}>
      <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => navigate(`/map?tagId=${target}`)}>
        <MapPin size={14} aria-hidden /> Abrir no mapa
      </Button>
      <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => navigate(`/map?tagId=${target}&history=1`)}>
        <History size={14} aria-hidden /> Histórico
      </Button>
    </div>
  );
}

export const VehicleDetails = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const record = useVehicleRecord(id);
  const now = useNow();

  if (record.status === 'loading') {
    return (
      <PageContainer size="full" className="space-y-6">
        <Skeleton h={96} className="w-80" />
        <Skeleton h={150} rounded="2xl" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
          <Skeleton h={220} rounded="3xl" /><Skeleton h={220} rounded="3xl" />
        </div>
      </PageContainer>
    );
  }

  // "Não encontrado" só quando o servidor confirmou que o veículo não existe.
  if (record.status === 'not_found') return <NotFoundState what="Veículo" onBack={() => navigate('/vehicles')} />;

  if (record.status === 'error' || !record.vehicle) {
    const denied = record.error?.denied === true;
    return (
      <PageContainer size="5xl" className="space-y-4">
        <Alert
          tone="danger"
          title={denied ? 'Sem permissão para ver este veículo' : 'Não foi possível carregar o veículo'}
          action={denied ? undefined : <Button type="button" variant="outline" onClick={record.reload}>Tentar novamente</Button>}
        >
          {denied
            ? 'Seu perfil não tem acesso a este cadastro. Peça a um administrador para liberar.'
            : 'Não deu para confirmar os dados deste veículo. Ele não foi removido. Confira a conexão e tente de novo.'}
        </Alert>
        <Button type="button" variant="ghost" onClick={() => navigate('/vehicles')}>Voltar aos veículos</Button>
      </PageContainer>
    );
  }

  const { vehicle, client, tag, categories, companies, schedules, blocking, positions, retry } = record;
  const trackingId = trackingIdOf(vehicle);
  const hasEquipment = Boolean(vehicle.tagId || vehicle.trackerId);
  const communication = communicationStatus(vehicle.lastPosition, now);
  const stale = communication.at !== null && now - communication.at > STALE_POSITION_MS;
  const editPath = `/vehicles/${encodeURIComponent(vehicle.id)}/edit`;
  const subtitle = [vehicle.model, vehicle.year].filter(Boolean).join(' ');

  const tagValue = (() => {
    if (!vehicle.tagId) return 'Não vinculada';
    if (tag.state === 'loading') return <Skeleton h={16} className="w-24" />;
    if (tag.state === 'ready') return tag.data ? <span className="font-mono">{tag.data.accessoryId}</span> : <span className="normal-case">Tag vinculada não encontrada</span>;
    return (
      <span className="normal-case">
        {tag.state === 'denied' ? 'Sem acesso à tag' : 'Não foi possível carregar a tag'}
        {tag.state === 'error' && (
          <Button type="button" variant="link" className="ml-2 h-10 px-0" onClick={() => retry('tag')}>Tentar novamente</Button>
        )}
      </span>
    );
  })();

  return (
    <PageContainer size="full" className="space-y-6">
      <RecordHeader
        backLabel="Voltar aos veículos"
        onBack={() => navigate('/vehicles')}
        eyebrow="Ficha do veículo"
        title={<span className="font-mono">{vehicle.plate}</span>}
        subtitle={subtitle}
        badges={
          <>
            {vehicle.status && <Badge tone={STATUS_TONE[vehicle.status]}>{STATUS_LABEL[vehicle.status]}</Badge>}
            <Badge tone={hasEquipment ? 'neutral' : 'red'}>{hasEquipment ? 'Equipamento vinculado' : 'Sem equipamento'}</Badge>
            {stale && <Badge tone="accent">Atualização atrasada</Badge>}
          </>
        }
        actions={
          <>
            {trackingId && <TrackingLinks trackingId={trackingId} className="hidden items-center gap-2 sm:flex" />}
            <Button type="button" onClick={() => navigate(editPath)}>
              <Edit2 size={14} aria-hidden /> Editar veículo
            </Button>
          </>
        }
      />
      {trackingId && <TrackingLinks trackingId={trackingId} className="flex gap-2 sm:hidden" />}

      <VehicleStatusStrip
        items={buildStripItems({ vehicle, tag, schedules, blocking }, now)}
        position={positionLine(vehicle.lastPosition, now)}
        hasTracking={Boolean(trackingId)}
        onRetry={retry}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)]">
        <InfoCard title="Dados do veículo" icon={<CarFront size={16} />}>
          <DetailGrid>
            <Detail label="Placa" value={<span className="font-mono">{vehicle.plate}</span>} />
            <Detail label="Modelo" value={vehicle.model} />
            <Detail label="Categoria" value={listValue(categories, list => list.find(item => item.id === vehicle.type)?.name)} />
            <Detail label="Ano" value={vehicle.year || NOT_INFORMED} />
            <Detail label="Cor" value={vehicle.color || NOT_INFORMED} />
            <Detail label="Chassi" value={vehicle.chassis ? <span className="font-mono">{vehicle.chassis}</span> : NOT_INFORMED} />
            <Detail label="Empresa" value={listValue(companies, list => list.find(item => item.id === vehicle.companyId)?.name)} />
            <Detail
              label="Valor FIPE"
              value={vehicle.fipeValue ? vehicle.fipeValue.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : NOT_INFORMED}
            />
          </DetailGrid>
        </InfoCard>

        <InfoCard title="Equipamento e cadastro" icon={<Radio size={16} />}>
          <DetailGrid cols={1}>
            <Detail label="Instalação" value={installationLabel(vehicle)} />
            <Detail label="Contrato" value={vehicle.ownershipStatus ? OWNERSHIP_LABEL[vehicle.ownershipStatus] : NOT_INFORMED} />
            <Detail label="Tag" value={tagValue} />
            <Detail label="Local de instalação" value={vehicle.installationLocation || NOT_INFORMED} />
            {vehicle.trackerId && <Detail label="Rastreador" value={<span className="font-mono">{vehicle.trackerId}</span>} />}
            <Detail label="Cadastrado em" value={createdAtLabel(vehicle.createdAt, now)} />
          </DetailGrid>
        </InfoCard>

        {vehicle.tagId && vehicle.trackerId && (
          <InfoCard title="Posição por equipamento" icon={<Waypoints size={16} />} className="lg:col-span-2">
            {positions.state === 'loading' ? (
              <div role="status" aria-label="Carregando posições" className="space-y-3"><Skeleton h={20} className="w-48" /><Skeleton h={16} className="w-64" /></div>
            ) : positions.state === 'ready' ? (
              <PositionSourcesPanel tag={positions.data.tag} tracker={positions.data.tracker} current={positions.data.current} divergence={positions.data.divergence} now={now} />
            ) : (
              <Alert
                tone="danger"
                title="Não foi possível carregar as posições"
                action={<Button type="button" variant="outline" onClick={() => retry('positions')}>Tentar novamente</Button>}
              >
                A posição atual do veículo continua no topo da ficha. Tente de novo para ver tag e rastreador separados.
              </Alert>
            )}
          </InfoCard>
        )}

        {vehicle.notes && (
          <InfoCard title="Observações" icon={<StickyNote size={16} />} className="lg:col-span-2">
            <p className="whitespace-pre-line text-sm text-fg-1">{vehicle.notes}</p>
          </InfoCard>
        )}

        <InfoCard title="Cliente vinculado" icon={<User size={16} />} className="lg:col-span-2">
          {!vehicle.clientId ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg-2">Nenhum cliente vinculado a este veículo.</p>
              <Button type="button" variant="outline" onClick={() => navigate(editPath)}>Vincular cliente</Button>
            </div>
          ) : client.state === 'loading' ? (
            <div role="status" aria-label="Carregando cliente" className="space-y-3">
              <Skeleton h={20} className="w-48" /><Skeleton h={16} className="w-64" />
            </div>
          ) : client.state === 'error' ? (
            <Alert
              tone="danger"
              title="Não foi possível carregar o cliente"
              action={<Button type="button" variant="outline" onClick={() => retry('client')}>Tentar novamente</Button>}
            >
              O restante da ficha está completo. Tente de novo para ver os dados do cliente.
            </Alert>
          ) : client.state === 'ready' && client.data ? (
            <>
              <DetailGrid>
                <Detail label="Nome" value={client.data.name} />
                <Detail label="Documento" value={client.data.cpf ? <span className="font-mono">{formatCPF(client.data.cpf)}</span> : NOT_INFORMED} />
                <Detail label="Telefone" value={client.data.phone ? formatPhone(client.data.phone) : NOT_INFORMED} />
                <Detail label="E-mail" value={<span className="normal-case">{client.data.email || NOT_INFORMED}</span>} />
              </DetailGrid>
              <Button
                type="button"
                variant="link"
                className="mt-4 h-10 px-0"
                onClick={() => navigate(`/clients/${encodeURIComponent(client.data?.id ?? '')}`)}
              >
                Abrir ficha do cliente
              </Button>
            </>
          ) : client.state === 'ready' ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-fg-2">O cliente vinculado a este veículo não foi encontrado. Ele pode ter sido removido.</p>
              <Button type="button" variant="outline" onClick={() => navigate(editPath)}>Vincular cliente</Button>
            </div>
          ) : (
            <p className="text-sm text-fg-2">Seu perfil não tem acesso aos dados do cliente.</p>
          )}
        </InfoCard>
      </div>
    </PageContainer>
  );
};
