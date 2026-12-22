import type { ProviderType, SchedulingManagedMember, UnavailabilityPeriod } from '@ktag/shared';

export interface CustomRole {
  id: string;
  name: string;
  isSystem?: boolean;
  permissions: string[];
}

export interface UserNotificationPreferences {
  newTechnicalRequest: boolean;
  serviceCompleted: boolean;
  theftRegistered: boolean;
  newComment: boolean;
  schedulingNeedsConfirmation: boolean;
  schedulingNeedsCompletion: boolean;
  schedulingUpdates: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  /** @deprecated A senha é gerenciada pelo Firebase Auth desde a Fase 2 — nunca persistir no Firestore. */
  password?: string;
  role?: 'admin' | 'moderator' | 'user' | 'client' | 'technician' | 'admin_tecnico' | 'superadmin' | string;
  customRoleId?: string;
  technicianId?: string;
  status?: 'pending' | 'approved' | 'rejected';
  ip?: string;
  tenantId?: string;
  companySlug?: string; // @deprecated — substituído por tenantId; mantido por compat até migração concluir
  exemptFromKtagAlert?: boolean;
  createdAt?: number;
  cpf?: string;
  avatarInitial?: string;
  avatarUrl?: string;
  pixKey?: string;
  notificationPreferences?: UserNotificationPreferences;
}

export type TenantPlan = 'basic' | 'pro' | 'enterprise';

export interface TenantIntegrationFlags {
  ktag?: { enabled: boolean };
  hinova?: { enabled: boolean };
  melhorEnvio?: { enabled: boolean };
  ai?: { provider?: string };
}

export interface TenantSettings {
  maxUsers?: number;
  /** Override de módulos liberados por empresa (ids de MODULE_CATALOG). Quando definido, sobrescreve os módulos do plano; quando ausente, a empresa herda os módulos do plano. */
  features?: string[];
  blockingEnabled?: boolean;
  blockingDisabled?: boolean;
  integrations?: TenantIntegrationFlags;
  /** Limite máximo de tags que este tenant pode cadastrar. 0/undefined = ilimitado. */
  limiteTags?: number;
  /** Limite máximo de veículos. 0/undefined = ilimitado. */
  limiteVeiculos?: number;
}

/** Contadores cacheados no doc do tenant — atualizados via Cloud Function. */
export interface TenantUsage {
  tagsUtilizadas?: number;
  veiculosUtilizados?: number;
  usuariosAtivos?: number;
  agendamentosAtivos?: number;
  /** Última vez que o agregado foi recalculado. */
  lastComputedAt?: number;
  /** Última atividade detectada (mais recente entre todas as entidades). */
  lastActivityAt?: number;
}

/** Estratégia de exclusão de tenant. */
export type TenantDeletionMode = 'soft' | 'hard';

export type BillingStatus =
  | 'none'        // sem assinatura criada ainda
  | 'trialing'    // trial, sem cobrança
  | 'active'      // em dia
  | 'overdue'     // tem fatura vencida
  | 'canceled';   // cancelada

export type BillingCycle = 'MONTHLY' | 'QUARTERLY' | 'YEARLY';

export type BillingMethod = 'PIX' | 'BOLETO' | 'CREDIT_CARD' | 'UNDEFINED';

export interface TenantBilling {
  status: BillingStatus;
  /** Valor em centavos. Override quando definido; senão pega do plano. */
  priceCents?: number;
  cycle?: BillingCycle;
  method?: BillingMethod;
  /** Dia do mês para vencimento (1-28). */
  dueDay?: number;
  nextDueDate?: number;
  /** IDs do Asaas — null indica que ainda não foi sincronizado. */
  asaasCustomerId?: string | null;
  asaasSubscriptionId?: string | null;
  /** CPF/CNPJ do responsável pelo pagamento (obrigatório no Asaas). */
  payerCpfCnpj?: string;
  payerName?: string;
  payerEmail?: string;
  /** Última sync bem-sucedida com Asaas (epoch ms). */
  lastSyncedAt?: number;
  /** Trial period (epoch ms em que o trial expira = data da 1ª cobrança). */
  trialEndsAt?: number;
  trialDays?: number;
  /** Adesão (taxa de setup única) — opcional. */
  setupFee?: SetupFee;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: TenantPlan;
  active: boolean;
  ownerUserId?: string;
  createdAt: number;
  settings?: TenantSettings;
  billing?: TenantBilling;
  /** Contadores cacheados de uso. Atualizado por getTenantUsage. */
  usage?: TenantUsage;
  /** Marcado quando soft-deleted. Tenant ainda existe no Firestore. */
  deletedAt?: number;
  /** UID do super admin que executou a exclusão. */
  deletedBy?: string;
  /** Modo de exclusão executado. */
  deletionMode?: TenantDeletionMode;
}

