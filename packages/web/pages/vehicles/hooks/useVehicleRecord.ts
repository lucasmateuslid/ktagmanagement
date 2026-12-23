import { useCallback, useEffect, useRef, useState } from 'react';
import { authenticatedFetch } from '../../../services/authenticatedFetch';
import { getReadState } from '../../../lib/readHealth';
import { storage } from '../../../services/storage';
import type { Client, Company, Schedule, Tag, Vehicle, VehicleCategory } from '../../../types';
import { parseBlockingResponse, type BlockingResult } from '../utils/vehicleStatus';
import { parseVehiclePositions, type VehiclePositions } from '../utils/vehiclePositions';

/**
 * Estado de uma leitura secundária da ficha. Cada uma falha sozinha: um cliente que não carregou
 * afeta o cartão do cliente, não a página.
 * - `denied`: o perfil não tem acesso (regras do Firestore); tentar de novo não resolve.
 * - `skipped`: não se aplica a este veículo (ex.: sem rastreador).
 */
export type PartState<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error' }
  | { state: 'denied' }
  | { state: 'skipped' };

export type RecordPart = 'client' | 'tag' | 'schedules' | 'blocking' | 'positions' | 'categories' | 'companies';
export type VehicleRecordStatus = 'loading' | 'ready' | 'not_found' | 'error';

interface RecordParts {
  client: PartState<Client | null>;
  tag: PartState<Tag | null>;
  schedules: PartState<Schedule[]>;
  blocking: PartState<BlockingResult>;
  /** Posição gravada de cada fonte; só para veículo com tag E rastreador (`skipped` nos demais). */
  positions: PartState<VehiclePositions>;
  categories: PartState<VehicleCategory[]>;
  companies: PartState<Company[]>;
}

interface Internal extends RecordParts {
  /** Id do veículo a que este estado pertence: resposta de outro id nunca é exibida. */
  id: string | undefined;
  status: VehicleRecordStatus;
  vehicle: Vehicle | null;
  /** Só com `status === 'error'`: `denied` = sem permissão (sem "Tentar novamente"). */
  error: { denied: boolean } | null;
}

export interface VehicleRecord extends RecordParts {
  status: VehicleRecordStatus;
  vehicle: Vehicle | null;
  error: { denied: boolean } | null;
  /** Lê tudo de novo, a começar pelo veículo. */
  reload: () => void;
  /** Lê de novo só uma parte (o cartão que falhou). */
  retry: (part: RecordPart) => void;
}

const PARTS: readonly RecordPart[] = ['client', 'tag', 'schedules', 'blocking', 'positions', 'categories', 'companies'];

const loading = <T,>(): PartState<T> => ({ state: 'loading' });
const initial = (id: string | undefined): Internal => ({
  id, status: 'loading', vehicle: null, error: null,
  client: loading(), tag: loading(), schedules: loading(), blocking: loading(), positions: loading(), categories: loading(), companies: loading(),
});

const isDenied = (error: unknown) => (error as { code?: unknown } | null)?.code === 'permission-denied';

/** Consulta o último comando de bloqueio (somente leitura). Falha de rede ou de servidor vira "indisponível". */
async function fetchBlocking(vehicleId: string): Promise<BlockingResult> {
  try {
    const response = await authenticatedFetch(`/api/blocking/vehicles/${encodeURIComponent(vehicleId)}`);
    const body = await response.json().catch(() => null);
    return parseBlockingResponse(response.status, body);
  } catch {
    return { kind: 'unavailable' };
  }
}

/** Lê a posição gravada de cada fonte (somente leitura: não consulta o Traccar). Qualquer falha vira erro da parte. */
async function fetchPositions(vehicleId: string): Promise<VehiclePositions> {
  const response = await authenticatedFetch(`/api/vehicles/${encodeURIComponent(vehicleId)}/positions`);
  const body = await response.json().catch(() => null);
  const parsed = response.ok ? parseVehiclePositions(body) : null;
  if (!parsed) throw new Error('Posições do veículo indisponíveis.');
  return parsed;
}

