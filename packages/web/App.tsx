
import React, { useEffect, Suspense, lazy } from 'react';
import { HashRouter, Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { TenantProvider, useTenant } from './contexts/TenantContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { NotificationProvider } from './contexts/NotificationContext';
import { ConnectionProvider } from './contexts/ConnectionContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { Layout } from './components/Layout';
import { ToastProvider } from './components/ui/toast';
import { Spinner } from './components/ui/spinner';
import { NotificationToastBridge } from './components/layout/NotificationToastBridge';
import { useScheduleNotifications } from './hooks/useScheduleNotifications';
import { AdminApp } from './pages/admin/AdminApp';
import { isApexHost } from './utils/tenant';

// Carregamento Preguiçoso (Lazy Loading) - Otimiza o bundle inicial
// A landing só carrega para quem a visita (o domínio raiz serve a versão enxuta pré-renderizada).
const Landing = lazy(() => import('./pages/Landing/Landing'));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Tags = lazy(() => import('./pages/Tags').then(m => ({ default: m.Tags })));
const TagFormPage = lazy(() => import('./pages/tags/TagFormPage').then(m => ({ default: m.TagFormPage })));
const Vehicles = lazy(() => import('./pages/Vehicles').then(m => ({ default: m.Vehicles })));
const Clients = lazy(() => import('./pages/Clients').then(m => ({ default: m.Clients })));
const ClientFormPage = lazy(() => import('./pages/clients/ClientFormPage').then(m => ({ default: m.ClientFormPage })));
const ClientDetails = lazy(() => import('./pages/ClientDetails').then(m => ({ default: m.ClientDetails })));
const VehicleFormPage = lazy(() => import('./pages/vehicles/VehicleFormPage').then(m => ({ default: m.VehicleFormPage })));
const VehicleDetails = lazy(() => import('./pages/VehicleDetails').then(m => ({ default: m.VehicleDetails })));
const Notifications = lazy(() => import('./pages/Notifications').then(m => ({ default: m.Notifications })));
const ClientContact = lazy(() => import('./pages/ClientContact').then(m => ({ default: m.ClientContact })));
const LiveMap = lazy(() => import('./pages/LiveMap').then(m => ({ default: m.LiveMap })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const IntegrationsPage = lazy(() => import('./pages/settings/integrations/IntegrationsPage').then(m => ({ default: m.IntegrationsPage })));
const IntegrationFormPage = lazy(() => import('./pages/settings/integrations/IntegrationFormPage').then(m => ({ default: m.IntegrationFormPage })));
const UserFormPage = lazy(() => import('./pages/users/UserFormPage').then(m => ({ default: m.UserFormPage })));
const Security = lazy(() => import('./pages/Security').then(m => ({ default: m.Security })));
const Guardian = lazy(() => import('./pages/guardian/GuardianPage').then(m => ({ default: m.GuardianPage })));
const GuardianTreatmentPage = lazy(() => import('./pages/guardian/GuardianTreatmentPage').then(m => ({ default: m.GuardianTreatmentPage })));
const NewIncidentPage = lazy(() => import('./pages/security/NewIncidentPage').then(m => ({ default: m.NewIncidentPage })));
const IncidentDetailPage = lazy(() => import('./pages/security/IncidentDetailPage').then(m => ({ default: m.IncidentDetailPage })));
const Users = lazy(() => import('./pages/Users').then(m => ({ default: m.Users })));
const Reports = lazy(() => import('./pages/Reports').then(m => ({ default: m.Reports })));
const AuditLogs = lazy(() => import('./pages/AuditLogs').then(m => ({ default: m.AuditLogs })));
const Billing = lazy(() => import('./pages/Billing').then(m => ({ default: m.Billing })));
const FeedbackPage = lazy(() => import('./pages/Feedback').then(m => ({ default: m.FeedbackPage }))); // New
const PublicTracking = lazy(() => import('./pages/PublicTracking').then(m => ({ default: m.PublicTracking })));

// New Pages
const ScheduleRequest = lazy(() => import('./pages/ScheduleRequest').then(m => ({ default: m.ScheduleRequest })));
const Schedules = lazy(() => import('./pages/Schedules').then(m => ({ default: m.Schedules })));
const Calendar = lazy(() => import('./pages/Calendar').then(m => ({ default: m.Calendar })));
const Technicians = lazy(() => import('./pages/Technicians').then(m => ({ default: m.Technicians })));
const TechnicianFormPage = lazy(() => import('./pages/technicians/TechnicianFormPage').then(m => ({ default: m.TechnicianFormPage })));
const TechnicianRegistration = lazy(() => import('./pages/TechnicianRegistration').then(m => ({ default: m.TechnicianRegistration })));
const TechnicianFinancials = lazy(() => import('./pages/TechnicianFinancials').then(m => ({ default: m.TechnicianFinancials })));

// Shipments
const ShipmentsList = lazy(() => import('./pages/Shipments/ShipmentsList').then(m => ({ default: m.ShipmentsList })));
const ShipmentForm = lazy(() => import('./pages/Shipments/ShipmentForm').then(m => ({ default: m.ShipmentForm })));
const ShipmentDetails = lazy(() => import('./pages/Shipments/ShipmentDetails').then(m => ({ default: m.ShipmentDetails })));
const ShipmentPrint = lazy(() => import('./pages/Shipments/ShipmentPrint').then(m => ({ default: m.ShipmentPrint })));

// Traccar GPS
const TrackersPage = lazy(() => import('./pages/trackers/TrackersPage').then(m => ({ default: m.TrackersPage })));
const TrackerFormPage = lazy(() => import('./pages/trackers/TrackerFormPage').then(m => ({ default: m.TrackerFormPage })));
const TrackerBatchPage = lazy(() => import('./pages/trackers/TrackerBatchPage').then(m => ({ default: m.TrackerBatchPage })));
const ChipsPage = lazy(() => import('./pages/chips/ChipsPage').then(m => ({ default: m.ChipsPage })));
const ChipFormPage = lazy(() => import('./pages/chips/ChipFormPage').then(m => ({ default: m.ChipFormPage })));
const ChipBatchPage = lazy(() => import('./pages/chips/ChipBatchPage').then(m => ({ default: m.ChipBatchPage })));

import { hasPermission } from './utils/permissions';

const LoadingFallback = () => (
  <div className="flex h-full w-full items-center justify-center p-20 text-fg-2">
    <Spinner size={32} label="Carregando módulo" />
  </div>
);

const ProtectedLayout = () => {
  const { user, isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  
  // Ativa notificações globais
  useScheduleNotifications();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      navigate('/login', { replace: true });
    } else if (!loading && isAuthenticated && user?.role === 'technician' && (!user.cpf || !user.pixKey)) {
      navigate('/technician-registration', { replace: true });
    }
  }, [isAuthenticated, loading, navigate, user]);

  if (loading || !isAuthenticated) return null;

  return (
    <Layout>
      <Suspense fallback={<LoadingFallback />}>
        <Outlet />
      </Suspense>
    </Layout>
  );
};

const RoleProtectedRoute = ({ 
  roles, 
  permission, 
  module,
  children 
}: { 
  roles?: string[], 
  permission?: string, 
  module?: string,
  children?: React.ReactNode 
}) => {
  const { user, customRoles, isAuthenticated, loading } = useAuth();
  const { enabledModules, modulesLoading } = useTenant();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (module && (modulesLoading || !enabledModules.includes(module))) {
    return modulesLoading ? null : <Navigate to="/" replace />;
  }
  
  if (permission && !hasPermission(user, customRoles, permission)) {
     return <Navigate to="/" replace />;
  }

  if (roles && !roles.includes(user?.role || 'user')) {
    // Permitir se tiver permissões customizadas de super admin?
    // Vamos deixar a checagem básica apenas se não usar a checagem de permission
    if (!permission) {
        return <Navigate to="/" replace />;
    }
  }

  return <>{children}</>;
};

import { WhitelabelStyles } from './components/WhitelabelStyles';

const TenantRoutes = () => (
  <Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/track/:token" element={<PublicTracking />} />
    <Route path="/technician-registration" element={
      <RoleProtectedRoute roles={['technician']}>
        <TechnicianRegistration />
      </RoleProtectedRoute>
    } />
    <Route element={<ProtectedLayout />}>
      <Route path="/" element={<RoleProtectedRoute permission="ROUTE_DASHBOARD"><Dashboard /></RoleProtectedRoute>} />
      <Route path="/map" element={<RoleProtectedRoute permission="ROUTE_MAP"><LiveMap /></RoleProtectedRoute>} />
      <Route path="/contato" element={<ClientContact />} />
      <Route path="/notificacoes" element={<Notifications />} />
      <Route path="/vehicles" element={<RoleProtectedRoute permission="ROUTE_VEHICLES"><Vehicles /></RoleProtectedRoute>} />
      <Route path="/vehicles/new" element={<RoleProtectedRoute permission="ROUTE_VEHICLES"><VehicleFormPage /></RoleProtectedRoute>} />
      <Route path="/vehicles/:id/edit" element={<RoleProtectedRoute permission="ROUTE_VEHICLES"><VehicleFormPage /></RoleProtectedRoute>} />
      <Route path="/vehicles/:id" element={<RoleProtectedRoute permission="ROUTE_VEHICLES"><VehicleDetails /></RoleProtectedRoute>} />
      <Route path="/security" element={<RoleProtectedRoute permission="ROUTE_SECURITY"><Security /></RoleProtectedRoute>} />
      <Route path="/security/new" element={<RoleProtectedRoute permission="ROUTE_SECURITY"><NewIncidentPage /></RoleProtectedRoute>} />
      <Route path="/guardian" element={<RoleProtectedRoute permission="ROUTE_GUARDIAN"><Guardian /></RoleProtectedRoute>} />
      <Route path="/guardian/:vehicleId" element={<RoleProtectedRoute permission="ROUTE_GUARDIAN"><GuardianTreatmentPage /></RoleProtectedRoute>} />
      <Route path="/security/incidents/:incidentId" element={<RoleProtectedRoute permission="ROUTE_SECURITY"><IncidentDetailPage /></RoleProtectedRoute>} />
      {/* /settings é acessível por qualquer usuário autenticado — a tela
          interna gateia cards por hasPermission(). */}
      <Route path="/settings" element={<Settings />} />
      <Route path="/settings/integrations" element={<RoleProtectedRoute permission="ACTION_INTEGRATIONS_MANAGE"><IntegrationsPage /></RoleProtectedRoute>} />
      <Route path="/settings/integrations/:provider" element={<RoleProtectedRoute permission="ACTION_INTEGRATIONS_MANAGE"><IntegrationFormPage /></RoleProtectedRoute>} />
      <Route path="/settings/users" element={<RoleProtectedRoute permission="ROUTE_SETTINGS_MODULE_USERS"><Users /></RoleProtectedRoute>} />
      <Route path="/settings/users/new" element={<RoleProtectedRoute permission="ROUTE_SETTINGS_MODULE_USERS"><UserFormPage /></RoleProtectedRoute>} />
      <Route path="/settings/users/:id/edit" element={<RoleProtectedRoute permission="ROUTE_SETTINGS_MODULE_USERS"><UserFormPage /></RoleProtectedRoute>} />

      {/* Agendamentos */}
      <Route path="/schedule/new" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_SCHEDULE_NEW"><ScheduleRequest /></RoleProtectedRoute>} />
      <Route path="/schedules" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_SCHEDULES"><Schedules /></RoleProtectedRoute>} />
      <Route path="/calendar" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_CALENDAR"><Calendar /></RoleProtectedRoute>} />
      <Route path="/technicians" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_TECHNICIANS"><Technicians /></RoleProtectedRoute>} />
      <Route path="/technicians/new" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_TECHNICIANS"><TechnicianFormPage /></RoleProtectedRoute>} />
      <Route path="/technicians/:id/edit" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_TECHNICIANS"><TechnicianFormPage /></RoleProtectedRoute>} />
      <Route path="/technicians/financials" element={<RoleProtectedRoute module="scheduling" permission="ROUTE_FINANCIAL"><TechnicianFinancials /></RoleProtectedRoute>} />

      {/* Envios */}
      <Route path="/envios" element={<RoleProtectedRoute module="shipments" permission="ROUTE_SHIPMENTS"><ShipmentsList /></RoleProtectedRoute>} />
      <Route path="/envios/:id/editar" element={<RoleProtectedRoute module="shipments" permission="ROUTE_SHIPMENTS"><ShipmentForm /></RoleProtectedRoute>} />
      <Route path="/envios/nova" element={<RoleProtectedRoute module="shipments" permission="ROUTE_SHIPMENTS"><ShipmentForm /></RoleProtectedRoute>} />
      <Route path="/envios/:id" element={<RoleProtectedRoute module="shipments" permission="ROUTE_SHIPMENTS"><ShipmentDetails /></RoleProtectedRoute>} />
      <Route path="/envios/:id/imprimir" element={<RoleProtectedRoute module="shipments" permission="ROUTE_SHIPMENTS"><ShipmentPrint /></RoleProtectedRoute>} />

      {/* Feedback */}
      <Route path="/feedback" element={<RoleProtectedRoute permission="ROUTE_FEEDBACK"><FeedbackPage /></RoleProtectedRoute>} />

      <Route path="/clients" element={<RoleProtectedRoute permission="ROUTE_CLIENTS"><Clients /></RoleProtectedRoute>} />
      <Route path="/clients/new" element={<RoleProtectedRoute permission="ROUTE_CLIENTS"><ClientFormPage /></RoleProtectedRoute>} />
      <Route path="/clients/:id/edit" element={<RoleProtectedRoute permission="ROUTE_CLIENTS"><ClientFormPage /></RoleProtectedRoute>} />
      <Route path="/clients/:id" element={<RoleProtectedRoute permission="ROUTE_CLIENTS"><ClientDetails /></RoleProtectedRoute>} />
      <Route path="/tags" element={<RoleProtectedRoute permission="ROUTE_TAGS"><Tags /></RoleProtectedRoute>} />
      <Route path="/tags/new" element={<RoleProtectedRoute permission="ROUTE_TAGS"><TagFormPage /></RoleProtectedRoute>} />
      <Route path="/tags/:id/edit" element={<RoleProtectedRoute permission="ROUTE_TAGS"><TagFormPage /></RoleProtectedRoute>} />
      <Route path="/reports" element={<RoleProtectedRoute permission="ROUTE_REPORTS"><Reports /></RoleProtectedRoute>} />
      <Route path="/audit" element={<RoleProtectedRoute permission="ROUTE_AUDIT"><AuditLogs /></RoleProtectedRoute>} />
      <Route path="/billing" element={<RoleProtectedRoute permission="ROUTE_BILLING"><Billing /></RoleProtectedRoute>} />
      <Route path="/trackers" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><TrackersPage /></RoleProtectedRoute>} />
      <Route path="/trackers/new" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><TrackerFormPage /></RoleProtectedRoute>} />
      <Route path="/trackers/batch" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><TrackerBatchPage /></RoleProtectedRoute>} />
      <Route path="/trackers/:id/edit" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><TrackerFormPage /></RoleProtectedRoute>} />
      <Route path="/assets" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><ChipsPage /></RoleProtectedRoute>} />
      <Route path="/assets/chips/new" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><ChipFormPage /></RoleProtectedRoute>} />
      <Route path="/assets/chips/batch" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><ChipBatchPage /></RoleProtectedRoute>} />
      <Route path="/assets/chips/:id/edit" element={<RoleProtectedRoute module="trackers" permission="ROUTE_ASSETS"><ChipFormPage /></RoleProtectedRoute>} />
    </Route>
  </Routes>
);