export type InvoiceStatus =
  | 'PENDING'
  | 'RECEIVED'
  | 'CONFIRMED'
  | 'OVERDUE'
  | 'REFUNDED'
  | 'CANCELED';

/** Espelho de um charge (payment) do Asaas no Firestore. */
export interface Invoice {
  id: string;                 // = asaasPaymentId
  tenantId: string;
  status: InvoiceStatus;
  /** Valor em centavos. */
  valueCents: number;
  dueDate: number;            // epoch ms
  paidAt?: number;
  billingType: BillingMethod;
  invoiceUrl?: string;        // página de pagamento Asaas
  bankSlipUrl?: string;       // boleto PDF (link externo)
  boletoBarcode?: string;     // linha digitável do boleto (identificationField)
  pixQrCode?: string;         // base64 PNG do QR code PIX (encodedImage)
  pixPayload?: string;        // texto copia-e-cola PIX (payload)
  description?: string;
  createdAt: number;
  updatedAt: number;
}

/** Plano centralizado em /system_config/plans. */
export interface PlanConfig {
  id: TenantPlan;
  name: string;
  /** Valor mensal em centavos (referência usada para preencher novas assinaturas). */
  priceCents: number;
  /** Limite default sugerido de usuários. */
  maxUsers: number;
  /** Limite default sugerido de tags. 0 = ilimitado. */
  defaultLimiteTags?: number;
  /** Adesão sugerida em centavos (pode ser sobrescrita na criação). */
  defaultSetupFeeCents?: number;
  /** Dia do vencimento sugerido (1-28). */
  defaultDueDay?: number;
  features: string[];
}

/** Doc completo em /system_config/plans. Mapa por id de plano. */
export interface PlansConfigDoc {
  basic: PlanConfig;
  pro: PlanConfig;
  enterprise: PlanConfig;
  updatedAt?: number;
  updatedBy?: string;
}

/** Status da adesão (setup fee) de uma assinatura. */
export type SetupFeeStatus = 'paid' | 'pending' | 'waived';

export interface SetupFee {
  valueCents: number;
  status: SetupFeeStatus;
  description?: string;
  /** Quando foi registrada (epoch ms). */
  registeredAt: number;
  /** UID do super admin que registrou. */
  registeredBy?: string;
  /** Quando foi marcada como paga (epoch ms). */
  paidAt?: number;
  /** Se gerou uma fatura no Asaas (status=pending), id do payment. */
  asaasPaymentId?: string;
}

/** Categoria de despesa/conta (cadastro manual no admin, sistema-wide). */
export interface ExpenseCategory {
  id: string;
  label: string;
  color?: string;
}

export type ExpenseType = 'payable' | 'receivable';
export type ExpenseStatus = 'pending' | 'paid' | 'overdue';

/** Lançamento manual de conta a pagar/receber (admin → Financeiro → Contas). */
export interface Expense {
  id: string;
  categoryId: string | null;
  description: string;
  amountCents: number;
  type: ExpenseType;
  status: ExpenseStatus;
  dueDate: number | null;
  paidAt?: number;
  notes?: string | null;
  createdAt: number;
  createdBy: string;
}

export interface Company {
  id: string;
  name: string;
  prefix: string;
  hasSgaIntegration?: boolean;
}

