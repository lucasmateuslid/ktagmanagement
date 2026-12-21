import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SidebarContent } from './Sidebar';

const render = (showTrackingLink?: boolean) => renderToStaticMarkup(
  <MemoryRouter>
    <SidebarContent sections={[]} pathname="/" isLockedMode={false} onLogout={() => undefined} showTrackingLink={showTrackingLink} />
  </MemoryRouter>,
);

describe('atalho externo Rastreamento', () => {
  it('não aparece por padrão', () => {
    expect(render()).not.toContain('siterastreio.com.br');
    expect(render(false)).not.toContain('Rastreamento');
  });
  it('aparece quando a empresa habilita (módulo Envios)', () => {
    const html = render(true);
    expect(html).toContain('https://www.siterastreio.com.br/');
    expect(html).toContain('Rastreamento');
  });
});
