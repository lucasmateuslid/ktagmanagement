import { ErrorBoundary } from './ui/error-boundary';
import { useRememberAccountProfile } from '../hooks/useRememberAccountProfile';
import React, { useState, useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { useTheme } from '../contexts/ThemeContext';
import { AiAssistant } from './AiAssistant';
import { pushService } from '../services/pushService';
import { ChangelogModal } from './ChangelogModal';
import { hasPermission } from '../utils/permissions';
import { storage } from '../services/storage';
import { DesktopSidebar, SidebarContent } from './layout/Sidebar';
import { Topbar } from './layout/Topbar';
import { Drawer } from './layout/Drawer';
import { ClientBottomNav, ClientHeader, ClientMenuDrawer } from './layout/ClientShell';
import { InstallAppBanner } from './layout/InstallAppBanner';
import { AnnouncementBanner, CriticalAlertsBar, UrgentReviewBar } from './layout/ShellBanners';
import { TagReviewDialog } from './layout/TagReviewDialog';
import { buildMenuSections, isAllowedWhenLocked } from './layout/menu';
import { useNotification } from '../contexts/NotificationContext';

const DESKTOP_MIN = 1024;

export const Layout = ({ children }: { children?: React.ReactNode }) => {
  const { user, customRoles, logout, isAdmin, memberships, isGlobalAdmin } = useAuth();
  const { tenantId, enabledModules } = useTenant();
  useRememberAccountProfile(user, tenantId);
  const { theme, toggleTheme } = useTheme();
  const { criticalAlerts } = useNotification();
  const location = useLocation();
  const navigate = useNavigate();

  // Identidade unificada: oferece troca de empresa quando há mais de um vínculo (ou é super admin).
  const otherTenants = memberships.filter((m) => m.tenantId !== tenantId).map((m) => m.tenantId);
  const canSwitch = otherTenants.length > 0 || isGlobalAdmin;

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isClientMenuOpen, setIsClientMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [tagReviewState, setTagReviewState] = useState({ remindCount: 0, hideUntil: 0, urgentPendingUntil: 0 });
  const [now, setNow] = useState(Date.now());
  const [vehiclesReview, setVehiclesReview] = useState<any[]>([]);
  const [appSettings, setAppSettings] = useState<any>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    const saved = localStorage.getItem('ktag_tag_review_state');
    if (saved) {
      try { setTagReviewState(JSON.parse(saved)); } catch (e) { /* estado inválido: ignora */ }
    }
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth >= DESKTOP_MIN) setIsSidebarOpen(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const saveTagReviewState = (newState: Partial<typeof tagReviewState>) => {
    const next = { ...tagReviewState, ...newState };
    setTagReviewState(next);
    localStorage.setItem('ktag_tag_review_state', JSON.stringify(next));
  };

  const isExempt = isAdmin || user?.role === 'admin_tecnico' || user?.exemptFromKtagAlert;
  const isUrgentPending = vehiclesReview.length > 0 && tagReviewState.urgentPendingUntil > now && !isExempt;
  const isHidden = tagReviewState.hideUntil > now || isExempt;
  const showReviewModal = vehiclesReview.length > 0 && !isUrgentPending && !isHidden;
  const isLockedMode = isUrgentPending;

  useEffect(() => {
    if (isLockedMode && !isAllowedWhenLocked(location.pathname)) navigate('/vehicles');
  }, [isLockedMode, location.pathname, navigate]);

  useEffect(() => {
    let isM = true;
    // settings/config contém credenciais privadas e só pode ser assinado por administradores.
    // Outros cargos usam o espelho público.
    if (!isAdmin) {
      storage.getPublicSettings().then((data) => {
        if (isM) setAppSettings((prev: any) => ({ ...prev, ...data }));
      }).catch(() => {});
      return () => { isM = false; };
    }
    // Assina as settings DO TENANT (logo whitelabel, nome, anúncio).
    const unsubscribe = storage.subscribeSettings((data: any) => {
      if (!isM) return;
      setAppSettings((prev: any) => {
        const annPrev = prev?.announcement || {};
        const annNew = data?.announcement || {};
        if (annPrev.title !== annNew.title || annPrev.message !== annNew.message || annPrev.isActive !== annNew.isActive) {
          setTimeout(() => setAnnouncementDismissed(false), 0);
        }
        return data;
      });
    });
    return () => { isM = false; unsubscribe(); };
  }, [tenantId, isAdmin]);

  useEffect(() => {
    if (user && hasPermission(user, customRoles, 'ACTION_VEHICLES_MANAGE')) {
      let isM = true;
      const checkReview = async () => {
        try {
          const { storage: s } = await import('../services/storage');
          return s.subscribeVehiclesNeedingReview((vehicles) => {
            if (!isM) return;
            setVehiclesReview(vehicles.filter((v: any) =>
              (v.createdBy === user.id || v.createdByName === user.name || v.updatedBy === user.name)
              && v.requiresTagReview && !v.tagId));
          });
        } catch (e) { /* sem assinatura */ }
        return () => {};
      };
      const promiseUnsub = checkReview();
      return () => { isM = false; promiseUnsub.then((u) => { if (u) u(); }); };
    }
  }, [user, customRoles]);

  const handleResolveNow = async () => {
    const urgentUntil = Date.now() + 30 * 60 * 1000;
    saveTagReviewState({ urgentPendingUntil: urgentUntil });
    try {
      const { storage: s } = await import('../services/storage');
      for (const v of vehiclesReview) {
        await s.saveVehicle({ ...v, tagReviewUrgentUntil: urgentUntil });
      }
    } catch (err) {
      console.error('Failed to update vehicles urgent status', err);
    }
    navigate('/vehicles', { state: { searchTarget: vehiclesReview[0]?.plate } });
  };

  const handleRemindLater = () => {
    const count = tagReviewState.remindCount + 1;
    const delayMinutes = count === 1 ? 60 : count === 2 ? 30 : 15;
    saveTagReviewState({ remindCount: count, hideUntil: Date.now() + delayMinutes * 60 * 1000 });
  };

  useEffect(() => {
    if (user && tenantId) pushService.register(user.id, tenantId);
  }, [user, tenantId]);

  const isMapPage = location.pathname === '/map';
  const isClient = user?.role === 'client';
  const clientMobile = isClient && isMobile;
  const showClientHeader = clientMobile && !isMapPage;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const menuSections = buildMenuSections({
    role: user?.role,
    enabledModules,
    isLockedMode,
    can: (perm) => hasPermission(user, customRoles || [], perm),
  });

  const darkLogo = appSettings?.customLogoBase64Dark || appSettings?.customLogoUrlDark;
  const lightLogo = appSettings?.customLogoBase64Light || appSettings?.customLogoUrlLight;
  // Se só um tema tiver logo, usa nos dois (evita cair no ícone padrão).
  const logoSrc = theme === 'dark' ? (darkLogo || lightLogo) : (lightLogo || darkLogo);
  const appName = appSettings?.customAppName || appSettings?.appName || 'Monitora 360';

  const ann = appSettings?.announcement;
  const roles: string[] = ann?.targetRoles || [];
  const showAnnouncement = !!ann?.isActive && !announcementDismissed
    && (roles.includes('all') || roles.includes(user?.role || '') || roles.includes(user?.customRoleId || ''));

  const skipToContent = (e: React.MouseEvent) => {
    e.preventDefault(); // href="#..." trocaria a rota do HashRouter
    document.getElementById('conteudo')?.focus();
  };

  // O atalho externo de rastreamento é opcional: só existe para quem habilitou o módulo Envios.
  const showTrackingLink = enabledModules.includes('shipments');
  const sidebarProps = { sections: menuSections, pathname: location.pathname, isLockedMode, user, onLogout: handleLogout, showTrackingLink };

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-app font-sans text-fg-1 print:h-auto print:overflow-visible">
      <a
        href="#conteudo"
        onClick={skipToContent}
        className="fixed left-4 top-2 z-critical -translate-y-20 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-fg-on-accent focus-visible:translate-y-0"
      >
        Ir para o conteúdo
      </a>

      <CriticalAlertsBar alerts={criticalAlerts} />
      {showAnnouncement && <AnnouncementBanner announcement={ann} onDismiss={() => setAnnouncementDismissed(true)} />}

      <div className="flex flex-1 overflow-hidden print:overflow-visible">
        {!clientMobile && (
          <DesktopSidebar
            {...sidebarProps}
            collapsed={isCollapsed}
            onToggleCollapsed={() => setIsCollapsed((v) => !v)}
          />
        )}

        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden print:overflow-visible">
          {isUrgentPending && (
            <UrgentReviewBar
              minutesLeft={Math.max(0, Math.ceil((tagReviewState.urgentPendingUntil - now) / 60000))}
              onResolve={() => navigate('/vehicles')}
            />
          )}

          {!clientMobile ? (
            <Topbar
              logoSrc={logoSrc}
              appName={appName}
              theme={theme}
              onToggleTheme={toggleTheme}
              onOpenMenu={() => setIsSidebarOpen(true)}
              onOpenChangelog={() => setIsChangelogOpen(true)}
            />
          ) : showClientHeader && (
            <>
              <ClientHeader firstName={user?.name?.split(' ')[0]} onOpenMenu={() => setIsClientMenuOpen(true)} />
              <InstallAppBanner />
            </>
          )}

          <main
            id="conteudo"
            tabIndex={-1}
            className={`custom-scrollbar flex-1 overflow-y-auto bg-app focus:outline-none print:overflow-visible ${
              isMapPage ? 'p-0' : clientMobile ? 'px-4 pb-24 pt-4' : 'p-4 sm:p-6 lg:p-8'
            }`}
          >
            <ErrorBoundary resetKey={location.pathname}>{children || <Outlet />}</ErrorBoundary>
          </main>

          {user?.role === 'admin' && <AiAssistant />}
          {isChangelogOpen && <ChangelogModal onClose={() => setIsChangelogOpen(false)} />}
        </div>
      </div>

      {!clientMobile && (
        <Drawer open={isSidebarOpen} onOpenChange={setIsSidebarOpen} title="Menu principal">
          <SidebarContent {...sidebarProps} inDrawer onNavigate={() => setIsSidebarOpen(false)} />
        </Drawer>
      )}

      {clientMobile && (
        <>
          <ClientBottomNav isLockedMode={isLockedMode} onOpenMenu={() => setIsClientMenuOpen(true)} />
          <ClientMenuDrawer
            open={isClientMenuOpen}
            onOpenChange={setIsClientMenuOpen}
            isLockedMode={isLockedMode}
            theme={theme}
            onToggleTheme={toggleTheme}
            onLogout={handleLogout}
            isGlobalAdmin={isGlobalAdmin}
            otherTenants={canSwitch ? otherTenants : []}
            showTrackingLink={showTrackingLink}
            userName={user?.name}
            userEmail={user?.email}
          />
        </>
      )}

      <TagReviewDialog
        open={showReviewModal}
        vehicles={vehiclesReview}
        canPostpone={tagReviewState.remindCount < 3}
        onResolve={handleResolveNow}
        onPostpone={handleRemindLater}
      />
    </div>
  );
};