const TenantApp = () => (
  <AuthProvider>
    <ThemeProvider>
      <WhitelabelStyles />
      <HashRouter>
        <Suspense fallback={<div className="flex h-screen w-screen items-center justify-center bg-app text-fg-2"><Spinner size={32} label="Carregando" /></div>}>
          <TenantRoutes />
        </Suspense>
      </HashRouter>
    </ThemeProvider>
  </AuthProvider>
);

// Quando o tenant resolvido é "admin", monta o sub-app de super admin
// (com seu próprio Auth flow). Caso contrário, monta a app de tenant normal.
const AppRouter = () => {
  const { isAdminPanel } = useTenant();
  return isAdminPanel ? <AdminApp /> : <TenantApp />;
};

function App() {
  // O domínio raiz é a presença comercial. /landing mantém uma rota de
  // preview explícita em desenvolvimento sem interferir nos subdomínios.
  if (isApexHost() || window.location.pathname.replace(/\/$/, '') === '/landing') {
    return (
      <MotionConfig reducedMotion="user">
        <Suspense fallback={null}>
          <Landing />
        </Suspense>
      </MotionConfig>
    );
  }

  return (
    // reducedMotion="user" faz TODO o framer-motion respeitar prefers-reduced-motion (UI-001).
    <MotionConfig reducedMotion="user">
      <NotificationProvider>
        <ToastProvider>
          <NotificationToastBridge />
          <ConnectionProvider>
            <LanguageProvider>
              <TenantProvider>
                <AppRouter />
              </TenantProvider>
            </LanguageProvider>
          </ConnectionProvider>
        </ToastProvider>
      </NotificationProvider>
    </MotionConfig>
  );
}

export default App;
