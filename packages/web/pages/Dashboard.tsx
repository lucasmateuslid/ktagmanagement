
import React, { useEffect, useMemo, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { useConnection } from '../contexts/ConnectionContext';
import { useAuth } from '../contexts/AuthContext';
import { ResponsiveContainer, AreaChart, Area, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';
import { 
  Tag as TagIcon, CarFront, Plus, Activity, Truck, Bike, 
  Car, ShoppingCart, Map as MapIcon, RefreshCw,
  TrendingUp, HandCoins, Calendar, Hourglass, Wrench, Users, Building2, CheckCircle2, ClipboardList, AlertTriangle
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

// Import Hook & Utils
import { useDashboardData } from './dashboard/hooks/useDashboardData';
import { UpdateTagsModal } from '../components/UpdateTagsModal';
import { 
  calculateServiceHistory, 
  calculateTopTechnicians, 
  calculateTopRequesters, 
  calculateServiceTypes, 
  calculateTagHistory, 
  calculateCompanyDistribution, 
  calculateGrowthTrend, 
  calculateStockStatus, 
  calculateStockPrediction, 
  calculateOwnershipStats, 
  calculateCategoryStats,
  calculateRecentActivations,
  calculateMonthlyServiceSummary,
  oldestUncommunicativeVehicles,
} from './dashboard/utils/dashboardCalculations';

import { useOverviewExtras } from './dashboard/hooks/useOverviewExtras';
import { AttentionPanel, MonthIndicatorsCard, TagSignalCard, TheftCard, TodayPanel, UpcomingBanner } from './dashboard/components/OverviewSections';
import { buildAttentionItems, computeMonthIndicators, computeTodayAgenda, upcomingWithinHour } from './dashboard/utils/overviewCalculations';
import { hasPermission, PERMISSIONS } from '../utils/permissions';
import { TechnicianDashboard } from './TechnicianDashboard';
import { useNotification } from '../contexts/NotificationContext';
import { ConfirmModal } from '../components/ConfirmModal';
import { getChartTheme, getChartPalette, getTooltipStyle, getTooltipItemStyle } from '../lib/chartTheme';

const CHART = getChartTheme();
const INITIAL_NOW = Date.now();
const COLORS = {
  primary: CHART.brand,
  darkBase: CHART.surface,
  lightBase: '#ffffff',
  gridLine: CHART.border,
  chartPalette: getChartPalette(),
};

export const Dashboard = () => {
  // trigger vite HMR
  const { user, customRoles } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { lastSync } = useConnection();
  const { addNotification } = useNotification();

  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);

  // 1. Data Fetching via Hook
  const { 
    tags, vehicles, companies, categories, settings, schedules, technicians, clients, loading
  } = useDashboardData();

  const [now, setNow] = useState(INITIAL_NOW);
  useEffect(() => {
     const initial = setTimeout(() => setNow(Date.now()), 0);
     const iv = setInterval(() => setNow(Date.now()), 60000);
     return () => { clearTimeout(initial); clearInterval(iv); };
  }, []);

  // 2. Redirect Client
  useEffect(() => {
    if (user?.role === 'client') {
      navigate('/vehicles', { replace: true });
    }
  }, [user, navigate]);

  // 3. Derived State & Calculations (Orchestration)
  
  // Basic Counts
  const linkedCount = useMemo(() => vehicles.filter(v => v.tagId).length, [vehicles]);
  const unlinkedCount = useMemo(() => {
    const assignedTagIds = new Set(vehicles.map(v => v.tagId).filter(Boolean));
    return tags.filter(tag => !assignedTagIds.has(tag.id)).length;
  }, [tags, vehicles]);
  
  // Service Metrics
  const serviceHistoryData = useMemo(() => calculateServiceHistory(schedules), [schedules]);
  const topTechsData = useMemo(() => calculateTopTechnicians(schedules, technicians), [schedules, technicians]);
  const topRequestersData = useMemo(() => calculateTopRequesters(schedules), [schedules]);
  const serviceTypeData = useMemo(() => calculateServiceTypes(schedules), [schedules]);
  
  // Asset Metrics
  const chartData = useMemo(() => calculateTagHistory(tags), [tags]);
  const companyChartData = useMemo(() => calculateCompanyDistribution(vehicles, companies), [vehicles, companies]);
  const trendChartData = useMemo(() => calculateGrowthTrend(vehicles), [vehicles]);
  const ownershipData = useMemo(() => calculateOwnershipStats(vehicles), [vehicles]);
  const categoryStats = useMemo(() => calculateCategoryStats(vehicles, categories), [vehicles, categories]);
  const activations = useMemo(() => calculateRecentActivations(tags, new Date(now)), [tags, now]);
  const serviceSummary = useMemo(() => calculateMonthlyServiceSummary(schedules, new Date(now)), [schedules, now]);
  const noCommunication = useMemo(() => oldestUncommunicativeVehicles(vehicles, now), [vehicles, now]);

  // Stock Intelligence
  const stockInfo = useMemo(() => calculateStockStatus(unlinkedCount, settings), [unlinkedCount, settings]);
  const stockPrediction = useMemo(() => calculateStockPrediction(schedules, unlinkedCount), [schedules, unlinkedCount]);

  // Constants
  const purchasedCount = ownershipData.find(d => d.name === 'Adquirido')?.value || 0;
  const leasedCount = ownershipData.find(d => d.name === 'Comodato')?.value || 0;

  // Veiculos sem tag
  const vehiclesWithoutTag = useMemo(() => vehicles.filter(v => !v.tagId), [vehicles]);

  // Visão geral (estilo Lock): atenção agora, agenda do dia, sinal das tags, roubos e indicadores do mês.
  const canGuardian = hasPermission(user, customRoles, PERMISSIONS.GUARDIAN);
  const canSecurity = hasPermission(user, customRoles, PERMISSIONS.SECURITY);
  const extras = useOverviewExtras({ vehicles, tags, clients, companies }, { guardian: canGuardian, security: canSecurity }, now);
  const todayAgenda = useMemo(() => computeTodayAgenda(schedules, new Date(now)), [schedules, now]);
  const monthIndicators = useMemo(() => computeMonthIndicators(schedules, new Date(now)), [schedules, now]);
  const upcoming = useMemo(() => upcomingWithinHour(schedules, now), [schedules, now]);
  const attentionItems = useMemo(() => buildAttentionItems({
    guardian: extras.stats,
    openIncidents: canSecurity ? (extras.thefts?.open ?? null) : null,
    pendingToday: todayAgenda.pending,
    vehiclesWithoutTag: vehiclesWithoutTag.length,
  }), [extras.stats, extras.thefts, canSecurity, todayAgenda.pending, vehiclesWithoutTag.length]);

  const [alertSuccessModal, setAlertSuccessModal] = useState<{isOpen: boolean, plate: string}>({isOpen: false, plate: ''});

  const handleAlertResponsible = async (v: any) => {
    try {
      const { storage } = await import('../services/storage');
      await storage.saveVehicle({ ...v, requiresTagReview: true });
      setAlertSuccessModal({ isOpen: true, plate: v.plate });
    } catch(e) {
      console.error(e);
      addNotification('error', 'Erro', 'Falha ao alertar o responsável.');
    }
  };

  if (user?.role === 'client') return null;
  if (user?.role === 'technician' || user?.role === 'admin_tecnico') return <TechnicianDashboard />;
  if (loading && tags.length === 0) return <div className="p-10 flex justify-center"><div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div></div>;

  return (
    <div className="mx-auto max-w-[1600px] space-y-7 pb-24 font-sans">
      
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 px-2">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-display font-black text-zinc-900 dark:text-white uppercase tracking-tighter">
            {t('overview')}
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-[10px] font-black uppercase tracking-[0.3em]">Console de operações</p>
        </div>
        <div className="flex items-center gap-3">
            <button 
                onClick={() => setIsUpdateModalOpen(true)}
                className="bg-primary-500 text-black hover:bg-primary-400 px-4 py-2 rounded-full font-black text-[10px] uppercase tracking-widest shadow-lg flex items-center gap-2 transition-all active:scale-95"
            >
                <RefreshCw size={14} /> Atualizar veículos
            </button>
            {lastSync && (
            <div className="text-[9px] text-zinc-500 dark:text-zinc-400 font-mono flex items-center gap-2 bg-white dark:bg-zinc-900 px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-800 shadow-sm hidden sm:flex">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ONLINE: {new Date(lastSync).toLocaleTimeString()}
            </div>
            )}
        </div>
      </div>

      <section className="space-y-3" aria-label="Resumo operacional">
        <div className="px-2"><p className="text-[9px] font-black uppercase tracking-[0.3em] text-primary-500">Agora</p><h2 className="text-sm font-bold text-zinc-900 dark:text-white">Resumo operacional</h2></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Total de veículos', value: vehicles.length, hint: 'veículos cadastrados', icon: CarFront, color: 'text-sky-600 bg-sky-50 dark:bg-sky-900/20', to: '/vehicles' },
            { label: 'Total de clientes', value: clients.length, hint: 'clientes cadastrados', icon: Users, color: 'text-violet-600 bg-violet-50 dark:bg-violet-900/20', to: '/clients' },
            { label: 'Serviços abertos', value: serviceSummary.open, hint: 'no mês atual', icon: ClipboardList, color: 'text-amber-600 bg-amber-50 dark:bg-amber-900/20', to: '/schedules' },
            { label: 'Serviços concluídos', value: serviceSummary.completed, hint: 'no mês atual', icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20', to: '/schedules' },
          ].map(card => <Link key={card.label} to={card.to} className="rounded-[20px] border border-zinc-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"><div className={`mb-4 flex h-8 w-8 items-center justify-center rounded-xl ${card.color}`}><card.icon size={16} /></div><strong className="block text-2xl font-black tracking-tight text-zinc-900 dark:text-white">{card.value}</strong><span className="block text-[9px] font-black uppercase tracking-wider text-zinc-600 dark:text-zinc-300">{card.label}</span><span className="block text-[9px] text-zinc-400">{card.hint}</span></Link>)}
        </div>
      </section>

      {/* --- ATALHOS --- */}
      <div className="space-y-4">
          <div className="flex items-center gap-3 px-2">
              <div className="w-1 h-4 bg-primary-500 rounded-full" />
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 dark:text-zinc-400">Acesso Rápido</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                  { to: "/tags/new", icon: Plus, label: "Novo Equipamento", sub: "Estoque" },
                  { to: "/vehicles/new", icon: CarFront, label: "Novo Veículo", sub: "Frota" },
                  { to: "/schedule/new", icon: Calendar, label: "Agendar Serviço", sub: "Agenda" },
                  { to: "/map", icon: MapIcon, label: "Monitoramento", sub: "Tempo Real" }
              ].map((item, idx) => (
                  <Link key={idx} to={item.to} className="group bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 hover:border-primary-500/50 dark:hover:border-primary-500/50 p-4 sm:p-5 rounded-[24px] transition-all duration-300 flex items-center gap-3 sm:gap-4 shadow-sm hover:shadow-lg hover:-translate-y-1 min-w-0">
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center text-zinc-400 group-hover:text-primary-500 transition-colors shrink-0">
                          <item.icon size={16} className="sm:w-[18px] sm:h-[18px]" />
                      </div>
                      <div className="min-w-0 flex-1">
                          <p className="text-[8px] sm:text-[9px] font-bold text-zinc-400 uppercase tracking-widest truncate">{item.sub}</p>
                          <p className="text-[10px] sm:text-xs font-black text-zinc-900 dark:text-white uppercase tracking-tight leading-tight break-words">{item.label}</p>
                      </div>
                  </Link>
              ))}
          </div>
      </div>



      {/* --- VISÃO GERAL: o que exige ação agora --- */}
      <UpcomingBanner items={upcoming} />
      <AttentionPanel items={attentionItems} loading={loading || (canGuardian && !extras.guardianReady)} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <TodayPanel agenda={todayAgenda} />
        {extras.stats ? <div className="lg:row-span-2"><TagSignalCard stats={extras.stats} rows={extras.rows} /></div> : null}
        {extras.thefts ? <TheftCard summary={extras.thefts} /> : null}
      </div>

      <MonthIndicatorsCard current={monthIndicators.current} previous={monthIndicators.previous} />

      {/* --- SEÇÃO 1: VEÍCULOS E EQUIPAMENTOS --- */}
      <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <div className="w-1 h-4 bg-zinc-400 dark:bg-zinc-600 rounded-full" />
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 dark:text-zinc-400">Veículos e Equipamentos</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* CARD 1: TOTAL EQUIPAMENTOS (Area Chart Clean) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 flex flex-col justify-between relative overflow-hidden h-[300px] shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="relative z-10">
                      <div className="flex justify-between items-start">
                          <div>
                              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Total Equipamentos</p>
                              <h3 className="text-4xl sm:text-6xl font-display font-black text-zinc-900 dark:text-white mt-2 tracking-tighter">{tags.length}</h3>
                          </div>
                          <div className="p-3 bg-zinc-100 dark:bg-zinc-800 rounded-2xl text-primary-500"><TagIcon size={20}/></div>
                      </div>
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 h-32 opacity-20 dark:opacity-30 pointer-events-none">
                      <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={chartData}>
                              <defs>
                                  <linearGradient id="gradTags" x1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.5}/>
                                      <stop offset="100%" stopColor={COLORS.primary} stopOpacity={0}/>
                                  </linearGradient>
                              </defs>
                              <Area type="monotone" dataKey="total" stroke={COLORS.primary} strokeWidth={3} fill="url(#gradTags)" />
                          </AreaChart>
                      </ResponsiveContainer>
                  </div>
              </div>

              <div className="flex h-[300px] flex-col rounded-[32px] border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Ativas x inativas</p><TagIcon size={16} className="text-zinc-400" /></div>
                  <div className="min-h-0 flex-1"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={[{ name: 'Ativas', value: tags.filter(tag => tag.isActivated || tag.firstCommunicationAt).length }, { name: 'Inativas', value: tags.filter(tag => !tag.isActivated && !tag.firstCommunicationAt).length }]} dataKey="value" innerRadius={55} outerRadius={72} stroke="none"><Cell fill="#3195c7" /><Cell fill="#facc15" /></Pie><Tooltip contentStyle={getTooltipStyle()} /></PieChart></ResponsiveContainer></div>
                  <div className="flex justify-center gap-4 text-[9px] font-semibold text-zinc-500"><span>🔵 Ativas</span><span>🟡 Inativas</span></div>
              </div>

              {/* CARD 2: VEÍCULOS E CATEGORIAS (ALWAYS DARK) */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-[32px] p-8 flex flex-col shadow-lg shadow-zinc-900/20 h-[300px] relative overflow-hidden group">
                  <div className="flex justify-between items-start mb-6 relative z-10">
                      <div>
                          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-400">Total de Veículos</p>
                          <h3 className="text-4xl sm:text-6xl font-display font-black text-white mt-1 tracking-tighter">{vehicles.length}</h3>
                      </div>
                      <div className="w-12 h-12 rounded-2xl border border-primary-500/30 text-primary-500 flex items-center justify-center bg-primary-500/5">
                          <CarFront size={24} />
                      </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3 flex-1 relative z-10 content-start">
                      {categoryStats.slice(0, 4).map((cat, idx) => (
                          <div key={idx} className="bg-zinc-800/50 border border-zinc-800/80 rounded-2xl p-3 flex items-center gap-3 transition-all hover:bg-zinc-800 hover:border-zinc-700">
                              <div className="w-8 h-8 rounded-xl bg-zinc-900 flex items-center justify-center text-zinc-400 shrink-0">
                                  <cat.icon size={14} />
                              </div>
                              <div className="min-w-0">
                                  <p className="text-[8px] font-black text-zinc-500 uppercase tracking-widest truncate">{cat.name}</p>
                                  <p className="text-lg font-black text-white leading-none mt-0.5">{cat.count}</p>
                              </div>
                          </div>
                      ))}
                  </div>
              </div>

          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="flex h-[300px] flex-col rounded-[32px] border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-2">
                  <div className="flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Ativações (últimos 7 dias)</p><Activity size={16} className="text-zinc-400" /></div>
                  <div className="min-h-0 flex-1 pt-5"><ResponsiveContainer width="100%" height="100%"><BarChart data={activations}><CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.15} /><XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} axisLine={false} tickLine={false} /><Tooltip contentStyle={getTooltipStyle()} /><Bar dataKey="total" fill="#3195c7" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
              </div>

              {/* CARD 3: ESTOQUE (REESTILIZADO CONFORME PEDIDO) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 flex flex-col justify-between h-[300px] shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="flex justify-between items-start">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Estoque</p>
                      <div className="p-3 bg-zinc-100 dark:bg-zinc-800 rounded-2xl text-zinc-400"><ShoppingCart size={20}/></div>
                  </div>
                  
                  <div className="flex flex-col gap-1">
                      <h3 className="text-4xl sm:text-6xl font-display font-black text-zinc-900 dark:text-white tracking-tighter leading-none">{unlinkedCount}</h3>
                      <p className={`text-[10px] font-black uppercase tracking-widest ${stockInfo.status === 'critical' ? 'text-red-500' : stockInfo.status === 'low' ? 'text-amber-500' : 'text-zinc-400 dark:text-zinc-500'}`}>
                          {stockInfo.status === 'critical' ? 'ESTOQUE CRÍTICO' : stockInfo.status === 'low' ? 'NÍVEL BAIXO' : 'ESTOQUE CONFORTÁVEL'}
                      </p>
                  </div>

                  <div className="space-y-4">
                      <div className="flex items-center gap-3 text-zinc-400">
                          <Hourglass size={14} className="text-zinc-400"/>
                          <p className="text-[10px] font-black uppercase tracking-widest">
                              Duração Est.: <span className="text-zinc-900 dark:text-white">{stockPrediction.label}</span>
                          </p>
                      </div>
                      
                      {/* Barra de Capacidade Sutil */}
                      <div className="w-full bg-zinc-100 dark:bg-zinc-950 h-1.5 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-500 ${stockInfo.status === 'critical' ? 'bg-red-500' : stockInfo.status === 'low' ? 'bg-amber-500' : 'bg-emerald-500'}`} 
                            style={{ width: `${Math.min(100, (unlinkedCount / 100) * 100)}%` }} 
                          />
                      </div>
                  </div>
              </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* CARD 4: MODELO DE CONTRATO (Pie Bicolor) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 h-[300px] flex flex-col shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="flex justify-between items-center mb-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Modelo de Contrato</p>
                      <HandCoins size={16} className="text-zinc-400"/>
                  </div>
                  <div className="flex-1 flex items-center justify-center relative">
                      <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                              <Pie 
                                  data={ownershipData} 
                                  innerRadius={60} 
                                  outerRadius={80} 
                                  paddingAngle={5} 
                                  dataKey="value" 
                                  stroke="none"
                              >
                                  {ownershipData.map((entry, index) => (
                                      <Cell key={`cell-${index}`} fill={index === 0 ? COLORS.primary : '#52525b'} />
                                  ))}
                              </Pie>
                              <Tooltip 
                                contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()}
                              />
                          </PieChart>
                      </ResponsiveContainer>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                          <span className="text-3xl font-black text-zinc-900 dark:text-white">{purchasedCount + leasedCount}</span>
                          <span className="text-[9px] font-bold text-zinc-400 uppercase">Ativos</span>
                      </div>
                  </div>
                  <div className="flex justify-center gap-6 mt-4">
                      <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-primary-500" />
                          <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Comodato</span>
                      </div>
                      <div className="flex items-center gap-2">
                          <div className="w-2 h-2 rounded-full bg-zinc-600" />
                          <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400 uppercase">Adquirido</span>
                      </div>
                  </div>
              </div>

              {/* CARD 5: CRESCIMENTO OPERACIONAL (Area Gradient) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 h-[300px] lg:col-span-2 flex flex-col shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="flex justify-between items-center mb-6">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Crescimento Operacional (6 Meses)</p>
                      <TrendingUp size={16} className="text-zinc-400"/>
                  </div>
                  <div className="flex-1 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={trendChartData}>
                              <defs>
                                  <linearGradient id="gradTrend" x1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.2}/>
                                      <stop offset="100%" stopColor={COLORS.primary} stopOpacity={0}/>
                                  </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#3f3f46" opacity={0.1} />
                              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#71717a', fontWeight: 'bold' }} axisLine={false} tickLine={false} dy={10} />
                              <Tooltip 
                                contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} 
                                cursor={{ stroke: '#3f3f46' }} 
                                labelStyle={{ color: '#e4e4e7' }}
                              />
                              <Area type="monotone" dataKey=" entradas" stroke={COLORS.primary} strokeWidth={3} fill="url(#gradTrend)" />
                          </AreaChart>
                      </ResponsiveContainer>
                  </div>
              </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* CARD 6: VEÍCULOS POR REGIONAL (Bar Horizontal) */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors h-[300px] flex flex-col">
              <div className="flex justify-between items-center mb-6">
                  <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Veículos por Regional (Top 5)</p>
                  <Building2 size={16} className="text-zinc-400"/>
              </div>
              <div className="flex-1 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={companyChartData} layout="vertical" margin={{ left: 0, right: 30 }}>
                          <XAxis type="number" hide />
                          <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 10, fill: '#71717a', fontWeight: 'bold' }} axisLine={false} tickLine={false} />
                          <Tooltip 
                            cursor={{fill: 'transparent'}} 
                            contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} 
                            labelStyle={{ color: '#e4e4e7' }}
                          />
                          <Bar dataKey="contador" radius={[0, 4, 4, 0]} barSize={20}>
                              {companyChartData.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={index === 0 ? COLORS.primary : '#52525b'} />
                              ))}
                          </Bar>
                      </BarChart>
                  </ResponsiveContainer>
              </div>
          </div>
          <div className="flex h-[300px] flex-col rounded-[32px] border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mb-4 flex items-center justify-between"><p className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Sem comunicar há mais de 36 h (Top 5)</p><AlertTriangle size={16} className="text-amber-500" /></div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">{noCommunication.length ? noCommunication.map(({ vehicle, timestamp }) => <Link key={vehicle.id} to={canGuardian ? `/guardian/${encodeURIComponent(vehicle.id)}` : `/map?tagId=${encodeURIComponent(vehicle.tagId || `tracker:${vehicle.trackerId}`)}`} className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-800/50"><div className="min-w-0"><p className="text-xs font-bold text-zinc-900 dark:text-white">{vehicle.plate}</p><p className="truncate text-[9px] text-zinc-400">{vehicle.model}</p></div><span className="shrink-0 rounded-lg bg-red-50 px-2 py-1 text-[9px] font-bold text-red-600 dark:bg-red-900/20">{timestamp ? `${Math.floor((now - timestamp) / 86_400_000)} dias` : 'Nunca comunicou'}</span></Link>) : <p className="py-12 text-center text-xs text-zinc-400">Nenhum veículo sem comunicação.</p>}</div>
          </div>
          </div>
      </div>

      {/* --- SEÇÃO 2: SERVIÇOS E MÉTRICAS --- */}
      <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <div className="w-1 h-4 bg-zinc-400 dark:bg-zinc-600 rounded-full" />
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 dark:text-zinc-400">Serviços e Métricas</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* CARD 7: TOP SOLICITANTES (Lista Clean) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors h-[300px] flex flex-col">
                  <div className="flex justify-between items-center mb-6">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Top Solicitantes</p>
                      <Users size={16} className="text-zinc-400"/>
                  </div>
                  <div className="space-y-3 flex-1 overflow-hidden">
                      {topRequestersData.slice(0, 4).map((req, idx) => (
                          <div key={idx} className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-950/50 rounded-xl border border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                              <div className="flex items-center gap-3">
                                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${idx === 0 ? 'bg-primary-500 text-black' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'}`}>
                                      {idx + 1}
                                  </div>
                                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase">{req.name}</span>
                              </div>
                              <span className="text-xs font-black text-zinc-900 dark:text-white">{req.total} <span className="text-[9px] text-zinc-400 font-bold">reqs</span></span>
                          </div>
                      ))}
                      {topRequestersData.length === 0 && <p className="text-center text-zinc-400 text-xs py-4">Sem dados</p>}
                  </div>
              </div>

              {/* CARD 8: TOP INSTALADORES (Lista Clean) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors h-[300px] flex flex-col">
                  <div className="flex justify-between items-center mb-6">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Top Instaladores</p>
                      <Wrench size={16} className="text-zinc-400"/>
                  </div>
                  <div className="space-y-3 flex-1 overflow-hidden">
                      {topTechsData.slice(0, 4).map((tech, idx) => (
                          <div key={idx} className="flex items-center justify-between p-3 bg-zinc-50 dark:bg-zinc-950/50 rounded-xl border border-zinc-100 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                              <div className="flex items-center gap-3">
                                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black ${idx === 0 ? 'bg-primary-500 text-black' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'}`}>
                                      {idx + 1}
                                  </div>
                                  <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase">{tech.name}</span>
                              </div>
                              <span className="text-xs font-black text-zinc-900 dark:text-white">{tech.total} <span className="text-[9px] text-zinc-400 font-bold">svcs</span></span>
                          </div>
                      ))}
                      {topTechsData.length === 0 && <p className="text-center text-zinc-400 text-xs py-4">Sem dados</p>}
                  </div>
              </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* CARD 9: TIPOS DE SERVIÇO (Pie Bicolor/Tricolor) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 h-[300px] flex flex-col shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="flex justify-between items-center mb-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Tipos de Serviço</p>
                      <Activity size={16} className="text-zinc-400"/>
                  </div>
                  <div className="flex-1 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                              <Pie 
                                  data={serviceTypeData} 
                                  innerRadius={50} 
                                  outerRadius={70} 
                                  paddingAngle={5} 
                                  dataKey="value" 
                                  stroke="none"
                              >
                                  {serviceTypeData.map((entry, index) => (
                                      <Cell key={`cell-${index}`} fill={COLORS.chartPalette[index % COLORS.chartPalette.length]} />
                                  ))}
                              </Pie>
                              <Tooltip 
                                contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} 
                              />
                              <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: '10px', fontWeight: 'bold', paddingTop: '10px', color: '#71717a' }}/>
                          </PieChart>
                      </ResponsiveContainer>
                  </div>
              </div>

              {/* CARD 10: DEMANDA POR SERVIÇOS (Area - Tempo) */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[32px] p-8 lg:col-span-2 h-[300px] flex flex-col shadow-sm hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
                  <div className="flex justify-between items-center mb-6">
                      <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 dark:text-zinc-400">Demanda (Últimos 10 Dias)</p>
                      <Calendar size={16} className="text-zinc-400"/>
                  </div>
                  <div className="flex-1 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={serviceHistoryData}>
                              <defs>
                                  <linearGradient id="gradService" x1="0" x2="0" y2="1">
                                      <stop offset="0%" stopColor={COLORS.primary} stopOpacity={0.3}/>
                                      <stop offset="100%" stopColor={COLORS.primary} stopOpacity={0}/>
                                  </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#3f3f46" opacity={0.1} />
                              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#71717a', fontWeight: 'bold' }} axisLine={false} tickLine={false} dy={10} />
                              <Tooltip 
                                contentStyle={getTooltipStyle()} itemStyle={getTooltipItemStyle()} 
                                cursor={{ stroke: '#3f3f46' }} 
                                labelStyle={{ color: '#e4e4e7' }}
                              />
                              <Area type="monotone" dataKey="total" stroke={COLORS.primary} strokeWidth={3} fill="url(#gradService)" />
                          </AreaChart>
                      </ResponsiveContainer>
                  </div>
              </div>
          </div>
      </div>

      {/* --- VEÍCULOS SEM TAG (NOVA POSIÇÃO NO FINAL) --- */}
      {vehiclesWithoutTag.length > 0 && (
        <div className="space-y-4">
            <div className="flex items-center gap-3 px-2 pt-4 border-t border-zinc-200 dark:border-zinc-800">
                <div className="w-1 h-4 bg-red-500 rounded-full" />
                <span className="text-[10px] font-black uppercase tracking-[0.3em] text-red-500">Revisão Necessária - Veículos sem K-TAG ({vehiclesWithoutTag.length})</span>
            </div>
            <div className="bg-white dark:bg-zinc-900 border border-red-500/30 rounded-[32px] p-8 shadow-sm overflow-x-auto hover:border-red-500/50 transition-colors">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="border-b border-zinc-100 dark:border-zinc-800">
                            <th className="pb-3 text-[10px] font-black uppercase tracking-widest text-zinc-400">Veículo</th>
                            <th className="pb-3 text-[10px] font-black uppercase tracking-widest text-zinc-400">Responsável & Data</th>
                            <th className="pb-3 text-[10px] font-black uppercase tracking-widest text-zinc-400 text-right">Ação</th>
                        </tr>
                    </thead>
                    <tbody className="text-sm">
                        {vehiclesWithoutTag.map(v => (
                            <tr key={v.id} className="border-b border-zinc-50 dark:border-zinc-800/20 last:border-0 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors">
                                <td className="py-4 font-bold text-zinc-900 dark:text-white">
                                    <div className="flex flex-col">
                                       <span className="uppercase tracking-tight">{v.plate}</span>
                                       <span className="text-[10px] text-zinc-500 font-medium">{v.model}</span>
                                    </div>
                                </td>
                                <td className="py-4 text-zinc-200">
                                   <div className="flex flex-col">
                                      <span className="font-bold text-zinc-900 dark:text-white text-xs uppercase tracking-tight">{v.createdByName || v.updatedBy || 'Desconhecido'}</span>
                                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-medium mt-0.5">
                                         <Calendar size={12} className="opacity-70" />
                                         <span>{new Date(v.createdAt).toLocaleDateString('pt-BR')}</span>
                                      </div>
                                   </div>
                                </td>
                                <td className="py-4 text-right">
                                    {(v.tagReviewUrgentUntil && v.tagReviewUrgentUntil > now) ? (
                                        <div className="flex flex-col items-end gap-1">
                                           <span className="text-[10px] font-black text-red-500 uppercase tracking-widest bg-red-500/10 px-3 py-1.5 rounded-full inline-flex items-center">Resolvendo</span>
                                           <span className="text-[9px] font-bold text-red-500 uppercase">Tempo: {Math.max(0, Math.ceil((v.tagReviewUrgentUntil - now) / 60000))} min</span>
                                        </div>
                                    ) : v.requiresTagReview ? (
                                        <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest bg-amber-500/10 px-3 py-1.5 rounded-full inline-flex items-center">Alertado</span>
                                    ) : (
                                        (user?.role === 'admin' || user?.role === 'admin_tecnico') && (
                                           <button 
                                               onClick={() => handleAlertResponsible(v)}
                                               className="text-[10px] font-black text-red-500 uppercase border border-red-500/30 px-4 py-2 rounded-xl hover:bg-red-500 hover:text-white transition-all shadow-sm"
                                           >
                                                Alertar Responsável
                                           </button>
                                        )
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
      )}

      <UpdateTagsModal 
        isOpen={isUpdateModalOpen}
        onClose={() => setIsUpdateModalOpen(false)}
        vehicles={vehicles}
      />

      <ConfirmModal 
         isOpen={alertSuccessModal.isOpen}
         onClose={() => setAlertSuccessModal({isOpen: false, plate: ''})}
         onConfirm={() => setAlertSuccessModal({isOpen: false, plate: ''})}
         title="Responsável Alertado"
         message={`O responsável pelo veículo ${alertSuccessModal.plate} foi notificado com sucesso e a placa foi marcada para revisão.`}
      />
    </div>
  );
};