export interface VehicleCategory {
  id: string;
  name: string;
  fipeType: 'carros' | 'motos' | 'caminhoes' | 'none';
}

export type TagType = 'K_TAG' | 'XADTAG' | 'H_TAG';

export interface Tag {
  id: string;
  name: string;
  type: TagType;
  accessoryId: string;
  hashedAdvKey?: string;
  privateKey?: string;
  imei?: string;
  macAddress?: string;
  traqcareId?: string;
  identifierNormalized?: string;
  identifierKind?: 'imei' | 'numeric_serial' | 'mac';
  identifierProfile?: 'xadtag_legacy_numeric_10_to_15';
  identifierOriginal?: string;
  traccarUniqueId?: string;
  traccarDeviceId?: number | null;
  traccarDeviceName?: string;
  traccarPositionId?: number | null;
  traccarStatus?: 'online' | 'delayed' | 'offline' | 'unknown';
  integrationStatus?: 'pending' | 'registered' | 'error';
  integrationErrorCode?: string | null;
  communicationValidatedAt?: number | null;
  linkedEntityType?: 'vehicle' | null;
  linkedEntityId?: string | null;
  linkedEntityName?: string | null;
  linkedAt?: number | null;
  linkedBy?: string | null;
  activeTrackingAssignmentId?: string | null;
  powerType?: 'battery' | '12v';
  isActivated?: boolean;
  lastBattery?: number;
  batteryWarrantyYears?: number;
  firstCommunicationAt?: number;
  batteryStartedAt?: number;
  batteryStartSource?: 'first_communication' | 'manual';
  status?: 'disponível' | 'enviada' | 'em_uso' | 'manutencao';
  shipmentId?: string;
  createdAt: number;
}

export interface Tracker {
  id: string;
  imei: string;
  model: string;
  status: 'disponível' | 'enviado' | 'em_uso' | 'manutencao';
  shipmentId?: string;
  serialNumber?: string;
  supplierId?: string;
  purchaseId?: string;
  vehicleId?: string;
  clientId?: string;
  simCardId?: string;
  invertedLockOutput?: boolean;
  password?: string;
  minBatteryVoltage?: number;
  maxBatteryVoltage?: number;
  purchaseDate?: string;
  stockId?: string;
  batch?: string;
  notes?: string;
  unitCost?: number;
  warrantyMonths?: number;
  purchasedAt?: number;
  warrantyEndsAt?: number;
  stockEnteredAt?: number;
  returnedToStockAt?: number;
  installedAt?: number;
  lastCommunicationAt?: number;
  updatedAt?: number;
  createdAt: number;
}

export type InventoryAssetType = 'tracker' | 'tag' | 'sim_card';
export type InventoryLifecycleStatus =
  | 'in_stock' | 'reserved' | 'installed' | 'maintenance' | 'returned' | 'retired';