/** As listas de categorias e empresas nunca lançam: a falha aparece no registro de saúde das leituras. */
async function listOrThrow<T>(load: () => Promise<T[]>, source: string): Promise<T[]> {
  const list = await load();
  if (getReadState(source) === 'failed') throw new Error(`Leitura de ${source} falhou.`);
  return list;
}

/** Cada parte devolve a promessa da leitura, ou `null` quando não se aplica ao veículo. */
const LOADERS: { [K in RecordPart]: (vehicle: Vehicle) => Promise<unknown> | null } = {
  client: vehicle => (vehicle.clientId ? storage.getClientById(vehicle.clientId) : Promise.resolve(null)),
  tag: vehicle => (vehicle.tagId ? storage.getTagById(vehicle.tagId) : Promise.resolve(null)),
  schedules: vehicle => storage.getSchedulesForVehicle({ id: vehicle.id, plate: vehicle.plate }),
  blocking: vehicle => (vehicle.trackerId ? fetchBlocking(vehicle.id) : null),
  positions: vehicle => (vehicle.tagId && vehicle.trackerId ? fetchPositions(vehicle.id) : null),
  categories: () => listOrThrow(() => storage.getCategories(), 'categories'),
  companies: () => listOrThrow(() => storage.getCompanies(), 'companies'),
};

/**
 * Lê a ficha de um veículo: primeiro o veículo (`loading | ready | not_found | error`), depois, em paralelo,
 * cliente, tag, agendamentos, bloqueio, categorias e empresas.
 * - `not_found` só quando o servidor confirmou que o veículo não existe; qualquer falha de leitura é `error`.
 * - Troca de id ou desmontagem invalida as respostas em andamento (um token por leitura).
 */
export function useVehicleRecord(id: string | undefined): VehicleRecord {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<Internal>(() => initial(id));
  const token = useRef(0);
  const vehicleRef = useRef<Vehicle | null>(null);

  const setPart = useCallback((run: number, part: RecordPart, value: PartState<unknown>) => {
    if (token.current !== run) return;
    setState(previous => ({ ...previous, [part]: value }));
  }, []);

  const startPart = useCallback((run: number, part: RecordPart, vehicle: Vehicle) => {
    const fail = (error: unknown) => setPart(run, part, { state: isDenied(error) ? 'denied' : 'error' });
    let read: Promise<unknown> | null;
    try { read = LOADERS[part](vehicle); } catch (error) { fail(error); return; }
    if (read === null) { setPart(run, part, { state: 'skipped' }); return; }
    setPart(run, part, { state: 'loading' });
    read.then(data => setPart(run, part, { state: 'ready', data }), fail);
  }, [setPart]);

  useEffect(() => {
    if (!id) return undefined;
    const run = ++token.current;
    vehicleRef.current = null;
    Promise.resolve().then(() => storage.getVehicleById(id)).then(
      vehicle => {
        if (token.current !== run) return;
        if (!vehicle) {
          setState({ ...initial(id), status: 'not_found' });
          return;
        }
        vehicleRef.current = vehicle;
        setState({ ...initial(id), status: 'ready', vehicle });
        PARTS.forEach(part => startPart(run, part, vehicle));
      },
      error => {
        if (token.current !== run) return;
        setState({ ...initial(id), status: 'error', error: { denied: isDenied(error) } });
      },
    );
    return () => { token.current += 1; };
  }, [id, nonce, startPart]);

  const reload = useCallback(() => {
    setState(initial(id));
    setNonce(value => value + 1);
  }, [id]);
  const retry = useCallback((part: RecordPart) => {
    const vehicle = vehicleRef.current;
    if (vehicle) startPart(token.current, part, vehicle);
  }, [startPart]);

  // Estado de outro id (a troca de rota ainda não rodou o efeito): mostra carregando, nunca o veículo anterior.
  const view: Internal = !id ? { ...initial(id), status: 'not_found' } : state.id === id ? state : initial(id);
  return { ...view, reload, retry };
}
