import { describe, expect, it } from 'vitest';
import { buildMenuSections, isPathActive, isAllowedWhenLocked } from './menu';

const all = () => true;
const paths = (s: ReturnType<typeof buildMenuSections>) => s.flatMap((x) => x.items.map((i) => i.path));

describe('buildMenuSections', () => {
  it('oculta itens de módulos não habilitados', () => {
    const p = paths(buildMenuSections({ enabledModules: [], isLockedMode: false, can: all }));
    expect(p).toContain('/vehicles');
    expect(p).not.toContain('/envios');
    expect(p).not.toContain('/schedules');
    expect(p).not.toContain('/trackers');
  });

  it('mostra itens do módulo quando habilitado', () => {
    const p = paths(buildMenuSections({ enabledModules: ['shipments', 'scheduling'], isLockedMode: false, can: all }));
    expect(p).toEqual(expect.arrayContaining(['/envios', '/schedules', '/calendar']));
  });

  it('filtra por permissão e remove seções vazias', () => {
    const s = buildMenuSections({ enabledModules: [], isLockedMode: false, can: (perm) => perm === 'ROUTE_VEHICLES' });
    expect(s).toHaveLength(1);
    expect(paths(s)).toEqual(['/vehicles']);
  });

  it('bloqueia itens fora da lista no modo travado', () => {
    const s = buildMenuSections({ enabledModules: ['scheduling'], isLockedMode: true, can: all });
    const byPath = Object.fromEntries(s.flatMap((x) => x.items).map((i) => [i.path, i.disabled]));
    expect(byPath['/vehicles']).toBe(false);
    expect(byPath['/tags']).toBe(false);
    expect(byPath['/schedules']).toBe(false);
    expect(byPath['/map']).toBe(true);
  });

  it('rótulo da agenda depende do papel', () => {
    const label = (role: string) =>
      buildMenuSections({ role, enabledModules: ['scheduling'], isLockedMode: false, can: all })
        .flatMap((x) => x.items).find((i) => i.path === '/schedules')?.label;
    expect(label('admin')).toBe('Central de agenda');
    expect(label('client')).toBe('Minhas solicitações');
  });
});

describe('isPathActive / isAllowedWhenLocked', () => {
  it('marca subrotas, mas "/" só na rota exata', () => {
    expect(isPathActive('/clients/new', '/clients')).toBe(true);
    expect(isPathActive('/clients', '/clients')).toBe(true);
    expect(isPathActive('/vehicles', '/')).toBe(false);
    expect(isPathActive('/', '/')).toBe(true);
  });
  it('libera subrotas das rotas permitidas', () => {
    expect(isAllowedWhenLocked('/vehicles/123/edit')).toBe(true);
    expect(isAllowedWhenLocked('/map')).toBe(false);
  });
});