export interface EquipmentSupplier {
  id: string;
  name: string;
  document?: string;
  contactName?: string;
  email?: string;
  phone?: string;
  notes?: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SimCard {
  id: string;
  iccid: string;
  phoneNumber?: string;
  provider: 'smartsim' | 'allcom' | 'algar' | 'arqia' | 'arya' | 'smartgps' | 'other';
  supplierId?: string;
  planName?: string;
  monthlyCost: number;
  /** Franquia de dados (MBytes), opcional. */
  dataMb?: number;
  status: InventoryLifecycleStatus;
  trackerId?: string;
  vehicleId?: string;
  clientId?: string;
  activatedAt?: number;
  lastCommunicationAt?: number;
  stockEnteredAt: number;
  returnedToStockAt?: number;
  cancelledAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface InventoryMovement {
  id: string;
  assetType: InventoryAssetType;
  assetId: string;
  action: 'purchase' | 'entry' | 'reserve' | 'install' | 'remove' | 'return' | 'maintenance' | 'retire' | 'adjustment';
  fromStatus?: InventoryLifecycleStatus;
  toStatus: InventoryLifecycleStatus;
  clientId?: string;
  vehicleId?: string;
  serviceOrderId?: string;
  reason?: string;
  performedBy: string;
  createdAt: number;
}

export interface EquipmentPurchase {
  id: string;
  supplierId: string;
  assetType: InventoryAssetType;
  invoiceNumber?: string;
  quantity: number;
  unitCost: number;
  purchasedAt: number;
  warrantyMonths?: number;
  notes?: string;
  createdAt: number;
}

export type ShipmentStatus = 'rascunho' | 'ativo' | 'enviado' | 'entregue' | 'cancelado';
export type ShipmentItemType = 'tag' | 'rastreador' | 'outro';

export interface ShipmentItem {
  id: string;
  shipmentId: string;
  tipo: ShipmentItemType;
  tagId?: string;
  rastreadorId?: string;
  placa?: string;
  veiculoInfo?: {
    placa: string;
    modelo: string;
    cor: string;
    proprietario: string;
  };
  quantidade: number;
  observacoes?: string;
}

export interface Shipment {
  id: string;
  titulo: string;
  codigoRemessa?: string;
  status: ShipmentStatus;
  consultorId: string;
  consultorNome: string;
  destinatario: {
    nome: string;
    enderecoCompleto: string;
    lat: number;
    lng: number;
    placeId?: string;
  };
  codigoRastreio?: string;
  transportadora?: string;
  dataCriacao: number;
  dataEnvio?: number;
  dataEntrega?: number;
  observacoes?: string;
  itens: ShipmentItem[];
  createdBy: string;
  updatedAt: number;
  melhorEnvio?: {
    orderId?: string;
    status?: string;
    tracking?: string;
    price?: number;
    deliveryTime?: number;
    serviceId?: number;
    urlPrint?: string;
  };
}

export interface ShippingAddress {
  id: string;
  consultorId: string;
  apelido: string;
  enderecoCompleto: string;
  lat: number;
  lng: number;
  placeId?: string;
}

export interface Client {
  id: string;
  name: string;
  cpf: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  hasAccess?: boolean;
  createdAt: number;
  cpfHash?: string;
  documentType?: 'cpf' | 'cnpj';
  companyName?: string;
  notes?: string;
  tags?: string[];
  preferredContact?: 'phone' | 'email' | 'whatsapp';
  updatedAt?: number;
}

// K-Tag API v1.2 - Battery Info Structure
export interface KTagBatteryInfo {
  level: number;
  label: string;
  color: string;
}

export type DisplayLimit = 10 | 30 | 50 | 100 | 200 | 'all';

export interface LocationHistory {
  id: string;
  tagId: string;
  lat: number;
  lon: number;
  conf: number;
  status: number; // Raw status from API
  battery?: KTagBatteryInfo; // Interpreted battery status
  timestamp: number;
  isodatetime: string;
  vehicleId?: string;
  provider?: 'traccar' | 'ktag';
  address?: string;
  addressResolvedAt?: number;
  addressResolutionProvider?: string | null;
  addressVerifiedAt?: number | null;
  speed?: number;
  course?: number;
  altitude?: number;
  /** Última vez que o equipamento falou com o servidor (pode ser depois da posição). Só equipamentos Traccar. */
  communicatedAt?: number;
  ignition?: boolean;
  /** Hodômetro total do equipamento, em km. */
  odometerKm?: number;
  /** Tensão da bateria do veículo, em volts. */
  voltageV?: number;
}

export interface Vehicle {
  id: string;
  type: string;
  plate: string;
  model: string;
  year?: string;
  color?: string;
  tagId?: string;
  trackerId?: string;
  /** Foto do veículo para a ficha do cliente. Ainda não há cadastro de fotos: a ficha já usa o campo quando existir. */
  photoUrl?: string;
  clientBlockingAllowed?: boolean;
  simCardId?: string;
  companyId?: string;
  clientId?: string;
  status?: 'active' | 'stolen' | 'maintenance';
  installationType?: 'tag_only' | 'tracker_only' | 'tag_tracker';
  ownershipStatus?: 'leased' | 'purchased'; 
  createdAt: number;
  updatedBy?: string;
  updatedByName?: string;
  chassis?: string;
  /** Onde o equipamento foi instalado no veículo (ex.: painel, porta-malas). */
  installationLocation?: string;
  /** Observações livres do operador. */
  notes?: string;
  createdBy?: string;
  createdByName?: string;
  requiresTagReview?: boolean;
  tagReviewUrgentUntil?: number;
  fipeCode?: string;
  fipeValue?: number;
  hinovaId?: string;
  plateHash?: string;
  // New Field for Offline Persistence
  lastPosition?: LocationHistory; 
  activeTrackingAssignmentId?: string | null;
  ktagHistoryCapturedThrough?: number;
  ktagHistoryLastPosition?: Pick<LocationHistory, 'lat' | 'lon' | 'timestamp'>;
}

// Result format for location fetching APIs
export interface KTagLocationResult {
  lat: number;
  lon: number;
  conf: number;
  status: number;
  battery: KTagBatteryInfo;
  timestamp: number;
  isodatetime: string;
  distance?: number;
  tagId?: string;
}

// Record for vehicle theft/robbery incidents
export interface StolenRecord {
  id: string;
  vehicleId: string;
  vehiclePlate: string;
  vehicleModel: string;
  type: 'theft' | 'robbery';
  timestamp: number;
  status: 'open' | 'recovered' | 'lost';
  location: { lat: number; lon: number; address: string };
  policeReport?: string;
  notes?: string;
  stolenValue?: number;
  recoveredValue?: number;
  recoveredAt?: number;
  lostAt?: number;
  trackingToken?: string;
}

export interface AppNotification {
  id: string;
  type: 'error' | 'success' | 'info';
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'REPORT' | 'LOGIN' | 'CONFIG';
  entity: string;
  entityId?: string;
  details: string;
  timestamp: number;
}

export interface ShippingPackage {
  id: string;
  name: string;
  weight: number;
  width: number;
  height: number;
  length: number;
  insuranceValue: number;
}

export interface ShippingAddress {
  postalCode: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  document: string;
  name: string;
  phone: string;
  email?: string;
}

export interface GeocoderProviderConfig {
  enabled: boolean;
  api_key: string | null;
}

export interface GeocoderPreferences {
  priority_order: string[];
  providers: Record<string, GeocoderProviderConfig>;
  confidence_threshold: number;
  fallback_on_empty: boolean;
  fallback_on_low_confidence: boolean;
  country_filter: string;
  default_language: string;
}

export interface ThemeColors {
  primaryColor?: string;
  titleColorLight?: string;
  titleColorDark?: string;
  buttonTextColor?: string;
  cardBgLight?: string;
  cardBgDark?: string;
  pageBgLight?: string;
  pageBgDark?: string;
  chartColors?: string;
}

export interface AppSettings {
  language: 'pt' | 'en';
  customProxyUrl: string;
  geocoderPreferences?: GeocoderPreferences;
  customAppName?: string;
  customLogoUrlLight?: string;
  customLogoUrlDark?: string;
  // Upload local (PNG/JPG/SVG codificado em base64). Tem prioridade sobre
  // customLogoUrl* na renderização — permite ao admin trocar a logo sem
  // depender de hosting externo. Tamanho máx ~280KB encodado (caber dentro
  // do limite de 1MB do doc do Firestore).
  customLogoBase64Light?: string;
  customLogoBase64Dark?: string;
  themeColors?: ThemeColors;
  // K-TAG: credenciais agora são centralizadas na plataforma e injetadas server-side
  // pelo relay (secrets KTAG_API_USER/PASS + env KTAG_API_URL). Não vivem mais por-tenant.
  traqcareToken: string; // XADTAG (Traqcare) — permanece por-tenant
  googleMapsKey: string;
  mapboxKey: string;
  geocodingProvider?: 'osm' | 'google';
  schedulingMapProvider?: 'osm' | 'google';
  livemapMapProvider?: 'osm' | 'google';
  hinovaUrl: string;
  hinovaToken: string;
  hinovaUser: string;
  hinovaPass: string;
  plateApiUrl?: string;
  plateApiToken?: string;
  aiProvider?: 'gemini' | 'openai' | 'anthropic' | 'groq' | 'deepseek' | 'nvidia';
  geminiApiKey?: string;
  openAiApiKey?: string;
  anthropicApiKey?: string;
  groqApiKey?: string;
  deepseekApiKey?: string;
  nvidiaApiKey?: string;
  nvidiaModel?: string;
  minStockLevel?: number;
  criticalStockLevel?: number;
  budgetMarginThreshold?: number; 
  siteRastreioApiKey?: string;
  melhorEnvioEnvironment?: 'sandbox' | 'production';
  melhorEnvioSandboxClientId?: string;
  melhorEnvioSandboxClientSecret?: string;
  melhorEnvioSandboxToken?: string;
  melhorEnvioSandboxRefreshToken?: string;
  melhorEnvioSandboxExpiresAt?: number;
  melhorEnvioProdClientId?: string;
  melhorEnvioProdClientSecret?: string;
  melhorEnvioProdToken?: string;
  melhorEnvioProdRefreshToken?: string;
  melhorEnvioProdExpiresAt?: number;
  // Legacy fields (keep for fallback/migration)
  melhorEnvioClientId?: string;
  melhorEnvioClientSecret?: string;
  melhorEnvioToken?: string;
  melhorEnvioRefreshToken?: string;
  melhorEnvioExpiresAt?: number;
  // WhatsApp / Evolution API
  evolutionApiUrl?: string;
  evolutionApiKey?: string;
  evolutionInstanceName?: string;
  enableWhatsAppNotifications?: boolean;
  // Shipping Preferences
  melhorEnvioSenderAddress?: ShippingAddress;
  melhorEnvioPackages?: ShippingPackage[];
  
  // App Announcement
  announcement?: AppAnnouncement;

  /** Contato da empresa mostrado ao cliente na aba Contato. */
  supportContact?: { phone?: string; emergencyPhone?: string; whatsapp?: string; email?: string; site?: string; hours?: string };
}

export interface AppAnnouncement {
  title: string;
  message: string;
  isActive: boolean;
  targetRoles: string[]; // e.g. ['all'] or ['admin', 'manager', 'custom_role_id']
  color?: string;
}

export type ScheduleStatus = 'Solicitada' | 'Em análise' | 'Em orçamento' | 'Autorizada' | 'Confirmada' | 'Reagendada' | 'Técnico no local' | 'Cliente no local' | 'Em andamento' | 'Cancelada' | 'Concluída' | 'Frustrada' | 'Aguardando Vínculo';
export type DeviceType = 'Rastreador' | 'Rastreador + Tag' | 'Tag' | 'Não precisa';
export type ServiceType = 'Instalação' | 'Manutenção' | 'Retirada' | 'Vistoria';

export interface TechnicianPayment {
  id: string;
  technicianId: string;
  amount: number;
  date: number;
  proofUrl?: string;
  type: 'salary_deduction' | 'return';
  status: 'pending' | 'paid';
  scheduleIds: string[]; // Services covered by this payment
}

export interface Technician {
  id: string;
  name: string;
  email?: string;
  phone: string;
  cpf?: string;
  pixKey?: string;
  active: boolean;
  color?: string; 
  serviceLocationType?: 'Ponto Fixo' | 'Domicílio' | 'Ambos';
  services?: string[]; // Lista de DeviceTypes que o técnico atende
  /** Legado: dias inteiros sem atender (YYYY-MM-DD). A agenda lê como bloqueio de dia inteiro. */
  unavailableDates?: string[];
  /** Bloqueios por horário com motivo (dia, manhã, tarde ou intervalo livre). */
  unavailabilityPeriods?: UnavailabilityPeriod[];
  providerType?: ProviderType;
  companyName?: string;
  fixedServiceLocation?: { name: string; address: string; lat?: number; lng?: number };
  /** Regiões atendidas; vazio = todas. */
  allowedRegionIds?: string[];
  preferredRegionIds?: string[];
  dailyCapacity?: number;
  /** Membros de uma gestora: cada um é uma agenda própria. */
  managedTechnicians?: SchedulingManagedMember[];
  serviceRates?: {
    installation: number;
    maintenance: number;
    removal: number;
    inspection: number;
    tagInstallation?: number;
    tagRemoval?: number;
    tagExchange?: number;
  };
  balanceInHand?: number; // Added for financial tracking
}

export interface ScheduleHistory {
  actionBy: string; 
  action: string; 
  timestamp: number;
  details?: string;
  statusSnapshot?: string;
}

export type ChecklistStatus = 'OK' | 'N/OK' | 'N/A' | '';

export interface ChecklistItem {
  name: string;
  before: ChecklistStatus;
  after: ChecklistStatus;
}

export const defaultChecklistItems = [
  'Partida elétrica', 'Setas', 'Pisca alerta', 'Farol baixo', 'Farol alto',
  'Lanterna', 'Luz de freio', 'Buzina', 'Iluminação do painel', 'Luzes de painel',
  'Limpadores', 'Ar condicionado', 'Vidro elétrico', 'Iluminação cortesia',
  'Rádio/CD/MP3', 'Luz de ré', 'Trava elétrica', 'Bloqueio', 'Retrovisor elétrico',
  'Teto solar', 'Desembaçador traseiro', 'Câmera de ré'
];

export interface Schedule {
  id: string;
  requesterId: string;
  requesterName: string;
  clientName?: string; 
  clientId?: string;
  clientPhone?: string;
  vehiclePlate: string;
  vehicleId?: string;
  vehicleModel: string;
  fipeValue: string; 
  deviceType: DeviceType;
  serviceType: ServiceType;
  companyId?: string; 
  preferredDate: string; 
  preferredTime: string; 
  notes?: string; 
  cancellationReason?: string; 
  needsInspection?: boolean; 
  paymentOnSite?: boolean; 
  installedImei?: string; 
  installedTagImei?: string;
  assignedTrackerId?: string;
  assignedTagId?: string;
  assignedSimCardId?: string;
  isRemoteLocation?: boolean; 
  financialObs?: string;
  osNumber?: string;
  osDetails?: string;
  osSignature?: string;
  checklist?: ChecklistItem[];
  displacementKm?: number; 
  displacementValue?: number; 
  adhesionValue?: number; 
  technicianPaid?: boolean;
  technicianPaymentAmount?: number;
  technicianPaymentDate?: string;
  amountReceivedByTechnician?: number; // Dinheiro em mãos (recebido do cliente)
  locationAddress: string;
  locationLat: number;
  locationLng: number;
  status: ScheduleStatus;
  technicianId?: string;
  confirmedDate?: string; 
  confirmedTime?: string; 
  history: ScheduleHistory[];
  createdAt: number;
  analysisStartedAt?: number; 
  submittedAt?: number;
  claimedAt?: number;
  claimedById?: string;
  claimedByName?: string;
  /** Responsável pela análise (quem assumiu a solicitação). */
  responsibleAdmin?: string;
  responsibleName?: string;
  firstConfirmedAt?: number;
  completedAt?: number;
  managedTechnicianId?: string;
  managedTechnicianName?: string;
  fixedPointId?: string;
  estimatedServiceDurationMinutes?: number;
  scheduledStart?: string;
  scheduledEnd?: string;
  operationalWindowCode?: string;
  regionId?: string;
  operationalValidation?: { risk?: 'VIABLE' | 'ATTENTION' | 'UNFEASIBLE' | 'CONDITIONAL'; reasons?: string[]; previousTravelMinutes?: number };
  clientStatus?: string;
  version?: number;
  requestFlow?: string;
}

export type FeedbackType = 'suggestion' | 'bug' | 'improvement';

export interface Feedback {
  id: string;
  userId: string;
  userName: string;
  type: FeedbackType;
  content: string;
  attachments?: string[]; 
  createdAt: number;
}

export interface SystemUpdate {
  id: string;
  version: string;
  title: string;
  content: string;
  date: number;
  type: 'feature' | 'fix' | 'announcement';
}
